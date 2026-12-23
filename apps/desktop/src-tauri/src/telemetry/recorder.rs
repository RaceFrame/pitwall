//! Local post-session telemetry recorder and storage.
//!
//! Hooks into [`super::engine`] to capture completed laps for every supported
//! sim (LMU, iRacing, ACC, and Mock) at ~650 distance-spaced samples per lap,
//! flushing each session atomically as JSON under `<app_data_dir>/sessions/`.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tokio::sync::mpsc;

use super::model::{Frame, Session, SessionType, Source};

/// Minimum normalized lap distance delta between stored samples (~667 pts/lap,
/// ~6.5 m per sample at Interlagos / ~20 m at Le Mans for crisp pedal traces).
const SAMPLE_DIST_STEP: f64 = 0.0015;
/// Minimum samples required before a lap rollover is saved (filters pit/out-lap noise).
const MIN_SAMPLES_PER_LAP: usize = 15;
/// Maximum samples retained for a single lap (safety cap against corrupted telemetry).
const MAX_SAMPLES_PER_LAP: usize = 2_000;
/// Minimum plausible lap time in ms (5 seconds).
const MIN_PLAUSIBLE_LAP_MS: f64 = 5_000.0;

/// One downsampled telemetry point along a lap.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LapSample {
    /// Normalised distance around the lap `0.0..=1.0`.
    pub d: f32,
    /// Elapsed seconds into the lap.
    pub t: f32,
    /// Speed in km/h.
    pub spd: f32,
    /// Engine RPM.
    pub rpm: f32,
    /// Selected gear (-1 = R, 0 = N, 1..n).
    pub g: i8,
    /// Throttle `0..1`.
    pub thr: f32,
    /// Brake `0..1`.
    pub brk: f32,
    /// Steering angle in degrees (negative = left, positive = right).
    pub steer: f32,
    /// Fuel remaining in litres.
    pub fuel: f32,
    /// Tyre temps °C `[FL, FR, RL, RR]`.
    pub t_fl: f32,
    pub t_fr: f32,
    pub t_rl: f32,
    pub t_rr: f32,
    /// LMU Virtual Energy remaining % (when reported).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ve: Option<f32>,
    /// LMU Battery SoC % (when reported).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub soc: Option<f32>,
    /// Horizontal world X coordinate in metres (for real circuit track map).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub x: Option<f32>,
    /// Horizontal world Z coordinate in metres (for real circuit track map).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub z: Option<f32>,
}


#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Conditions {
    Dry,
    Wet,
    Mixed,
}

fn combine_conditions(a: Conditions, b: Conditions) -> Conditions {
    if a == b { a } else { Conditions::Mixed }
}

/// One completed lap inside a recorded session.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordedLap {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub weather: Option<Conditions>,
    pub lap_number: u32,
    /// Local time of lap start. Older recordings only have a session timestamp.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub started_at_ms: Option<u64>,
    pub lap_time_ms: f64,
    pub valid: bool,
    pub fuel_used_l: f64,
    pub max_speed_kmh: f64,
    pub samples: Vec<LapSample>,
}

/// Lightweight session metadata for listing sessions without loading samples.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordedSessionSummary {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub game_version: Option<i32>,
    pub weather: Option<Conditions>,
    pub track_temp_c: f64,
    pub air_temp_c: f64,
    pub id: String,
    pub source: Source,
    pub track_name: String,
    pub car_name: String,
    pub session_type: SessionType,
    pub started_at_ms: u64,
    pub lap_count: usize,
    pub best_lap_ms: Option<f64>,
    /// Only valid laps with enough continuous samples for a ghost comparison.
    pub reference_lap_ms: Option<f64>,
}

// Keep in sync with sanitizeLapSamples / isCompleteLap in analysisUtils.ts.
pub(super) fn has_complete_trace(lap: &RecordedLap) -> bool {
    let start = lap.samples.windows(2)
        .rposition(|pair| pair[1].d as f64 + 0.25 < pair[0].d as f64)
        .map_or(0, |i| i + 1);
    let Some(first) = lap.samples.get(start) else { return false };
    let seconds = lap.lap_time_ms / 1000.0;
    let end = lap.samples.last().unwrap().t as f64;
    let begin = first.t as f64;
    if !seconds.is_finite() || seconds < 5.0 || begin < 0.0 || begin > seconds * 0.18
        || end - begin < seconds * 0.70 || end > seconds * 1.10
        || lap.samples[start..].windows(2).any(|p| {
            let dt = (p[1].t - p[0].t) as f64;
            !dt.is_finite() || dt < 0.0 || dt > (seconds * 0.10).max(5.0)
        }) { return false; }
    let mut last = first.d;
    let mut count = 1;
    for sample in &lap.samples[start + 1..] {
        if sample.d > last {
            last = sample.d;
            count += 1;
        }
    }
    count >= 15 && first.d <= 0.14 && last >= 0.86 && last - first.d >= 0.78
}

