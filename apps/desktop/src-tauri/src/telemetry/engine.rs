//! Telemetry engine: owns the polling task and streams frames to the frontend.
//!
//! The frontend drives the engine via Tauri commands. The **control** window
//! calls [`start_telemetry`] (and [`stop_telemetry`]) passing an
//! [`ipc::Channel`](tauri::ipc::Channel); secondary windows (the overlay) call
//! [`subscribe_telemetry`] with their own channel to *listen* without owning
//! the engine lifecycle. While running, the engine polls the active
//! [`TelemetrySource`] at ~60 Hz and pushes each [`Frame`] (and an initial
//! [`Session`]) down every live channel.
//!
//! Channels are used instead of the global event system because Tauri events
//! flow through the webview's message pump — the same thread that handles user
//! input — so a 60 Hz event stream starves clicks on Windows (WebView2). A
//! `Channel` has a dedicated transport and stays responsive under load.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex as StdMutex};
use std::time::Duration;

use serde::Serialize;
use tauri::async_runtime::JoinHandle;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, Runtime, State};
use tokio::sync::Mutex;

use super::model::{Frame, Session, SimStatus, Source, StatusUpdate};
use super::recorder::{self, RecordedSession, RecordedSessionSummary, SessionRecorder};
use super::{mock::MockSource, sims, SourceEvent, TelemetrySource};

/// Target poll rate.
const TARGET_HZ: u64 = 60;
const FRAME_INTERVAL: Duration = Duration::from_nanos(1_000_000_000 / TARGET_HZ);

/// A message pushed down a subscriber's channel. Serialized externally-tagged,
/// i.e. `{ "status": { … } }`, `{ "session": { … } }`, or `{ "frame": { … } }`,
/// so the frontend can discriminate on the presence of the key.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum StreamMsg {
    Status(StatusUpdate),
    Session(Session),
    Frame(Frame),
}

/// Shared engine state, managed by Tauri (`app.manage(...)`).
pub struct TelemetryEngine {
    /// Poll-task lifecycle (async-locked; held briefly across spawns/aborts).
    inner: Mutex<EngineInner>,
    /// Live subscribers, shared with the running poll task. A plain (sync)
    /// mutex: every lock is a quick fan-out with no `.await` held across it.
    fanout: Arc<StdMutex<Fanout>>,
    /// Local folder where completed sessions are persisted as JSON.
    sessions_dir: PathBuf,
    /// Whether the background session recorder is enabled.
    recording_enabled: Arc<AtomicBool>,
}

impl TelemetryEngine {
    pub fn new(sessions_dir: PathBuf) -> Self {
        Self {
            inner: Mutex::new(EngineInner::default()),
            fanout: Arc::new(StdMutex::new(Fanout::default())),
            sessions_dir,
            recording_enabled: Arc::new(AtomicBool::new(true)),
        }
    }
}

#[derive(Default)]
struct EngineInner {
    /// The currently running poll task, if any.
    task: Option<JoinHandle<()>>,
    /// Which source the running task is reading from.
    active: Option<Source>,
}

/// The set of channels a frame should be delivered to.
#[derive(Default)]
struct Fanout {
    /// The control window's channel (owns the engine lifecycle).
    control: Option<Channel<StreamMsg>>,
    /// Extra listeners — e.g. the overlay window.
    extra: Vec<Channel<StreamMsg>>,
    /// Last session emitted, replayed to windows that subscribe mid-stream.
    last_session: Option<Session>,
    /// Last lifecycle status emitted, replayed to windows that subscribe mid-stream.
    last_status: Option<StatusUpdate>,
}

impl Fanout {
    /// Push a message to every live subscriber, dropping any whose channel send
    /// fails (the window went away).
    fn broadcast(&mut self, msg: &StreamMsg) {
        if let Some(ch) = &self.control {
            if ch.send(msg.clone()).is_err() {
                self.control = None;
            }
        }
        self.extra.retain(|ch| ch.send(msg.clone()).is_ok());
    }
}

