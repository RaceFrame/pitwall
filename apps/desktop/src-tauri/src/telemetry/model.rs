//! Wire model for telemetry data.
//!
//! These structs are the single source of truth shared with the TypeScript
//! frontend. They are serialized with `rename_all = "camelCase"` so the JSON
//! keys match the `TelemetryFrame` / `SessionFrame` contract byte-for-byte,
//! including the nested `lap` and `tyres` objects.

use serde::{Deserialize, Serialize};

/// Origin of a telemetry/session frame.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Iracing,
    Acc,
    Lmu,
    Mock,
}

impl Source {
    /// Parse the `source` argument passed from the frontend.
    pub fn parse(value: &str) -> Option<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "iracing" => Some(Source::Iracing),
            "acc" => Some(Source::Acc),
            "lmu" => Some(Source::Lmu),
            "mock" => Some(Source::Mock),
            _ => None,
        }
    }
}

/// Lap timing block. Times are in milliseconds.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Lap {
    /// Current lap number (1-based).
    pub current: u32,
    /// Last completed lap time, ms. `None` until a lap has been completed.
    pub last_ms: Option<f64>,
    /// Best lap time, ms. `None` until a valid lap has been set.
    pub best_ms: Option<f64>,
    /// Elapsed time on the current lap, ms.
    pub current_ms: f64,
    /// Delta vs best, ms (negative = faster). `None` when there is no best.
    pub delta_ms: Option<f64>,
}

/// Per-corner tyre data, ordered `[FL, FR, RL, RR]`.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tyres {
    /// Tyre temperatures in degrees Celsius `[FL, FR, RL, RR]`.
    pub temp_c: [f64; 4],
    /// Tyre pressures in kPa `[FL, FR, RL, RR]`.
    pub pressure_kpa: [f64; 4],
    /// Remaining tyre life `0..100` `[FL, FR, RL, RR]`, when reported by the sim.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub wear_pct: Option<[f64; 4]>,
}

/// Hybrid electric boost motor mode.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum HybridMotorState {
    Unavailable,
    Inactive,
    Propulsion,
    Regen,
}

impl Default for HybridMotorState {
    fn default() -> Self {
        HybridMotorState::Unavailable
    }
}

/// Endurance / LMU-specific energy, hybrid, and electronics telemetry.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Endurance {
    /// Virtual energy remaining in percent `0..100`.
    pub virtual_energy_pct: f64,
    /// Hybrid battery state of charge in percent `0..100`.
    pub soc_pct: f64,
    /// Hybrid motor regeneration power in kW.
    pub regen_kw: f64,
    /// Electric boost motor operating state.
    pub motor_state: HybridMotorState,
    /// Front brake bias percentage `0..100`.
    pub brake_bias_pct: f64,
    pub tc: u8,
    pub tc_max: u8,
    pub tc_slip: u8,
    pub tc_slip_max: u8,
    pub tc_cut: u8,
    pub tc_cut_max: u8,
    pub abs: u8,
    pub abs_max: u8,
    pub motor_map: u8,
    pub motor_map_max: u8,
    pub tc_active: bool,
    pub abs_active: bool,
    pub speed_limiter_active: bool,
    pub lap_invalidated: bool,
}

/// A single telemetry frame. Mirrors the `TelemetryFrame` TS contract.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Frame {
    pub source: Source,
    /// Epoch milliseconds.
    pub timestamp: f64,
    /// Speed in metres per second.
    pub speed_ms: f64,
    pub rpm: f64,
    /// -1 = reverse, 0 = neutral, 1..n.
    pub gear: i32,
    /// 0..1.
    pub throttle: f64,
    /// 0..1.
    pub brake: f64,
    /// 0..1.
    pub clutch: f64,
    /// Steering angle in radians, negative = left, positive = right.
    pub steering_angle: f64,
    pub fuel_liters: f64,
    /// Average fuel burned per lap, litres.
    pub fuel_per_lap_l: f64,
    /// Position around the lap, normalised 0..1 (0 = start/finish line).
    pub lap_dist_pct: f64,
    pub lap: Lap,
    /// Race position (1-based).
    pub position: u32,
    pub tyres: Tyres,
    /// Endurance / hybrid / electronics data (populated natively by LMU).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub endurance: Option<Endurance>,
}

/// Session metadata. Mirrors the `SessionFrame` TS contract.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub source: Source,
    pub track_name: String,
    pub car_name: String,
    pub session_type: SessionType,
    /// `None` for timed sessions.
    pub total_laps: Option<u32>,
    /// Track surface temperature, °C.
    pub track_temp_c: f64,
    /// Ambient air temperature, °C.
    pub air_temp_c: f64,
}

/// Session category.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SessionType {
    Practice,
    Qualifying,
    Race,
    Unknown,
}

impl Default for SessionType {
    fn default() -> Self {
        SessionType::Unknown
    }
}