/// Full persisted session with all recorded laps.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordedSession {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub game_version: Option<i32>,
    pub id: String,
    pub source: Source,
    pub track_name: String,
    pub car_name: String,
    pub session_type: SessionType,
    pub started_at_ms: u64,
    pub track_temp_c: f64,
    pub air_temp_c: f64,
    pub laps: Vec<RecordedLap>,
}

impl RecordedSession {
    pub fn summary(&self) -> RecordedSessionSummary {
        let best_lap_ms = self.laps.iter()
            .filter(|l| l.valid && has_complete_trace(l))
            .map(|l| l.lap_time_ms)
            .reduce(f64::min);

        RecordedSessionSummary {
            game_version: self.game_version,
            weather: self.laps.iter().filter_map(|lap| lap.weather).reduce(combine_conditions),
            track_temp_c: self.track_temp_c,
            air_temp_c: self.air_temp_c,
            id: self.id.clone(),
            source: self.source,
            track_name: self.track_name.clone(),
            car_name: self.car_name.clone(),
            session_type: self.session_type,
            started_at_ms: self.started_at_ms,
            lap_count: self.laps.len(),
            best_lap_ms,
            reference_lap_ms: best_lap_ms,
        }
    }
}

/// Live recorder owned by a running telemetry poll loop.
pub struct SessionRecorder {
    sessions_dir: PathBuf,
    enabled: Arc<AtomicBool>,
    /// Optional non-blocking FIFO writer channel so the 60 Hz poll loop never
    /// performs synchronous disk I/O. When `None`, writes happen synchronously
    /// (used by deterministic unit tests).
    save_tx: Option<mpsc::UnboundedSender<RecordedSession>>,
    session: Option<RecordedSession>,
    active_lap: Option<u32>,
    lap_started_at_ms: Option<u64>,
    lap_start_fuel: Option<f64>,
    lap_weather: Option<Conditions>,
    lap_invalidated: bool,
    lap_max_speed_kmh: f64,
    last_sample_dist: f64,
    samples: Vec<LapSample>,
}

impl SessionRecorder {
    /// Synchronous recorder (useful for deterministic unit tests).
    #[cfg_attr(not(test), allow(dead_code))]
    pub fn new(sessions_dir: PathBuf, enabled: Arc<AtomicBool>) -> Self {
        Self {
            sessions_dir,
            enabled,
            save_tx: None,
            session: None,
            active_lap: None,
            lap_started_at_ms: None,
            lap_start_fuel: None,
            lap_weather: None,
            lap_invalidated: false,
            lap_max_speed_kmh: 0.0,
            last_sample_dist: -1.0,
            samples: Vec::new(),
        }
    }

    /// Non-blocking recorder that offloads session JSON writes onto a dedicated
    /// sequential `spawn_blocking` worker task so the 60 Hz poll loop never
    /// stalls on disk I/O (even in multi-hour endurance stints).
    pub fn with_async_writer(sessions_dir: PathBuf, enabled: Arc<AtomicBool>) -> Self {
        let (tx, mut rx) = mpsc::unbounded_channel::<RecordedSession>();
        let writer_dir = sessions_dir.clone();
        tokio::task::spawn_blocking(move || {
            while let Some(mut snapshot) = rx.blocking_recv() {
                // Coalesce any queued snapshots for the same session so rapid
                // back-to-back writes only hit disk once with the newest state.
                while let Ok(newer) = rx.try_recv() {
                    if newer.id == snapshot.id {
                        snapshot = newer;
                    } else {
                        if let Err(err) = save_session(&writer_dir, &snapshot) {
                            log::warn!("recorder: failed to save session {}: {err}", snapshot.id);
                        }
                        snapshot = newer;
                    }
                }
                if let Err(err) = save_session(&writer_dir, &snapshot) {
                    log::warn!("recorder: failed to save session {}: {err}", snapshot.id);
                }
            }
        });

        Self {
            sessions_dir,
            enabled,
            save_tx: Some(tx),
            session: None,
            active_lap: None,
            lap_started_at_ms: None,
            lap_start_fuel: None,
            lap_weather: None,
            lap_invalidated: false,
            lap_max_speed_kmh: 0.0,
            last_sample_dist: -1.0,
            samples: Vec::new(),
        }
    }