impl TelemetryEngine {
    /// Start (or restart) telemetry for `source`, delivering frames to the
    /// control window's `channel`. Switching source restarts the poll task;
    /// re-calling with the same source just re-points the control channel.
    async fn start<R: Runtime>(
        &self,
        app: AppHandle<R>,
        source: Source,
        channel: Channel<StreamMsg>,
    ) -> Result<(), String> {
        // Register the control channel and replay current status + session
        // when re-attaching to the already-running source.
        let mut inner = self.inner.lock().await;
        let same_source = inner.active == Some(source) && inner.task.is_some();

        {
            let mut fan = self.fanout.lock().unwrap();
            if same_source {
                if let Some(status) = &fan.last_status {
                    let _ = channel.send(StreamMsg::Status(status.clone()));
                }
                if let Some(session) = &fan.last_session {
                    let _ = channel.send(StreamMsg::Session(session.clone()));
                }
                fan.control = Some(channel);
                return Ok(());
            }

            // Switching source or fresh start: reset stale session and announce Offline.
            fan.last_session = None;
            let offline = StatusUpdate {
                source,
                status: SimStatus::Offline,
            };
            fan.last_status = Some(offline.clone());
            fan.control = Some(channel);
            fan.broadcast(&StreamMsg::Status(offline));
        }

        // Tear down any previous task before starting a new one.
        if let Some(task) = inner.task.take() {
            task.abort();
        }
        inner.active = Some(source);

        let _ = app; // reserved for future per-window routing
        let task = tauri::async_runtime::spawn(run_loop(
            source,
            Arc::clone(&self.fanout),
            self.sessions_dir.clone(),
            Arc::clone(&self.recording_enabled),
        ));
        inner.task = Some(task);
        Ok(())
    }

    /// Register an additional listener (the overlay) without touching the
    /// engine lifecycle. Replays the current status & session immediately.
    fn subscribe(&self, channel: Channel<StreamMsg>) {
        let mut fan = self.fanout.lock().unwrap();
        if let Some(status) = &fan.last_status {
            let _ = channel.send(StreamMsg::Status(status.clone()));
        }
        if let Some(session) = &fan.last_session {
            let _ = channel.send(StreamMsg::Session(session.clone()));
        }
        fan.extra.push(channel);
    }

    /// Stop the running telemetry task and drop the control channel. Extra
    /// (overlay) subscribers are kept so the overlay survives a control-window
    /// source switch / remount.
    async fn stop(&self) {
        let mut inner = self.inner.lock().await;
        if let Some(task) = inner.task.take() {
            task.abort();
        }
        inner.active = None;
        self.fanout.lock().unwrap().control = None;
    }
}

/// Delay before retrying connection when the sim is not running or closes.
const RECONNECT_DELAY: Duration = Duration::from_secs(1);

fn publish_status(
    fanout: &Arc<StdMutex<Fanout>>,
    source: Source,
    current_status: &mut SimStatus,
    next_status: SimStatus,
) {
    if *current_status == next_status {
        return;
    }
    *current_status = next_status;
    let update = StatusUpdate {
        source,
        status: next_status,
    };
    let mut fan = fanout.lock().unwrap();
    if matches!(next_status, SimStatus::Offline | SimStatus::Menu) {
        fan.last_session = None;
    }
    fan.last_status = Some(update.clone());
    fan.broadcast(&StreamMsg::Status(update));
}

