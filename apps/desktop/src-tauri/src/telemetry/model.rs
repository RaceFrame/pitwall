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
    /// LMU multiplayer only. Was a fresh time confirmed at the last crossing?
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub server_last_valid: Option<bool>,
    /// LMU is in the garage, on an untimed lap, or has a stale lap clock.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub timing_unavailable: bool,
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
    /// Sim-estimated lap time, ms (e.g. LMU `mEstimatedLapTime`), when reported.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub estimated_lap_ms: Option<f64>,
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
    /// Inner carcass temperatures in °C `[FL, FR, RL, RR]`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub carcass_temp_c: Option<[f64; 4]>,
    /// Brake disc temperatures in °C `[FL, FR, RL, RR]`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub brake_temp_c: Option<[f64; 4]>,
    /// Optimal tyre operating temperature in °C `[FL, FR, RL, RR]`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub optimal_temp_c: Option<[f64; 4]>,
    /// Front tyre compound name (e.g. `"Soft"`, `"Medium"`, `"Hard"`, `"Wet"`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub front_compound: Option<String>,
    /// Rear tyre compound name.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rear_compound: Option<String>,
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
    /// Whether this car/class actually uses Virtual Energy (`false` for LMP2/LMP3/GTE).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub has_virtual_energy: Option<bool>,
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
    /// 8-zone body damage severity (`0` = clean, `1` = light, `2` = heavy).
    pub dent_severity: [u8; 8],
    /// Whether any aero/wheel part has detached.
    pub detached: bool,
    /// Whether the engine is overheating.
    pub overheating: bool,
    /// LMU accumulated track-limit steps.
    pub track_limits_steps: u8,
    /// LMU steps required to trigger a track-limits penalty.
    pub track_limits_per_penalty: u8,
    /// LMU steps per single track-limit point (typically 2).
    pub track_limits_per_point: u8,
    /// LMU lift-and-coast guidance progress (`0..100`).
    pub lift_and_coast_pct: u8,
}

/// Live weather, track wetness, grip, and flag state (LMU `LmuScoringInfo`).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Weather {
    /// Rain intensity `0..1`.
    pub raining: f64,
    /// Average racing-line wetness `0..1`.
    pub avg_wetness: f64,
    pub min_wetness: f64,
    pub max_wetness: f64,
    /// Cloud coverage `0..100`.
    pub cloud_coverage: u8,
    /// Track grip level enum reported by LMU.
    pub track_grip_level: u8,
    pub track_temp_c: f64,
    pub air_temp_c: f64,
    /// Wind speed in m/s.
    pub wind_speed_ms: f64,
    /// Global yellow / FCY state (`0` = none, `>0` = yellow/FCY phase).
    pub yellow_flag_state: i8,
    /// Per-sector flag states `[S1, S2, S3]` (`1` = yellow).
    pub sector_flags: [u8; 3],
}

/// Normalized racing class for multiclass color-coding (LMU / iRacing / ACC).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum VehicleClass {
    Hypercar,
    Lmp2,
    Lmp3,
    Gt3,
    Gte,
    #[default]
    Other,
}

impl VehicleClass {
    /// Normalize a sim class label (e.g. `"Hypercar"`, `"LMP2"`, `"LMP3"`, `"LMGT3"`, `"GTE"`).
    pub fn parse_label(raw: &str) -> Self {
        let up = raw.trim().to_ascii_uppercase();
        if up.contains("HYPER") || up.contains("LMH") || up.contains("LMDH") || up.contains("GTP") {
            VehicleClass::Hypercar
        } else if up.contains("LMP2") || up.contains("P2") {
            VehicleClass::Lmp2
        } else if up.contains("LMP3") || up.contains("P3") {
            VehicleClass::Lmp3
        } else if up.contains("GT3") {
            VehicleClass::Gt3
        } else if up.contains("GTE") || up.contains("GTLM") {
            VehicleClass::Gte
        } else {
            VehicleClass::Other
        }
    }

    /// Map LMU's `IP_VehicleClass` enum byte (`InternalsPlugin.hpp`) onto [`VehicleClass`].
    pub fn from_lmu_class_id(raw: u8) -> Option<Self> {
        match raw {
            0 => Some(VehicleClass::Hypercar),
            2 | 3 => Some(VehicleClass::Lmp2),
            4 => Some(VehicleClass::Lmp3),
            5 => Some(VehicleClass::Gte),
            6 => Some(VehicleClass::Gt3),
            _ => None,
        }
    }
}

/// A nearby rival car projected into the player car's local horizontal frame
/// for the 360° Proximity Radar overlay.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NearbyCar {
    pub id: i32,
    /// Lateral offset in metres (negative = left, positive = right).
    pub dx: f64,
    /// Longitudinal offset in metres (positive = ahead, negative = behind).
    pub dz: f64,
    /// Relative yaw angle in radians (0 = aligned with player).
    pub rel_yaw: f64,
    pub car_class: VehicleClass,
}