    /// Initialize (or reset) the active recording session from session metadata.
    pub fn on_session(&mut self, meta: &Session) {
        let now_ms = now_epoch_ms();
        let slug = sanitize_slug(&meta.track_name);
        let id = format!("{now_ms}_{slug}");
        self.session = Some(RecordedSession {
            game_version: meta.game_version,
            id,
            source: meta.source,
            track_name: meta.track_name.clone(),
            car_name: meta.car_name.clone(),
            session_type: meta.session_type,
            started_at_ms: now_ms,
            track_temp_c: meta.track_temp_c,
            air_temp_c: meta.air_temp_c,
            laps: Vec::new(),
        });
        self.reset_lap_buffer(None);
    }

    /// Ingest a live telemetry frame; persists the session whenever a lap completes.
    pub fn on_frame(&mut self, frame: &Frame) {
        if !self.enabled.load(Ordering::Relaxed) {
            return;
        }
        if self.session.is_none() {
            // Synthesise a minimal session container if frames arrive before session metadata.
            self.on_session(&Session {
                game_version: None,
                source: frame.source,
                track_name: "Unknown Track".to_string(),
                car_name: "Unknown Car".to_string(),
                session_type: SessionType::Unknown,
                total_laps: None,
                session_duration_sec: None,
                track_temp_c: 0.0,
                air_temp_c: 0.0,
                fuel_capacity_l: None,
            });
        }

        let lap_num = frame.lap.current;
        match self.active_lap {
            None => {
                self.active_lap = Some(lap_num);
                self.lap_start_fuel = Some(frame.fuel_liters);
            }
            Some(prev) if lap_num > prev => {
                self.finalize_lap(prev, frame);
                self.reset_lap_buffer(Some(lap_num));
                self.lap_start_fuel = Some(frame.fuel_liters);
            }
            Some(prev) if lap_num < prev => {
                // Session restarted; discard incomplete lap buffer.
                self.reset_lap_buffer(Some(lap_num));
                self.lap_start_fuel = Some(frame.fuel_liters);
            }
            _ => {}
        }

        // Online, the server settles lap validity at the line. Never use a
        // provisional timing flag to discard the whole trace before then.
        if frame.lap.server_last_valid.is_none()
            && (frame.lap.timing_unavailable || frame.endurance.as_ref().is_some_and(|e| e.lap_invalidated))
        {
            self.lap_invalidated = true;
        }

        let speed_kmh = frame.speed_ms * 3.6;
        if speed_kmh > self.lap_max_speed_kmh {
            self.lap_max_speed_kmh = speed_kmh;
        }

        let dist = frame.lap_dist_pct.clamp(0.0, 1.0);
        // On out-laps (pit exit), sims often wrap `lapDistPct` from ~0.95 back
        // to ~0.0 as the car crosses start/finish without advancing the lap
        // counter yet. Reset the buffer on a large backward wrap so traces stay
        // strictly monotonic and never draw horizontal lines across the chart.
        if self.last_sample_dist >= 0.0 && dist + 0.25 < self.last_sample_dist {
            self.samples.clear();
            self.lap_weather = None;
            self.last_sample_dist = -1.0;
        }


        // Coarse local comparison buckets, not an estimate of tyre grip.
        if let Some(w) = &frame.weather {
            if w.raining.is_finite() && w.avg_wetness.is_finite() {
                let current = if w.raining > 0.0 || w.avg_wetness >= 0.01 {
                    Conditions::Wet
                } else {
                    Conditions::Dry
                };
                self.lap_weather = Some(self.lap_weather.map_or(current, |prev| {
                    combine_conditions(prev, current)
                }));
            }
        }

        let should_sample = self.samples.is_empty()
            || (self.samples.len() < MAX_SAMPLES_PER_LAP
                && dist >= self.last_sample_dist + SAMPLE_DIST_STEP);

        if should_sample {
            if self.samples.is_empty() {
                // Joining a running lap must not make it look like a new lap.
                let elapsed = frame.lap.current_ms;
                self.lap_started_at_ms = Some(if elapsed.is_finite() && elapsed >= 0.0 {
                    now_epoch_ms().saturating_sub(elapsed.ceil() as u64)
                } else {
                    0
                });
            }
            self.last_sample_dist = dist;
            let (ve, soc) = match frame.endurance.as_ref() {
                Some(e) => (Some(e.virtual_energy_pct as f32), Some(e.soc_pct as f32)),
                None => (None, None),
            };
            let (x, z) = match frame.world_pos {
                Some([wx, wz]) => (Some(wx as f32), Some(wz as f32)),
                None => (None, None),
            };
            self.samples.push(LapSample {
                d: dist as f32,
                t: (frame.lap.current_ms / 1_000.0).max(0.0) as f32,
                spd: speed_kmh as f32,
                rpm: frame.rpm as f32,
                g: frame.gear.clamp(i8::MIN as i32, i8::MAX as i32) as i8,
                thr: frame.throttle.clamp(0.0, 1.0) as f32,
                brk: frame.brake.clamp(0.0, 1.0) as f32,
                steer: frame.steering_angle.to_degrees() as f32,
                fuel: frame.fuel_liters as f32,
                t_fl: frame.tyres.temp_c[0] as f32,
                t_fr: frame.tyres.temp_c[1] as f32,
                t_rl: frame.tyres.temp_c[2] as f32,
                t_rr: frame.tyres.temp_c[3] as f32,
                ve,
                soc,
                x,
                z,
            });
        }
    }

