//! Telemetry subsystem.
//!
//! A [`TelemetrySource`] produces [`Frame`]s (and an initial [`Session`]) from
//! either a real sim (iRacing / ACC, Windows only) or the always-available
//! [`mock::MockSource`]. The [`engine`] drives the active source at ~60 Hz and
//! streams frames to the frontend over an [`ipc::Channel`](tauri::ipc::Channel)
//! (not the global event system — see [`engine`] for why).

pub mod engine;
pub mod lmu;
pub mod model;
pub mod mock;
pub mod recorder;
pub mod sims;

use async_trait::async_trait;

use model::{Frame, Session};

/// Result type for source operations.
pub type Result<T> = std::result::Result<T, Error>;

/// Errors that can occur while connecting to or reading from a source.
///
/// `Connect`/`Ended` are only constructed by the Windows-gated sim sources, so
/// they read as dead code on macOS/Linux builds.
#[derive(Debug, thiserror::Error)]
#[cfg_attr(not(windows), allow(dead_code))]
pub enum Error {
    /// The sim is not running, the shared memory / SDK handshake failed, or the
    /// connection dropped.
    #[error("failed to connect to sim: {0}")]
    Connect(String),

    /// The requested source is not available on this platform (e.g. asking for
    /// iRacing on macOS).
    #[error("{0}")]
    Unsupported(String),

    /// The source produced no further frames (sim closed).
    #[error("telemetry stream ended")]
    Ended,
}

/// One step yielded by a [`TelemetrySource`].
pub enum SourceEvent {
    /// Simulator is open, currently in main menus / lobby with no car loaded.
    Menu,
    /// Car is loaded in a session: `in_realtime == false` means Pit Garage / Setup
    /// monitor; `in_realtime == true` means sitting in the cockpit driving.
    Frame { frame: Frame, in_realtime: bool },
}

/// A source of telemetry frames.
///
/// Implementations poll an underlying transport (shared memory, the iRacing
/// SDK, or a synthetic generator) and yield one [`Frame`] per call to
/// [`next_frame`](TelemetrySource::next_frame).
#[async_trait]
pub trait TelemetrySource: Send {
    fn attach_ai(&mut self, _capture: lmu::ai::Capture) {}
    /// The current session metadata, if the source can provide it. Called once
    /// after connecting (and may be called again to refresh).
    async fn session(&mut self) -> Option<Session>;

    /// Await and return the next telemetry frame.
    ///
    /// Returns [`Error::Ended`] when the underlying stream has closed.
    async fn next_frame(&mut self) -> Result<Frame>;

    /// Await the next lifecycle/telemetry event. Defaults to wrapping
    /// [`next_frame`](TelemetrySource::next_frame) as an on-track driving frame.
    async fn next_event(&mut self) -> Result<SourceEvent> {
        let frame = self.next_frame().await?;
        Ok(SourceEvent::Frame {
            frame,
            in_realtime: true,
        })
    }

    /// Return updated [`Session`] metadata when the player switches car, track,
    /// or session without dropping the shared-memory connection (e.g. LMU).
    async fn poll_session_change(&mut self) -> Option<Session> {
        None
    }
}