/// One car entry in the live multiclass field (Relative, Standings & Live Track Map).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StandingsCar {
    /// LMU scoring clock at this track position, in seconds.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub time_into_lap_s: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub estimated_lap_s: Option<f64>,
    pub id: i32,
    /// Overall race position (1-based).
    pub place: u32,
    /// Position within the car's own class (1-based).
    pub class_place: u32,
    pub driver_name: String,
    pub car_name: String,
    pub car_class: VehicleClass,
    /// Normalized track position `0..1`.
    pub lap_dist_pct: f64,
    pub total_laps: i32,
    /// Gap to the overall leader in seconds (`0.0` for leader).
    pub gap_to_leader_s: f64,
    pub laps_behind_leader: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub best_lap_ms: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_lap_ms: Option<f64>,
    pub in_pits: bool,
    pub is_player: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub world_pos: Option<[f64; 2]>,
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
    /// Car's true redline / max engine RPM when reported by the sim.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rpm_max: Option<f64>,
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
    /// Live session countdown, independent of the configured race duration.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub session_remaining_sec: Option<u32>,
    /// Higher-rate position for HUD cues only. Recordings use lap_dist_pct.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub display_lap_dist_pct: Option<f64>,
    /// Position around the lap, normalised 0..1 (0 = start/finish line).
    pub lap_dist_pct: f64,
    pub lap: Lap,
    /// Race position (1-based).
    pub position: u32,
    pub tyres: Tyres,
    /// Endurance / hybrid / electronics data (populated natively by LMU).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub endurance: Option<Endurance>,
    /// Horizontal world coordinates `[x, z]` in metres (used to render real track maps).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub world_pos: Option<[f64; 2]>,
    /// Nearby rival cars within ~28m in the player's local frame (360° Proximity Radar).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub radar: Option<Vec<NearbyCar>>,
    /// Live multiclass field for Relative, Standings & Live Track Map.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub field: Option<Vec<StandingsCar>>,
    /// Live weather, wetness & track flags (populated natively by LMU).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub weather: Option<Weather>,
}

/// Live lifecycle state of the connected simulator.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SimStatus {
    /// Simulator process is not running / shared memory unavailable.
    #[default]
    Offline,
    /// Simulator is running in menus / lobby with no car loaded on track.
    Menu,
    /// Session and car are loaded, driver is in Pit Garage / Car Setup / Monitor.
    Garage,
    /// Driver is in the cockpit in real-time physics on track / pit lane.
    Driving,
}

/// Lifecycle status notification pushed over the telemetry channel.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatusUpdate {
    pub source: Source,
    pub status: SimStatus,
}

/// Session metadata. Mirrors the `SessionFrame` TS contract.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub game_version: Option<i32>,
    pub source: Source,
    pub track_name: String,
    pub car_name: String,
    pub session_type: SessionType,
    /// `None` for timed sessions.
    pub total_laps: Option<u32>,
    /// Scheduled session duration in seconds for timed sessions, when reported by the sim.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub session_duration_sec: Option<u32>,
    /// Track surface temperature, °C.
    pub track_temp_c: f64,
    /// Ambient air temperature, °C.
    pub air_temp_c: f64,
    /// Car's maximum fuel tank capacity in litres, when reported by the sim.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fuel_capacity_l: Option<f64>,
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_all_supported_sources_case_insensitively() {
        assert_eq!(Source::parse("iracing"), Some(Source::Iracing));
        assert_eq!(Source::parse(" ACC "), Some(Source::Acc));
        assert_eq!(Source::parse("LMU"), Some(Source::Lmu));
        assert_eq!(Source::parse("mock"), Some(Source::Mock));
        assert_eq!(Source::parse("rf2"), None);
    }

    #[test]
    fn serializes_wire_contract_as_camel_case_json() {
        let frame = Frame {
            source: Source::Lmu,
            timestamp: 1_000.0,
            speed_ms: 50.0,
            rpm: 6_500.0,
            rpm_max: Some(9_200.0),
            gear: 4,
            throttle: 0.9,
            brake: 0.0,
            clutch: 0.0,
            steering_angle: 0.1,
            fuel_liters: 45.0,
            fuel_per_lap_l: 3.1,
            session_remaining_sec: Some(2576),
            display_lap_dist_pct: None,
            lap_dist_pct: 0.42,
            lap: Lap {
                server_last_valid: None,
                timing_unavailable: false,
                current: 2,
                last_ms: Some(92_000.0),
                best_ms: Some(91_500.0),
                current_ms: 40_000.0,
                delta_ms: Some(-250.0),
                estimated_lap_ms: None,
            },
            position: 3,
            tyres: Tyres {
                temp_c: [85.0, 86.0, 88.0, 87.0],
                pressure_kpa: [185.0; 4],
                wear_pct: Some([95.0, 94.0, 93.0, 92.0]),
                ..Default::default()
            },
            endurance: Some(Endurance {
                virtual_energy_pct: 72.5,
                soc_pct: 58.0,
                regen_kw: 120.0,
                motor_state: HybridMotorState::Regen,
                brake_bias_pct: 56.0,
                tc: 4,
                tc_max: 10,
                ..Default::default()
            }),
            world_pos: Some([120.5, -340.25]),
            radar: None,
            field: None,
            weather: None,
        };

        let val = serde_json::to_value(&frame).expect("serialize Frame");
        assert_eq!(val["source"], "lmu");
        assert_eq!(val["speedMs"], 50.0);
        assert_eq!(val["fuelPerLapL"], 3.1);
        assert_eq!(val["sessionRemainingSec"], 2576);
        assert_eq!(val["lapDistPct"], 0.42);
        assert_eq!(val["tyres"]["wearPct"][0], 95.0);
        assert_eq!(val["endurance"]["virtualEnergyPct"], 72.5);
        assert_eq!(val["endurance"]["motorState"], "regen");
        assert_eq!(val["endurance"]["brakeBiasPct"], 56.0);
        assert_eq!(val["worldPos"][0], 120.5);
        assert_eq!(val["worldPos"][1], -340.25);
    }
}