    fn finalize_lap(&mut self, lap_number: u32, next_frame: &Frame) {
        if self.samples.len() < MIN_SAMPLES_PER_LAP {
            return;
        }

        // Reject partial / aborted sub-lap fragments (e.g. pit-exit or ESC mid-lap
        // covering < 70% of the track distance) so they can never be saved as fast
        // "valid" laps and corrupt Track Map / Reference Lap / 2D Ghost Replay.
        let first_d = self.samples.first().map(|s| s.d).unwrap_or(1.0);
        let last_d = self.samples.last().map(|s| s.d).unwrap_or(0.0);
        if (last_d - first_d) < 0.70 {
            return;
        }
        let full_lap_span = first_d <= 0.12 && last_d >= 0.88;

        let fallback_ms = self
            .samples
            .last()
            .map(|s| s.t as f64 * 1_000.0)
            .unwrap_or(0.0);
        let server_valid = next_frame.lap.server_last_valid.map(|confirmed| {
            confirmed && next_frame.lap.current == lap_number + 1
                && first_d <= 0.05 && last_d >= 0.95
                && next_frame.lap.last_ms.is_some_and(|ms| (ms - fallback_ms).abs() <= 1500.0)
        });
        let lap_time_ms = match next_frame.lap.last_ms {
            // Retain a plausible unconfirmed time for later reconciliation
            // against LMU's results. Never carry a stale time into the chart.
            Some(ms) if server_valid == Some(false) && (ms - fallback_ms).abs() > 1500.0 => fallback_ms,
            Some(ms) if ms >= MIN_PLAUSIBLE_LAP_MS => ms,
            _ => fallback_ms,
        };
        if lap_time_ms < MIN_PLAUSIBLE_LAP_MS {
            return;
        }

        let fuel_used_l = self
            .lap_start_fuel
            .map(|start| (start - next_frame.fuel_liters).max(0.0))
            .unwrap_or(0.0);

        let samples = std::mem::take(&mut self.samples);
        let mut lap = RecordedLap {
            weather: self.lap_weather,
            lap_number,
            started_at_ms: self.lap_started_at_ms,
            lap_time_ms,
            valid: !self.lap_invalidated && full_lap_span && server_valid != Some(false),
            fuel_used_l,
            max_speed_kmh: self.lap_max_speed_kmh,
            samples,
        };

        if let Some(session) = self.session.as_mut() {
            lap.valid &= has_complete_trace(&lap);
            session.laps.push(lap);
            if let Some(tx) = &self.save_tx {
                let _ = tx.send(session.clone());
            } else if let Err(err) = save_session(&self.sessions_dir, session) {
                log::warn!("recorder: failed to save session {}: {err}", session.id);
            }
        }
    }

    fn reset_lap_buffer(&mut self, next_lap: Option<u32>) {
        self.active_lap = next_lap;
        self.lap_weather = None;
        self.lap_started_at_ms = None;
        self.lap_start_fuel = None;
        self.lap_invalidated = false;
        self.lap_max_speed_kmh = 0.0;
        self.last_sample_dist = -1.0;
        self.samples.clear();
    }
}

// ----------------------------------------------------------------------
// Persistence helpers (shared with Tauri commands)
// ----------------------------------------------------------------------