/// Connect to a source, push the session, then stream frames at ~60 Hz until
/// the task is aborted. Automatically retries while waiting for a sim to launch
/// and reconnects if the sim closes and restarts later.
async fn run_loop(
    source: Source,
    fanout: Arc<StdMutex<Fanout>>,
    sessions_dir: PathBuf,
    recording_enabled: Arc<AtomicBool>,
) {
    let mut current_status = SimStatus::Offline;

    loop {
        let mut src: Box<dyn TelemetrySource> = match connect(source).await {
            Ok(src) => src,
            Err(super::Error::Unsupported(reason)) => {
                log::warn!("telemetry: {source:?} unsupported on this platform: {reason}");
                publish_status(&fanout, source, &mut current_status, SimStatus::Offline);
                return;
            }
            Err(err) => {
                log::debug!("telemetry: waiting for {source:?} ({err})");
                publish_status(&fanout, source, &mut current_status, SimStatus::Offline);
                tokio::time::sleep(RECONNECT_DELAY).await;
                continue;
            }
        };

        if source==Source::Lmu {
            src.attach_ai(super::lmu::ai::Capture::new(sessions_dir.join("ai"),recording_enabled.clone()));
        }
        let mut recorder =
            SessionRecorder::with_async_writer(sessions_dir.clone(), Arc::clone(&recording_enabled));

        // Push the session once up front if already loaded, remembering it for late subscribers.
        if let Some(session) = src.session().await {
            recorder.on_session(&session);
            let mut fan = fanout.lock().unwrap();
            fan.last_session = Some(session.clone());
            fan.broadcast(&StreamMsg::Session(session));
        }

        let mut ticker = tokio::time::interval(FRAME_INTERVAL);
        ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);

        loop {
            ticker.tick().await;
            match src.next_event().await {
                Ok(SourceEvent::Menu) => {
                    publish_status(&fanout, source, &mut current_status, SimStatus::Menu);
                }
                Ok(SourceEvent::Frame { frame, in_realtime }) => {
                    if let Some(session) = src.poll_session_change().await {
                        recorder.on_session(&session);
                        let mut fan = fanout.lock().unwrap();
                        fan.last_session = Some(session.clone());
                        fan.broadcast(&StreamMsg::Session(session));
                    }
                    let next_status = if in_realtime {
                        SimStatus::Driving
                    } else {
                        SimStatus::Garage
                    };
                    publish_status(&fanout, source, &mut current_status, next_status);
                    if in_realtime {
                        recorder.on_frame(&frame);
                    }
                    fanout.lock().unwrap().broadcast(&StreamMsg::Frame(frame));
                }
                Err(err) => {
                    log::info!("telemetry: stream ended ({source:?}): {err}; reconnecting…");
                    publish_status(&fanout, source, &mut current_status, SimStatus::Offline);
                    break;
                }
            }
        }

        tokio::time::sleep(RECONNECT_DELAY).await;
    }
}

/// Connect to the requested source. The mock source is always available; the
/// real sims are delegated to [`sims::connect`] (Windows only).
async fn connect(source: Source) -> super::Result<Box<dyn TelemetrySource>> {
    match source {
        Source::Mock => Ok(Box::new(MockSource::new())),
        Source::Iracing | Source::Acc | Source::Lmu => sims::connect(source).await,
    }
}

// ----------------------------------------------------------------------
// Tauri commands
// ----------------------------------------------------------------------

/// Start streaming telemetry from `source` (`"iracing" | "acc" | "lmu" | "mock"`) to
/// `channel`.
///
/// The control window calls this. Frames arrive as [`StreamMsg`] on the
/// channel: one `Session` on connect, then `Frame`s at ~60 Hz. Calling again
/// with a different source switches sources; the same source just re-points the
/// channel.
#[tauri::command]
pub async fn start_telemetry<R: Runtime>(
    app: AppHandle<R>,
    engine: State<'_, Arc<TelemetryEngine>>,
    source: String,
    channel: Channel<StreamMsg>,
) -> Result<(), String> {
    let parsed = Source::parse(&source)
        .ok_or_else(|| format!("unknown telemetry source: {source:?}"))?;
    let engine = Arc::clone(&engine);
    engine.start(app, parsed, channel).await
}

/// Subscribe an extra window (the overlay) to the live stream without owning
/// the engine. Receives the current session immediately, then frames as they
/// arrive. Closing the window ends delivery (the channel send fails and the
/// subscriber is dropped).
#[tauri::command]
pub async fn subscribe_telemetry(
    engine: State<'_, Arc<TelemetryEngine>>,
    channel: Channel<StreamMsg>,
) -> Result<(), String> {
    engine.subscribe(channel);
    Ok(())
}

/// Stop the active telemetry stream.
#[tauri::command]
pub async fn stop_telemetry(
    engine: State<'_, Arc<TelemetryEngine>>,
) -> Result<(), String> {
    engine.stop().await;
    Ok(())
}