pub(crate) fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub(crate) fn sanitize_slug(raw: &str) -> String {
    let mut out = String::new();
    for ch in raw.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
        } else if (ch == ' ' || ch == '-' || ch == '_') && !out.ends_with('-') && !out.is_empty() {
            out.push('-');
        }
        if out.len() >= 28 {
            break;
        }
    }
    let trimmed = out.trim_matches('-');
    if trimmed.is_empty() {
        "session".to_string()
    } else {
        trimmed.to_string()
    }
}

fn validate_session_id(id: &str) -> Result<(), String> {
    if id.is_empty()
        || id.len() > 128
        || !id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err(format!("invalid session id: {id:?}"));
    }
    Ok(())
}

fn session_path(dir: &Path, id: &str) -> Result<PathBuf, String> {
    validate_session_id(id)?;
    Ok(dir.join(format!("{id}.json")))
}

/// Atomically persist `session` to `<dir>/<id>.json`.
pub fn save_session(dir: &Path, session: &RecordedSession) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| format!("failed to create sessions dir: {e}"))?;
    let target = session_path(dir, &session.id)?;
    let tmp = dir.join(format!("{}.json.tmp", session.id));
    let bytes = serde_json::to_vec(session)
        .map_err(|e| format!("failed to serialise session: {e}"))?;
    fs::write(&tmp, bytes).map_err(|e| format!("failed to write temp session: {e}"))?;
    fs::rename(&tmp, &target).map_err(|e| format!("failed to rename session file: {e}"))?;
    Ok(())
}

/// List all saved sessions in `dir`, newest first.
pub fn list_sessions(dir: &Path) -> Result<Vec<RecordedSessionSummary>, String> {
    list_sessions_since(dir, 0)
}

pub fn list_sessions_since(
    dir: &Path,
    since: u64,
) -> Result<Vec<RecordedSessionSummary>, String> {
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let mut summaries = Vec::new();
    let mut results = super::lmu::results::Results::default();
    let entries = fs::read_dir(dir).map_err(|e| format!("failed to read sessions dir: {e}"))?;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        // An older session can acquire new laps. File time is only a cheap
        // prefilter; consent depends on recorded timestamps, never file time.
        if since > 0 && entry.metadata().and_then(|m| m.modified()).ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .is_some_and(|age| age.as_millis() < since as u128) {
            continue;
        }
        if let Ok(raw) = fs::read(&path) {
            if let Ok(mut session) = serde_json::from_slice::<RecordedSession>(&raw) {
                if !session.laps.is_empty() && (since == 0 || session.laps.iter()
                    .any(|lap| lap.started_at_ms.unwrap_or(session.started_at_ms) >= since)) {
                    results.confirm(&mut session);
                    summaries.push(session.summary());
                }
            }
        }
    }
    summaries.sort_by(|a, b| b.started_at_ms.cmp(&a.started_at_ms));
    Ok(summaries)
}

/// Load a full recorded session by `id`.
pub fn load_session(dir: &Path, id: &str) -> Result<RecordedSession, String> {
    let path = session_path(dir, id)?;
    let raw = fs::read(&path).map_err(|e| format!("failed to read session {id}: {e}"))?;
    let mut session = serde_json::from_slice(&raw).map_err(|e| format!("failed to parse session {id}: {e}"))?;
    super::lmu::results::Results::default().confirm(&mut session);
    Ok(session)
}

// Geometry only. An untimed lap can describe the circuit without being a
// legitimate pace reference. No per-frame I/O and no telemetry sent to JS.
pub fn track_outline(dir: &Path, track: &str, version: Option<i32>) -> Option<Vec<[f32; 2]>> {
    let suffix = format!("_{}.json", sanitize_slug(track));
    let mut files: Vec<_> = fs::read_dir(dir).ok()?.flatten()
        .filter(|f| f.file_name().to_string_lossy().ends_with(&suffix))
        .map(|f| f.path()).collect();
    files.sort_unstable();
    for path in files.iter().rev() {
        let Some(s) = fs::read(path).ok().and_then(|bytes| serde_json::from_slice::<RecordedSession>(&bytes).ok())
            else { continue };
        if s.source != Source::Lmu || s.track_name != track || s.game_version != version { continue; }
        let mut laps: Vec<_> = s.laps.iter().filter(|l| has_complete_trace(l)).collect();
        laps.sort_by(|a,b| b.valid.cmp(&a.valid).then(a.lap_time_ms.total_cmp(&b.lap_time_ms)));
        for lap in laps {
            let samples = &lap.samples;
            if samples.len() < 60 || samples[0].d > 0.02 || samples[0].t > 2.0
                || samples.last()?.d < 0.98 || samples.windows(2).any(|p| {
                    let gap = p[1].d - p[0].d;
                    gap <= 0.0 || gap > 0.02 || p[1].t - p[0].t > 2.0
                }) { continue; }
            let Some(points) = samples.iter().map(|p| Some([p.x?,p.z?])).collect::<Option<Vec<_>>>()
                else { continue };
            let mut length = 0.0;
            let mut prev = *points.last()?;
            if points.iter().all(|p| {
                let gap = (p[0]-prev[0]).hypot(p[1]-prev[1]);
                prev = *p;
                length += gap;
                gap <= 120.0
            }) && length > 500.0 { return Some(points); }
        }
    }
    None
}

/// Delete a recorded session by `id`.
pub fn delete_session(dir: &Path, id: &str) -> Result<(), String> {
    let path = session_path(dir, id)?;
    if path.exists() {
        fs::remove_file(&path).map_err(|e| format!("failed to delete session {id}: {e}"))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::telemetry::model::{Endurance, HybridMotorState, Lap, Tyres};

    fn sample_frame(lap: u32, dist: f64, elapsed_ms: f64, fuel: f64, last_ms: Option<f64>) -> Frame {
        Frame {
            source: Source::Lmu,
            timestamp: elapsed_ms,
            speed_ms: 65.0 + (dist * std::f64::consts::TAU).sin() * 20.0,
            rpm: 7_200.0,
            rpm_max: Some(8_500.0),
            gear: 4,
            throttle: 0.85,
            brake: 0.0,
            clutch: 0.0,
            steering_angle: 0.15,
            fuel_liters: fuel,
            fuel_per_lap_l: 3.2,
            session_remaining_sec: None,
            display_lap_dist_pct: None,
            lap_dist_pct: dist,
            lap: Lap {
                server_last_valid: None,
                timing_unavailable: false,
                current: lap,
                last_ms,
                best_ms: last_ms,
                current_ms: elapsed_ms,
                delta_ms: Some(-120.0),
                estimated_lap_ms: None,
            },
            position: 2,
            tyres: Tyres {
                temp_c: [88.0, 90.0, 92.0, 91.0],
                pressure_kpa: [185.0; 4],
                wear_pct: Some([95.0; 4]),
                ..Default::default()
            },
            endurance: Some(Endurance {
                virtual_energy_pct: 78.0,
                soc_pct: 60.0,
                regen_kw: 0.0,
                motor_state: HybridMotorState::Propulsion,
                brake_bias_pct: 56.0,
                ..Default::default()
            }),
            world_pos: Some([
                (dist * std::f64::consts::TAU).cos() * 300.0,
                (dist * std::f64::consts::TAU).sin() * 200.0,
            ]),
            radar: None,
            field: None,
            weather: None,
        }
    }

    #[test]
    fn records_completed_lap_and_persists_roundtrip() {
        let dir = std::env::temp_dir().join(format!("pitwall_rec_test_{}", now_epoch_ms()));
        let enabled = Arc::new(AtomicBool::new(true));
        let mut rec = SessionRecorder::new(dir.clone(), enabled);

        rec.on_session(&Session {
            game_version: Some(123),
            source: Source::Lmu,
            track_name: "Circuit de la Sarthe".to_string(),
            car_name: "Ferrari 499P".to_string(),
            session_type: SessionType::Race,
            total_laps: None,
            session_duration_sec: None,
            track_temp_c: 32.0,
            air_temp_c: 23.0,
            fuel_capacity_l: None,
        });

        // Simulate lap 1 across 40 distance steps (~120s lap, burning 3.4 L).
        for step in 0..40 {
            let d = step as f64 / 40.0;
            let mut f = sample_frame(1, d, d * 120_000.0, 70.0 - d * 3.4, None);
            f.weather = Some(crate::telemetry::model::Weather {
                raining: if step == 30 { 0.3 } else { 0.0 },
                ..Default::default()
            });
            rec.on_frame(&f);
        }
        // Roll over to lap 2 with official last_ms.
        rec.on_frame(&sample_frame(2, 0.005, 500.0, 66.6, Some(119_850.0)));

        let list = list_sessions(&dir).expect("list sessions");
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].game_version, Some(123));
        assert_eq!(list[0].weather, Some(Conditions::Mixed));
        let wire = serde_json::to_value(&list[0]).unwrap();
        assert_eq!(wire["gameVersion"], 123);
        assert_eq!(wire["weather"], "mixed");
        assert_eq!(wire["airTempC"], 23.0);
        let start = list[0].started_at_ms;
        let mut ongoing = load_session(&dir, &list[0].id).unwrap();
        let mut legacy = serde_json::to_value(&ongoing).unwrap();
        legacy.as_object_mut().unwrap().remove("gameVersion");
        legacy["laps"][0].as_object_mut().unwrap().remove("weather");
        let old: RecordedSession = serde_json::from_value(legacy).unwrap();
        assert_eq!(old.summary().game_version, None);
        assert_eq!(old.summary().weather, None);
        let lap_start = ongoing.laps[0].started_at_ms.unwrap();
        assert!(lap_start >= start);
        ongoing.started_at_ms = start - 10000;
        save_session(&dir, &ongoing).unwrap();
        assert_eq!(list_sessions_since(&dir, lap_start).unwrap().len(), 1);
        assert!(list_sessions_since(&dir, lap_start + 1).unwrap().is_empty());
        ongoing.laps[0].started_at_ms = None;
        save_session(&dir, &ongoing).unwrap();
        assert!(list_sessions_since(&dir, lap_start).unwrap().is_empty());
        assert_eq!(list[0].track_name, "Circuit de la Sarthe");
        assert_eq!(list[0].lap_count, 1);
        assert_eq!(list[0].best_lap_ms, Some(119_850.0));

        let loaded = load_session(&dir, &list[0].id).expect("load session");
        assert_eq!(loaded.laps.len(), 1);
        let lap = &loaded.laps[0];
        assert_eq!(lap.lap_number, 1);
        assert!(lap.valid);
        assert!((lap.fuel_used_l - 3.4).abs() < 1e-3);
        assert!(lap.samples.len() >= 30);
        assert_eq!(lap.samples[0].ve, Some(78.0));
        assert!(lap.samples[0].x.is_some());
        assert!(lap.samples[0].z.is_some());
        let mut history = loaded.clone();
        history.laps[0].samples = (0..=20).map(|i| LapSample {
            d: i as f32 / 20.0, t: 119.85 * i as f32 / 20.0, ..lap.samples[0].clone()
        }).collect();
        assert_eq!(history.summary().reference_lap_ms, Some(119_850.0));
        let mut stale = history.clone();
        stale.laps[0].lap_time_ms = 6_035_229.0;
        for s in &mut stale.laps[0].samples { s.t += 5915.689; }
        assert_eq!(stale.summary().reference_lap_ms, None);
        assert_eq!(stale.summary().best_lap_ms, None);
        history.laps[0].valid = false;
        assert_eq!(history.summary().reference_lap_ms, None);
        history.laps[0].valid = true;
        history.laps[0].samples.truncate(12);
        assert_eq!(history.summary().reference_lap_ms, None);

        // Path traversal is rejected.
        assert!(load_session(&dir, "../etc/passwd").is_err());

        delete_session(&dir, &list[0].id).expect("delete session");
        assert!(list_sessions(&dir).unwrap().is_empty());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn skips_recording_when_disabled_and_tracks_invalid_laps() {
        let dir = std::env::temp_dir().join(format!("pitwall_rec_flags_{}", now_epoch_ms()));
        let enabled = Arc::new(AtomicBool::new(false));
        let mut rec = SessionRecorder::new(dir.clone(), Arc::clone(&enabled));

        rec.on_session(&Session {
            game_version: None,
            source: Source::Lmu,
            track_name: "Spa".to_string(),
            car_name: "Porsche 963".to_string(),
            session_type: SessionType::Practice,
            total_laps: None,
            session_duration_sec: None,
            track_temp_c: 28.0,
            air_temp_c: 20.0,
            fuel_capacity_l: None,
        });

        // Disabled: no laps should be persisted.
        for step in 0..30 {
            let d = step as f64 / 30.0;
            rec.on_frame(&sample_frame(1, d, d * 125_000.0, 60.0 - d * 2.5, None));
        }
        rec.on_frame(&sample_frame(2, 0.01, 400.0, 57.5, Some(125_000.0)));
        assert!(list_sessions(&dir).unwrap().is_empty());

        // Re-enable and run an invalidated lap.
        enabled.store(true, Ordering::Relaxed);
        for step in 0..30 {
            let d = step as f64 / 30.0;
            let mut f = sample_frame(2, d, d * 124_000.0, 57.5 - d * 2.5, None);
            if step == 10 {
                f.endurance.as_mut().unwrap().lap_invalidated = true;
            }
            rec.on_frame(&f);
        }
        rec.on_frame(&sample_frame(3, 0.01, 400.0, 55.0, Some(124_000.0)));

        let list = list_sessions(&dir).unwrap();
        assert_eq!(list.len(), 1);
        let loaded = load_session(&dir, &list[0].id).unwrap();
        assert_eq!(loaded.laps.len(), 1);
        assert!(!loaded.laps[0].valid);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn multiplayer_uses_the_server_time_and_never_ranks_a_fallback_clock() {
        let dir = tempfile::tempdir().unwrap();
        let mut rec = SessionRecorder::new(dir.path().into(), Arc::new(AtomicBool::new(true)));
        for lap in 1..=4 {
            let (last, confirmed) = match lap {
                2 => (Some(120_000.),true),
                3 => (Some(120_000.),false),
                4 => (Some(90_000.),true),
                _ => (None,false),
            };
            for step in 0..=120 {
                let d = step as f64 / 120.;
                let mut frame = sample_frame(lap, d, d * 120_000., 60. - d*3., last);
                frame.lap.server_last_valid = Some(confirmed);
                frame.lap.timing_unavailable = step == 7;
                rec.on_frame(&frame);
            }
        }
        let s = rec.session.unwrap();
        assert_eq!(s.laps.iter().map(|l| l.valid).collect::<Vec<_>>(), [true,false,false]);
        assert_eq!(s.summary().best_lap_ms, Some(120_000.));
    }

    #[tokio::test]
    async fn async_writer_persists_without_blocking_poll_loop() {
        let dir = std::env::temp_dir().join(format!("pitwall_rec_async_{}", now_epoch_ms()));
        let enabled = Arc::new(AtomicBool::new(true));
        {
            let mut rec = SessionRecorder::with_async_writer(dir.clone(), enabled);
            rec.on_session(&Session {
                game_version: None,
                source: Source::Lmu,
                track_name: "Monza".to_string(),
                car_name: "Toyota GR010".to_string(),
                session_type: SessionType::Race,
                total_laps: None,
                session_duration_sec: None,
                track_temp_c: 35.0,
                air_temp_c: 26.0,
                fuel_capacity_l: None,
            });
            for step in 0..30 {
                let d = step as f64 / 30.0;
                rec.on_frame(&sample_frame(1, d, d * 95_000.0, 70.0 - d * 2.8, None));
            }
            rec.on_frame(&sample_frame(2, 0.01, 300.0, 67.2, Some(95_000.0)));
        }
        // Wait briefly for background writer thread to flush on channel drop.
        for _ in 0..40 {
            if !list_sessions(&dir).unwrap().is_empty() {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(25)).await;
        }
        let list = list_sessions(&dir).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].track_name, "Monza");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn keeps_samples_monotonic_across_outlap_pit_wrap() {
        let dir = std::env::temp_dir().join(format!("pitwall_rec_wrap_{}", now_epoch_ms()));
        let enabled = Arc::new(AtomicBool::new(true));
        let mut rec = SessionRecorder::new(dir.clone(), enabled);

        rec.on_session(&Session {
            game_version: None,
            source: Source::Lmu,
            track_name: "Interlagos".to_string(),
            car_name: "Aston Martin Valkyrie LMH".to_string(),
            session_type: SessionType::Practice,
            total_laps: None,
            session_duration_sec: None,
            track_temp_c: 24.0,
            air_temp_c: 18.0,
            fuel_capacity_l: None,
        });

        // Pit exit near end of previous lap (0.90 -> 0.98), then wraps to 0.01..0.99.
        rec.on_frame(&sample_frame(1, 0.90, 1_000.0, 60.0, None));
        rec.on_frame(&sample_frame(1, 0.96, 3_000.0, 59.9, None));
        for step in 1..=30 {
            let d = step as f64 / 31.0;
            rec.on_frame(&sample_frame(1, d, 4_000.0 + d * 95_000.0, 59.8 - d * 2.0, None));
        }
        rec.on_frame(&sample_frame(2, 0.01, 500.0, 57.8, Some(97_000.0)));

        let list = list_sessions(&dir).unwrap();
        assert_eq!(list.len(), 1);
        let loaded = load_session(&dir, &list[0].id).unwrap();
        let samples = &loaded.laps[0].samples;
        assert!(samples.len() >= 25);
        for w in samples.windows(2) {
            assert!(
                w[1].d > w[0].d,
                "samples must be strictly monotonic: {} -> {}",
                w[0].d,
                w[1].d
            );
        }
        let _ = fs::remove_dir_all(&dir);
    }
}