#[tauri::command]
pub async fn list_ai_laps(engine:State<'_,Arc<TelemetryEngine>>,track:String)->Result<Vec<super::lmu::ai::Meta>,String>{
    let dir=engine.sessions_dir.join("ai");
    tokio::task::spawn_blocking(move||super::lmu::ai::list(&dir,&track)).await.map_err(|e|e.to_string())?
}
#[tauri::command]
pub async fn load_ai_lap(engine:State<'_,Arc<TelemetryEngine>>,track:String,id:String)->Result<super::lmu::ai::Reference,String>{
    let dir=engine.sessions_dir.join("ai");
    tokio::task::spawn_blocking(move||super::lmu::ai::load(&dir,&track,&id)).await.map_err(|e|e.to_string())?
}
#[tauri::command]
pub async fn delete_ai_lap(engine:State<'_,Arc<TelemetryEngine>>,track:String,id:String)->Result<(),String>{
    let dir=engine.sessions_dir.join("ai");
    tokio::task::spawn_blocking(move||super::lmu::ai::delete(&dir,&track,&id)).await.map_err(|e|e.to_string())?
}

/// List locally recorded sessions, newest first.
#[tauri::command]
pub async fn list_sessions(
    engine: State<'_, Arc<TelemetryEngine>>,
    since: Option<u64>,
) -> Result<Vec<RecordedSessionSummary>, String> {
    let dir = engine.sessions_dir.clone();
    tokio::task::spawn_blocking(move || match since {
        Some(ms) => recorder::list_sessions_since(&dir, ms),
        None => recorder::list_sessions(&dir),
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackOutline {
    points: Vec<[f32; 2]>,
    starts_at_line: bool,
}

#[tauri::command]
pub async fn lmu_track_outline(
    engine: State<'_, Arc<TelemetryEngine>>,
    track: String,
    version: Option<i32>,
) -> Result<Option<TrackOutline>, String> {
    let dir = engine.sessions_dir.clone();
    tokio::task::spawn_blocking(move || {
        let recorded = |points| TrackOutline { points, starts_at_line: true };
        let outline = recorder::track_outline(&dir, &track, version).map(recorded)
            // The first point of the game's centreline isn't necessarily start/finish.
            .or_else(|| super::lmu::outline::load(&track)
                .map(|points| TrackOutline { points, starts_at_line: false }))
            // Older PITWALL recordings have no version. Geometry only, never pace.
            .or_else(|| version.and_then(|_| recorder::track_outline(&dir, &track, None)).map(recorded));
        if let Some(ref map) = outline {
            let source = if map.starts_at_line { "recording" } else { "LMU WebUI" };
            log::info!("overlay: circuit loaded from {source} ({} points)", map.points.len());
        }
        outline
    })
        .await.map_err(|e| e.to_string())
}

/// Load a full recorded session (including all lap samples) by `id`.
#[tauri::command]
pub async fn load_session(
    engine: State<'_, Arc<TelemetryEngine>>,
    id: String,
) -> Result<RecordedSession, String> {
    let dir = engine.sessions_dir.clone();
    tokio::task::spawn_blocking(move || recorder::load_session(&dir, &id))
        .await.map_err(|e| e.to_string())?
}

/// Delete a locally recorded session by `id`.
#[tauri::command]
pub async fn delete_session(
    engine: State<'_, Arc<TelemetryEngine>>,
    id: String,
) -> Result<(), String> {
    recorder::delete_session(&engine.sessions_dir, &id)
}

/// Read whether automatic lap recording is enabled.
#[tauri::command]
pub async fn get_recording_enabled(
    engine: State<'_, Arc<TelemetryEngine>>,
) -> Result<bool, String> {
    Ok(engine.recording_enabled.load(Ordering::Relaxed))
}

/// Toggle automatic lap recording on or off.
#[tauri::command]
pub async fn set_recording_enabled(
    engine: State<'_, Arc<TelemetryEngine>>,
    enabled: bool,
) -> Result<(), String> {
    engine.recording_enabled.store(enabled, Ordering::Relaxed);
    Ok(())
}

/// Install the engine into the app's managed state. Call from `setup`.
pub fn register<R: Runtime>(app: &AppHandle<R>) {
    let sessions_dir = app
        .path()
        .app_data_dir()
        .map(|d| d.join("sessions"))
        .unwrap_or_else(|_| std::env::temp_dir().join("pitwall-sessions"));
    app.manage(Arc::new(TelemetryEngine::new(sessions_dir)));
}
