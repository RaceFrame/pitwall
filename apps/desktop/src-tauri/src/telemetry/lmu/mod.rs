//! Le Mans Ultimate native shared-memory telemetry source.
//!
//! Reads LMU's built-in `LMU_Data` memory-mapped interface (available natively
//! since LMU v1.2, without any third-party DLL plugin) and translates snapshots
//! into the canonical PITWALL [`Frame`] / [`Session`] wire contract.
//!
//! The binary layout ([`layout`]) and pure mapping logic live unconditionally
//! on all platforms so they compile and run unit tests on macOS/Linux; only the
//! Win32 file-mapping transport in [`reader`] and [`LmuSource`] is gated to
//! Windows.

#![cfg_attr(not(windows), allow(dead_code))]

pub mod layout;
pub mod reader;

use std::collections::HashMap;

use crate::telemetry::model::{
    Endurance, Frame, HybridMotorState, Lap, NearbyCar, Session, SessionType, Source, StandingsCar,
    Tyres, VehicleClass, Weather,
};
use layout::{cstr_to_string, LmuVect3, LmuVehicleTelemetry};
use reader::LmuSnapshot;

/// Maximum horizontal distance (metres) for a rival to appear on the 360° Radar.
const RADAR_RANGE_M: f64 = 28.0;

const KELVIN_OFFSET: f64 = 273.15;
/// Fallback full steering wheel range (lock-to-lock, degrees) when LMU reports 0.
const DEFAULT_STEER_RANGE_DEG: f64 = 540.0;
/// LMU/rF2 encodes timed sessions with `mMaxLaps == i32::MAX` (or very large sentinel).
const MAX_FINITE_LAPS: i32 = 100_000;
/// Maximum plausible finite session duration (48 hours; covers 24h Le Mans cleanly).
const MAX_FINITE_DURATION_S: f64 = 172_800.0;
/// Minimum duration (3 min) for falling back to `m_session_time_remaining` when
/// `m_end_et` is unset, so short pre-race grid countdowns are never mistaken for race length.
const MIN_REMAINING_FALLBACK_S: f64 = 180.0;

fn opt_duration_sec(secs: f64, min_secs: f64) -> Option<u32> {
    if secs.is_finite() && secs >= min_secs && secs <= MAX_FINITE_DURATION_S {
        Some(secs.round() as u32)
    } else {
        None
    }
}

/// Tracks per-lap fuel burn from lap-to-lap `mFuel` drops, ignoring refuels.
#[derive(Debug, Default)]
pub struct FuelTracker {
    last_lap: u32,
    fuel_at_lap_start: Option<f64>,
    fuel_per_lap_l: f64,
}

impl FuelTracker {
    pub fn update(&mut self, lap_current: u32, fuel_liters: f64) -> f64 {
        match self.fuel_at_lap_start {
            None => self.fuel_at_lap_start = Some(fuel_liters),
            Some(start) if lap_current > self.last_lap => {
                let used = start - fuel_liters;
                if used > 0.0 {
                    self.fuel_per_lap_l = used;
                }
                self.fuel_at_lap_start = Some(fuel_liters);
            }
            Some(_) if lap_current < self.last_lap => {
                // Session reset / restarted from lap 1.
                self.fuel_at_lap_start = Some(fuel_liters);
                self.fuel_per_lap_l = 0.0;
            }
            _ => {}
        }
        self.last_lap = lap_current;
        self.fuel_per_lap_l
    }
}

/// Map LMU's `mSession` integer onto PITWALL's [`SessionType`].
///
/// `0` = TestDay, `1..=4` = Practice, `5..=8` = Qualifying, `9` = Warmup,
/// `10..=13` = Race.
pub fn map_session_type(raw: i32) -> SessionType {
    match raw {
        0..=4 | 9 => SessionType::Practice,
        5..=8 => SessionType::Qualifying,
        10..=13 => SessionType::Race,
        _ => SessionType::Unknown,
    }
}

/// Convert Kelvin to °C, returning `0.0` for uninitialized zero values.
fn kelvin_to_celsius(kelvin: f64) -> f64 {
    if kelvin > 100.0 {
        kelvin - KELVIN_OFFSET
    } else {
        0.0
    }
}

/// Convert an LMU lap time in seconds (`<= 0.0` means unset) to milliseconds.
fn opt_lap_ms(secs: f64) -> Option<f64> {
    if secs > 0.0 && secs.is_finite() {
        Some(secs * 1_000.0)
    } else {
        None
    }
}

/// Extract PITWALL [`Session`] metadata from an [`LmuSnapshot`].
pub fn extract_session(snap: &LmuSnapshot) -> Session {
    let scoring = &snap.scoring_info;
    let telem = &snap.player_telemetry;

    let track_name = {
        let s = cstr_to_string(&scoring.m_track_name);
        if !s.is_empty() {
            s
        } else {
            let fallback = cstr_to_string(&telem.m_track_name);
            if !fallback.is_empty() {
                fallback
            } else {
                "Unknown Track".to_string()
            }
        }
    };

    let car_name = {
        let model = cstr_to_string(&telem.m_vehicle_model);
        if !model.is_empty() {
            model
        } else {
            let name = cstr_to_string(&telem.m_vehicle_name);
            if !name.is_empty() {
                name
            } else {
                "Unknown Car".to_string()
            }
        }
    };

    let max_laps = scoring.m_max_laps;
    let total_laps = if max_laps > 0 && max_laps < MAX_FINITE_LAPS {
        Some(max_laps as u32)
    } else {
        None
    };

    let session_duration_sec = opt_duration_sec(scoring.m_end_et, 60.0).or_else(|| {
        if scoring.m_game_phase < 5 {
            opt_duration_sec(
                scoring.m_session_time_remaining as f64,
                MIN_REMAINING_FALLBACK_S,
            )
        } else {
            None
        }
    });

    let fuel_cap = telem.m_fuel_capacity;
    let fuel_capacity_l = if fuel_cap.is_finite() && fuel_cap > 5.0 {
        Some(fuel_cap)
    } else {
        None
    };

    Session {
        source: Source::Lmu,
        track_name,
        car_name,
        session_type: map_session_type(scoring.m_session),
        total_laps,
        session_duration_sec,
        track_temp_c: scoring.m_track_temp,
        air_temp_c: scoring.m_ambient_temp,
        fuel_capacity_l,
    }
}

/// Extract a canonical PITWALL [`Frame`] from an [`LmuSnapshot`].
pub fn extract_frame(
    snap: &LmuSnapshot,
    fuel_tracker: &mut FuelTracker,
    timestamp_ms: f64,
) -> Frame {
    let scoring = &snap.scoring_info;
    let telem = &snap.player_telemetry;

    // Copy packed fields by value to avoid unaligned references.
    let pos = telem.m_pos;
    let (px, pz) = (pos.x, pos.z);
    let world_pos = if px.is_finite() && pz.is_finite() && (px != 0.0 || pz != 0.0) {
        Some([px, pz])
    } else {
        None
    };

    let vel = telem.m_local_vel;
    let speed_ms = (vel.x * vel.x + vel.y * vel.y + vel.z * vel.z).sqrt();

    let raw_rpm = telem.m_engine_rpm;
    let rpm = raw_rpm.max(0.0);
    let raw_rpm_max = telem.m_engine_max_rpm;
    let rpm_max = if raw_rpm_max.is_finite() && raw_rpm_max > 1_000.0 {
        Some(raw_rpm_max)
    } else {
        None
    };
    let gear = telem.m_gear;

    let raw_throttle = telem.m_unfiltered_throttle;
    let raw_brake = telem.m_unfiltered_brake;
    let raw_clutch = telem.m_unfiltered_clutch;
    let throttle = raw_throttle.clamp(0.0, 1.0);
    let brake = raw_brake.clamp(0.0, 1.0);
    let clutch = raw_clutch.clamp(0.0, 1.0);

    // LMU reports `mUnfilteredSteering` in -1..1 (left..right), matching our
    // positive = right contract. Scale by half of the car's lock-to-lock range
    // (degrees → radians) so widgets see real wheel radians like iRacing/ACC.
    let phys_range = telem.m_physical_steering_wheel_range as f64;
    let vis_range = telem.m_visual_steering_wheel_range as f64;
    let range_deg = if phys_range > 10.0 {
        phys_range
    } else if vis_range > 10.0 {
        vis_range
    } else {
        DEFAULT_STEER_RANGE_DEG
    };
    let raw_steer = telem.m_unfiltered_steering;
    let steering_angle = raw_steer * (range_deg * 0.5).to_radians();

    let raw_fuel = telem.m_fuel;
    let fuel_liters = raw_fuel.max(0.0);

    let lap_current = snap
        .player_scoring
        .as_ref()
        .map(|s| {
            let completed = s.m_total_laps;
            (completed.max(0) as u32) + 1
        })
        .unwrap_or_else(|| {
            let lap_num = telem.m_lap_number;
            (lap_num.max(0) as u32) + 1
        });
    let fuel_per_lap_l = fuel_tracker.update(lap_current, fuel_liters);

    let track_len = scoring.m_lap_dist;
    let lap_dist_pct = match snap.player_scoring.as_ref() {
        Some(s) if track_len > 0.0 => {
            let d = s.m_lap_dist;
            (d / track_len).clamp(0.0, 1.0)
        }
        _ => 0.0,
    };

    let last_ms = snap
        .player_scoring
        .as_ref()
        .and_then(|s| opt_lap_ms(s.m_last_lap_time));
    let best_ms = snap
        .player_scoring
        .as_ref()
        .and_then(|s| opt_lap_ms(s.m_best_lap_time));
    let elapsed = telem.m_elapsed_time;
    let lap_start = telem.m_lap_start_et;
    let current_ms = if lap_start >= 0.0 && elapsed >= lap_start {
        (elapsed - lap_start) * 1_000.0
    } else {
        0.0
    };
    // `mDeltaBest` is in seconds, negative = faster than best.
    let delta_best = telem.m_delta_best;
    let delta_ms = best_ms.and_then(|_| {
        if delta_best.is_finite() {
            Some(delta_best * 1_000.0)
        } else {
            None
        }
    });

    let position = snap
        .player_scoring
        .as_ref()
        .map(|s| {
            let place = s.m_place;
            place.max(1) as u32
        })
        .unwrap_or(1);

    let wheels = telem.m_wheels;
    let mut temp_c = [0.0; 4];
    let mut carcass_temp_c = [0.0; 4];
    let mut brake_temp_c = [0.0; 4];
    let mut optimal_temp_c = [0.0; 4];
    let mut pressure_kpa = [0.0; 4];
    let mut wear_pct = [0.0; 4];
    for (i, w) in wheels.iter().enumerate() {
        let temps = w.m_temperature;
        let surf_center = temps[1];
        let carcass = w.m_tire_carcass_temperature;
        let raw_k = if surf_center > 100.0 {
            surf_center
        } else {
            carcass
        };
        temp_c[i] = kelvin_to_celsius(raw_k);
        carcass_temp_c[i] = kelvin_to_celsius(carcass);
        brake_temp_c[i] = kelvin_to_celsius(w.m_brake_temp);
        optimal_temp_c[i] = (w.m_optimal_temp as f64).max(0.0);
        pressure_kpa[i] = { w.m_pressure }.max(0.0);
        // LMU `mWear` is remaining tyre life fraction 0.0..=1.0 (1.0 = fresh).
        let raw_wear = w.m_wear;
        wear_pct[i] = (raw_wear.clamp(0.0, 1.0)) * 100.0;
    }
    let front_compound_raw = cstr_to_string(&telem.m_front_tire_compound_name);
    let rear_compound_raw = cstr_to_string(&telem.m_rear_tire_compound_name);
    let front_compound = (!front_compound_raw.is_empty()).then_some(front_compound_raw);
    let rear_compound = (!rear_compound_raw.is_empty()).then_some(rear_compound_raw);

    let raw_ve = telem.m_virtual_energy as f64;
    let virtual_energy_pct = if raw_ve <= 1.0 {
        (raw_ve * 100.0).clamp(0.0, 100.0)
    } else {
        raw_ve.clamp(0.0, 100.0)
    };
    let raw_soc = telem.m_state_of_charge as f64;
    let raw_batt = telem.m_battery_charge_fraction;
    let soc_pct = if raw_soc > 0.0 {
        if raw_soc <= 1.0 {
            (raw_soc * 100.0).clamp(0.0, 100.0)
        } else {
            raw_soc.clamp(0.0, 100.0)
        }
    } else {
        (raw_batt * 100.0).clamp(0.0, 100.0)
    };
    let regen_kw = telem.m_regen as f64;
    let motor_state = match telem.m_electric_boost_motor_state {
        1 => HybridMotorState::Inactive,
        2 => HybridMotorState::Propulsion,
        3 => HybridMotorState::Regen,
        _ => HybridMotorState::Unavailable,
    };
    // LMU reports `mRearBrakeBias` (fraction on rear); drivers read front bias %.
    let rear_bb = telem.m_rear_brake_bias;
    let brake_bias_pct = if rear_bb > 0.0 && rear_bb < 1.0 {
        ((1.0 - rear_bb) * 100.0).clamp(0.0, 100.0)
    } else {
        50.0
    };

    let endurance = Endurance {
        virtual_energy_pct,
        soc_pct,
        regen_kw,
        motor_state,
        brake_bias_pct,
        tc: telem.m_tc,
        tc_max: telem.m_tc_max,
        tc_slip: telem.m_tc_slip,
        tc_slip_max: telem.m_tc_slip_max,
        tc_cut: telem.m_tc_cut,
        tc_cut_max: telem.m_tc_cut_max,
        abs: telem.m_abs,
        abs_max: telem.m_abs_max,
        motor_map: telem.m_motor_map,
        motor_map_max: telem.m_motor_map_max,
        tc_active: telem.m_tc_active != 0,
        abs_active: telem.m_abs_active != 0,
        speed_limiter_active: telem.m_speed_limiter_active != 0 || telem.m_speed_limiter != 0,
        lap_invalidated: telem.m_lap_invalidated != 0,
        dent_severity: telem.m_dent_severity,
        detached: telem.m_detached != 0,
        overheating: telem.m_overheating != 0,
        track_limits_steps: telem.m_track_limits_steps,
        track_limits_per_penalty: scoring.m_track_limits_steps_per_penalty,
        track_limits_per_point: scoring.m_track_limits_steps_per_point,
        lift_and_coast_pct: telem.m_lift_and_coast_progress.min(100),
    };

    let wind = scoring.m_wind;
    let weather = Weather {
        raining: scoring.m_raining.clamp(0.0, 1.0),
        avg_wetness: scoring.m_avg_path_wetness.clamp(0.0, 1.0),
        min_wetness: scoring.m_min_path_wetness.clamp(0.0, 1.0),
        max_wetness: scoring.m_max_path_wetness.clamp(0.0, 1.0),
        cloud_coverage: scoring.m_cloud_coverage.min(100),
        track_grip_level: scoring.m_track_grip_level,
        track_temp_c: scoring.m_track_temp,
        air_temp_c: scoring.m_ambient_temp,
        wind_speed_ms: wind.x.hypot(wind.z),
        yellow_flag_state: scoring.m_yellow_flag_state,
        sector_flags: scoring.m_sector_flag,
    };

    let (radar, field) = extract_multicar(snap, telem, track_len);

    Frame {
        source: Source::Lmu,
        timestamp: timestamp_ms,
        speed_ms,
        rpm,
        rpm_max,
        gear,
        throttle,
        brake,
        clutch,
        steering_angle,
        fuel_liters,
        fuel_per_lap_l,
        lap_dist_pct,
        lap: Lap {
            current: lap_current,
            last_ms,
            best_ms,
            current_ms,
            delta_ms,
        },
        position,
        tyres: Tyres {
            temp_c,
            pressure_kpa,
            wear_pct: Some(wear_pct),
            carcass_temp_c: Some(carcass_temp_c),
            brake_temp_c: Some(brake_temp_c),
            optimal_temp_c: Some(optimal_temp_c),
            front_compound,
            rear_compound,
        },
        endurance: Some(endurance),
        world_pos,
        radar,
        field,
        weather: Some(weather),
    }
}

#[inline]
fn dot3(a: LmuVect3, b: LmuVect3) -> f64 {
    a.x * b.x + a.y * b.y + a.z * b.z
}

/// Extract nearby radar cars (in the player's oriented local frame) and the
/// sorted multiclass field from `LmuSnapshot::vehicles`.
fn extract_multicar(
    snap: &LmuSnapshot,
    telem: &LmuVehicleTelemetry,
    track_len: f64,
) -> (Option<Vec<NearbyCar>>, Option<Vec<StandingsCar>>) {
    if snap.vehicles.is_empty() {
        return (None, None);
    }

    let player_id = telem.m_id;
    let p_pos = telem.m_pos;
    let ori = telem.m_ori;
    // rF2/LMU local basis: ori[0] = Left (+X), ori[1] = Up (+Y), ori[2] = Back (+Z).
    // Check that ori is non-degenerate before projecting into the car's frame.
    let ori_valid = dot3(ori[0], ori[0]) > 0.25 && dot3(ori[2], ori[2]) > 0.25;

    let mut radar: Vec<NearbyCar> = Vec::new();
    let mut field: Vec<StandingsCar> = Vec::with_capacity(snap.vehicles.len());

    for v in &snap.vehicles {
        let vid = v.m_id;
        let is_player = v.m_is_player != 0 || vid == player_id;
        let class_str = cstr_to_string(&v.m_vehicle_class);
        let car_class = VehicleClass::parse_label(&class_str);
        let driver_name = cstr_to_string(&v.m_driver_name);
        let car_name = cstr_to_string(&v.m_vehicle_name);

        let vpos = v.m_pos;
        let v_world = if vpos.x.is_finite() && vpos.z.is_finite() && (vpos.x != 0.0 || vpos.z != 0.0)
        {
            Some([vpos.x, vpos.z])
        } else {
            None
        };

        // Radar projection for nearby non-player cars on track
        if !is_player && v.m_in_garage_stall == 0 && vpos.x.is_finite() && vpos.z.is_finite() {
            let rel = LmuVect3 {
                x: vpos.x - p_pos.x,
                y: vpos.y - p_pos.y,
                z: vpos.z - p_pos.z,
            };
            let dist_sq = rel.x * rel.x + rel.z * rel.z;
            if dist_sq <= RADAR_RANGE_M * RADAR_RANGE_M && dist_sq > 0.01 {
                let (dx, dz, rel_yaw) = if ori_valid {
                    // Convert rF2 (+X left, +Z back) -> Radar (+dx right, +dz ahead)
                    let right_m = -dot3(rel, ori[0]);
                    let ahead_m = -dot3(rel, ori[2]);
                    // Rival forward direction (-ori_v[2]) projected into player's local frame
                    let v_ori = v.m_ori;
                    let v_fwd = LmuVect3 {
                        x: -v_ori[2].x,
                        y: -v_ori[2].y,
                        z: -v_ori[2].z,
                    };
                    let fwd_right = -dot3(v_fwd, ori[0]);
                    let fwd_ahead = -dot3(v_fwd, ori[2]);
                    let yaw = if fwd_right.hypot(fwd_ahead) > 0.1 {
                        fwd_right.atan2(fwd_ahead)
                    } else {
                        0.0
                    };
                    (right_m, ahead_m, yaw)
                } else {
                    (rel.x, rel.z, 0.0)
                };

                radar.push(NearbyCar {
                    id: vid,
                    dx,
                    dz,
                    rel_yaw,
                    car_class,
                });
            }
        }

        let lap_dist_pct = if track_len > 0.0 {
            let d = v.m_lap_dist;
            (d / track_len).clamp(0.0, 1.0)
        } else {
            0.0
        };

        let gap_leader = v.m_time_behind_leader;
        field.push(StandingsCar {
            id: vid,
            place: (v.m_place as u32).max(1),
            class_place: 0,
            driver_name: if driver_name.is_empty() {
                format!("Car #{vid}")
            } else {
                driver_name
            },
            car_name,
            car_class,
            lap_dist_pct,
            total_laps: v.m_total_laps as i32,
            gap_to_leader_s: if gap_leader.is_finite() && gap_leader > 0.0 {
                gap_leader
            } else {
                0.0
            },
            laps_behind_leader: v.m_laps_behind_leader.max(0),
            best_lap_ms: opt_lap_ms(v.m_best_lap_time),
            last_lap_ms: opt_lap_ms(v.m_last_lap_time),
            in_pits: v.m_in_pits != 0 || v.m_in_garage_stall != 0,
            is_player,
            world_pos: v_world,
        });
    }

    field.sort_by_key(|c| c.place);
    let mut class_counters: HashMap<VehicleClass, u32> = HashMap::new();
    for c in &mut field {
        let entry = class_counters.entry(c.car_class).or_insert(0);
        *entry += 1;
        c.class_place = *entry;
    }

    radar.sort_by(|a, b| {
        let da = a.dx * a.dx + a.dz * a.dz;
        let db = b.dx * b.dx + b.dz * b.dz;
        da.total_cmp(&db)
    });

    (Some(radar), Some(field))
}

#[cfg(windows)]
mod imp {
    use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

    use async_trait::async_trait;

    use super::{extract_frame, extract_session, FuelTracker};
    use crate::telemetry::lmu::reader::{LmuSharedMemory, LmuSnapshot};
    use crate::telemetry::model::{Frame, Session, SessionType};
    use crate::telemetry::{Error, Result, SourceEvent, TelemetrySource};

    /// Retry cadence while waiting for LMU to launch.
    const RETRY_DELAY: Duration = Duration::from_millis(250);
    /// Poll cadence while LMU is open in menus / lobby (no car loaded).
    const MENU_POLL_DELAY: Duration = Duration::from_millis(150);
    /// Poll cadence while parked in Pit Garage / Car Setup screen (~12 Hz).
    const GARAGE_POLL_DELAY: Duration = Duration::from_millis(80);
    /// How often to verify `LMU_Data` is still owned by a running LMU process when
    /// no simulation clock is advancing (close + reopen probe).
    const LIVENESS_PROBE_INTERVAL: Duration = Duration::from_secs(1);
    /// Consider simulation clocks frozen after this duration before probing liveness.
    const CLOCK_STALL_THRESHOLD: Duration = Duration::from_millis(1_500);
    /// How often (in frames, ~0.5 s at 60 Hz) to re-check car/track/session changes on track.
    const SESSION_POLL_STRIDE: u32 = 30;

    fn session_key(s: &Session) -> (String, String, SessionType) {
        (s.track_name.clone(), s.car_name.clone(), s.session_type)
    }

    fn session_length_key(s: &Session) -> (Option<u32>, Option<u32>) {
        (
            s.total_laps,
            s.session_duration_sec.map(|sec| ((sec + 30) / 60).max(1)),
        )
    }

    fn epoch_ms() -> f64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs_f64() * 1_000.0)
            .unwrap_or_default()
    }

    /// Live Le Mans Ultimate telemetry source backed by the `LMU_Data` shared mapping.
    pub struct LmuSource {
        shm: Option<LmuSharedMemory>,
        initial: Option<LmuSnapshot>,
        fuel_tracker: FuelTracker,
        last_session_key: Option<(String, String, SessionType)>,
        last_session_length: Option<(Option<u32>, Option<u32>)>,
        pending_session: Option<Session>,
        frame_count: u32,
        was_in_menu: bool,
        last_clocks: Option<(u64, u64)>,
        last_clock_move: Instant,
        last_probe: Instant,
    }

    impl LmuSource {
        /// Wait until LMU's `LMU_Data` mapping exists (even if LMU is still in
        /// its Main Menu with no car loaded yet). Cancellable via Tokio abort.
        pub async fn connect() -> Result<Self> {
            let shm = loop {
                match LmuSharedMemory::open() {
                    Ok(shm) => break shm,
                    Err(_) => tokio::time::sleep(RETRY_DELAY).await,
                }
            };

            let initial = shm.read_snapshot();
            let now = Instant::now();

            Ok(Self {
                shm: Some(shm),
                initial,
                fuel_tracker: FuelTracker::default(),
                last_session_key: None,
                last_session_length: None,
                pending_session: None,
                frame_count: 0,
                was_in_menu: false,
                last_clocks: None,
                last_clock_move: now,
                last_probe: now,
            })
        }

        /// Drop our handle to `LMU_Data` and immediately reopen it.
        /// Because Windows destroys a named file mapping the instant the last
        /// handle closes, this returns `false` the moment LMU exits or crashes.
        fn probe_alive(&mut self) -> bool {
            self.last_probe = Instant::now();
            self.shm = None;
            match LmuSharedMemory::open() {
                Ok(shm) => {
                    self.shm = Some(shm);
                    true
                }
                Err(_) => false,
            }
        }

        fn detect_session_change(&mut self, snap: &LmuSnapshot, in_realtime: bool) {
            let session = extract_session(snap);
            let key = session_key(&session);
            let length_key = session_length_key(&session);
            if self.last_session_key.as_ref() != Some(&key) {
                log::info!(
                    "lmu: session {:?} ({} · {}) phase={} end_et={:.1} rem={:.1} max_laps={} -> dur={:?}s laps={:?}",
                    session.session_type,
                    session.car_name,
                    session.track_name,
                    snap.scoring_info.m_game_phase,
                    { snap.scoring_info.m_end_et },
                    { snap.scoring_info.m_session_time_remaining },
                    { snap.scoring_info.m_max_laps },
                    session.session_duration_sec,
                    session.total_laps,
                );
                self.last_session_key = Some(key);
                self.last_session_length = Some(length_key);
                self.fuel_tracker = FuelTracker::default();
                self.pending_session = Some(session);
            } else if !in_realtime && self.last_session_length != Some(length_key) {
                log::info!(
                    "lmu: garage session length update phase={} end_et={:.1} rem={:.1} max_laps={} -> dur={:?}s laps={:?}",
                    snap.scoring_info.m_game_phase,
                    { snap.scoring_info.m_end_et },
                    { snap.scoring_info.m_session_time_remaining },
                    { snap.scoring_info.m_max_laps },
                    session.session_duration_sec,
                    session.total_laps,
                );
                // While parked in the Pit Garage, propagate race length updates (e.g.
                // switching from a 40m to a 30m race on the same car/track, or late
                // m_end_et population) without ever splitting on-track recordings.
                self.last_session_length = Some(length_key);
                self.pending_session = Some(session);
            }
        }

        fn read_current_snapshot(&self) -> Option<LmuSnapshot> {
            self.shm.as_ref().and_then(|s| s.read_snapshot())
        }
    }

    #[async_trait]
    impl TelemetrySource for LmuSource {
        async fn session(&mut self) -> Option<Session> {
            let snap = self
                .initial
                .as_ref()
                .cloned()
                .or_else(|| self.read_current_snapshot())?;
            let session = extract_session(&snap);
            log::info!(
                "lmu: initial session {:?} ({} · {}) phase={} end_et={:.1} rem={:.1} max_laps={} -> dur={:?}s laps={:?}",
                session.session_type,
                session.car_name,
                session.track_name,
                snap.scoring_info.m_game_phase,
                { snap.scoring_info.m_end_et },
                { snap.scoring_info.m_session_time_remaining },
                { snap.scoring_info.m_max_laps },
                session.session_duration_sec,
                session.total_laps,
            );
            self.last_session_key = Some(session_key(&session));
            self.last_session_length = Some(session_length_key(&session));
            self.pending_session = None;
            Some(session)
        }

        async fn poll_session_change(&mut self) -> Option<Session> {
            self.pending_session.take()
        }

        async fn next_frame(&mut self) -> Result<Frame> {
            loop {
                match self.next_event().await? {
                    SourceEvent::Frame { frame, .. } => return Ok(frame),
                    SourceEvent::Menu => continue,
                }
            }
        }

        async fn next_event(&mut self) -> Result<SourceEvent> {
            let snap = if let Some(first) = self.initial.take() {
                Some(first)
            } else {
                self.read_current_snapshot()
            };

            let Some(snap) = snap else {
                // Player is in LMU main menu / lobby / loading (no vehicle active).
                self.was_in_menu = true;
                self.last_session_key = None;
                self.last_session_length = None;
                self.last_clocks = None;
                if self.last_probe.elapsed() >= LIVENESS_PROBE_INTERVAL && !self.probe_alive() {
                    return Err(Error::Ended);
                }
                tokio::time::sleep(MENU_POLL_DELAY).await;
                return Ok(SourceEvent::Menu);
            };

            // Verify LMU hasn't exited/frozen while leaving stale snapshot bytes behind.
            let clocks = (
                snap.scoring_info.m_current_et.to_bits(),
                snap.player_telemetry.m_elapsed_time.to_bits(),
            );
            if self.last_clocks != Some(clocks) {
                self.last_clocks = Some(clocks);
                self.last_clock_move = Instant::now();
            } else if self.last_clock_move.elapsed() >= CLOCK_STALL_THRESHOLD
                && self.last_probe.elapsed() >= LIVENESS_PROBE_INTERVAL
            {
                if !self.probe_alive() {
                    return Err(Error::Ended);
                }
                // Re-read after confirming LMU is still alive; if it dropped to menu, report Menu.
                if self.read_current_snapshot().is_none() {
                    self.was_in_menu = true;
                    self.last_session_key = None;
                    self.last_session_length = None;
                    return Ok(SourceEvent::Menu);
                }
            }

            let in_realtime = snap.scoring_info.m_in_realtime != 0;
            self.frame_count = self.frame_count.wrapping_add(1);
            if self.was_in_menu || !in_realtime || self.frame_count % SESSION_POLL_STRIDE == 0 {
                self.was_in_menu = false;
                self.detect_session_change(&snap, in_realtime);
            }

            if !in_realtime {
                // In Pit Garage / Car Setup: gentle poll cadence while keeping live fuel slider fresh.
                tokio::time::sleep(GARAGE_POLL_DELAY).await;
            }

            let frame = extract_frame(&snap, &mut self.fuel_tracker, epoch_ms());
            Ok(SourceEvent::Frame { frame, in_realtime })
        }
    }
}

#[cfg(windows)]
pub use imp::LmuSource;

#[cfg(test)]
mod tests {
    use super::*;
    use layout::{LmuScoringInfo, LmuVehicleScoring, LmuVehicleTelemetry};

    fn zeroed<T>() -> T {
        // SAFETY: All LMU layout structs are plain-old-data C structs where
        // all-zero bytes are a valid bit representation.
        unsafe { std::mem::zeroed() }
    }

    fn write_cstr(dst: &mut [u8], s: &str) {
        let bytes = s.as_bytes();
        let len = bytes.len().min(dst.len().saturating_sub(1));
        dst[..len].copy_from_slice(&bytes[..len]);
        dst[len] = 0;
    }

    #[test]
    fn maps_session_and_frame_units_correctly() {
        let mut scoring: LmuScoringInfo = zeroed();
        write_cstr(&mut scoring.m_track_name, "Circuit de la Sarthe");
        scoring.m_session = 10; // Race1
        scoring.m_max_laps = i32::MAX; // timed race
        scoring.m_lap_dist = 13_626.0;
        scoring.m_track_temp = 34.5;
        scoring.m_ambient_temp = 24.0;
        scoring.m_raining = 0.25;
        scoring.m_avg_path_wetness = 0.18;
        scoring.m_cloud_coverage = 60;
        scoring.m_track_limits_steps_per_penalty = 6;
        scoring.m_track_limits_steps_per_point = 2;
        scoring.m_sector_flag = [0, 1, 0];

        let mut veh_scoring: LmuVehicleScoring = zeroed();
        veh_scoring.m_is_player = 1;
        veh_scoring.m_total_laps = 2; // 2 completed → on lap 3
        veh_scoring.m_lap_dist = 6_813.0; // half lap
        veh_scoring.m_last_lap_time = 207.45;
        veh_scoring.m_best_lap_time = 205.10;
        veh_scoring.m_place = 4;

        let mut telem: LmuVehicleTelemetry = zeroed();
        write_cstr(&mut telem.m_vehicle_model, "Ferrari 499P");
        telem.m_elapsed_time = 650.0;
        telem.m_lap_start_et = 550.0;
        telem.m_pos.x = 412.5;
        telem.m_pos.z = -280.0;
        telem.m_local_vel.z = 80.0; // 80 m/s = 288 km/h
        telem.m_local_vel.x = 60.0; // 3-4-5 triangle → 100 m/s
        telem.m_engine_rpm = 7_850.0;
        telem.m_engine_max_rpm = 9_400.0;
        telem.m_gear = 5;
        telem.m_unfiltered_throttle = 0.92;
        telem.m_unfiltered_brake = 0.0;
        telem.m_unfiltered_clutch = 0.0;
        telem.m_unfiltered_steering = 0.5; // half-lock right
        telem.m_physical_steering_wheel_range = 360.0; // ±180° → half-lock = 90° = π/2
        telem.m_fuel = 68.5;
        telem.m_delta_best = -0.35; // 0.35s faster than best
        telem.m_virtual_energy = 0.74;
        telem.m_state_of_charge = 62.5;
        telem.m_regen = 145.0;
        telem.m_electric_boost_motor_state = 3; // regen
        telem.m_rear_brake_bias = 0.44; // 56% front
        telem.m_tc = 4;
        telem.m_tc_max = 10;
        telem.m_tc_slip = 3;
        telem.m_tc_slip_max = 10;
        telem.m_tc_cut = 2;
        telem.m_tc_cut_max = 10;
        telem.m_abs = 5;
        telem.m_abs_max = 12;
        telem.m_motor_map = 2;
        telem.m_motor_map_max = 5;
        telem.m_tc_active = 1;
        telem.m_dent_severity = [1, 0, 0, 0, 2, 0, 0, 0];
        telem.m_track_limits_steps = 3;
        telem.m_lift_and_coast_progress = 68;
        write_cstr(&mut telem.m_front_tire_compound_name, "Medium");
        write_cstr(&mut telem.m_rear_tire_compound_name, "Medium");
        for i in 0..4 {
            telem.m_wheels[i].m_temperature = [353.15, 363.15 + i as f64, 358.15];
            telem.m_wheels[i].m_tire_carcass_temperature = 358.15 + i as f64;
            telem.m_wheels[i].m_brake_temp = 773.15 + (i as f64) * 10.0; // 500°C+
            telem.m_wheels[i].m_optimal_temp = 90.0;
            telem.m_wheels[i].m_pressure = 185.0 + i as f64;
            telem.m_wheels[i].m_wear = 0.94 - (i as f64) * 0.02;
        }

        let snap = LmuSnapshot {
            scoring_info: scoring,
            player_scoring: Some(veh_scoring),
            player_telemetry: telem,
            vehicles: vec![veh_scoring],
        };

        let session = extract_session(&snap);
        assert_eq!(session.source, Source::Lmu);
        assert_eq!(session.track_name, "Circuit de la Sarthe");
        assert_eq!(session.car_name, "Ferrari 499P");
        assert_eq!(session.session_type, SessionType::Race);
        assert_eq!(session.total_laps, None);
        assert!((session.track_temp_c - 34.5).abs() < 1e-6);
        assert!((session.air_temp_c - 24.0).abs() < 1e-6);

        let mut fuel_tracker = FuelTracker::default();
        let frame = extract_frame(&snap, &mut fuel_tracker, 123_456.0);
        assert_eq!(frame.source, Source::Lmu);
        assert!((frame.speed_ms - 100.0).abs() < 1e-6);
        assert_eq!(frame.rpm_max, Some(9_400.0));
        assert_eq!(frame.gear, 5);
        assert!((frame.steering_angle - std::f64::consts::FRAC_PI_2).abs() < 1e-6);
        assert!((frame.lap_dist_pct - 0.5).abs() < 1e-6);
        assert_eq!(frame.lap.current, 3);
        assert_eq!(frame.lap.last_ms, Some(207_450.0));
        assert_eq!(frame.lap.best_ms, Some(205_100.0));
        assert!((frame.lap.current_ms - 100_000.0).abs() < 1e-6);
        assert!((frame.lap.delta_ms.unwrap() - (-350.0)).abs() < 1e-6);
        assert_eq!(frame.position, 4);
        assert!((frame.tyres.temp_c[0] - 90.0).abs() < 1e-6);
        assert!((frame.tyres.temp_c[3] - 93.0).abs() < 1e-6);
        assert!((frame.tyres.pressure_kpa[0] - 185.0).abs() < 1e-6);
        let wear = frame.tyres.wear_pct.expect("LMU reports tyre wear");
        assert!((wear[0] - 94.0).abs() < 1e-6);
        assert!((wear[3] - 88.0).abs() < 1e-6);

        let end = frame.endurance.expect("LMU reports endurance block");
        assert!((end.virtual_energy_pct - 74.0).abs() < 1e-3);
        assert!((end.soc_pct - 62.5).abs() < 1e-3);
        assert!((end.regen_kw - 145.0).abs() < 1e-3);
        assert_eq!(end.motor_state, HybridMotorState::Regen);
        assert!((end.brake_bias_pct - 56.0).abs() < 1e-6);
        assert_eq!(end.tc, 4);
        assert_eq!(end.abs, 5);
        assert!(end.tc_active);
        assert!(!end.abs_active);
        assert_eq!(end.dent_severity[0], 1);
        assert_eq!(end.dent_severity[4], 2);
        assert_eq!(end.track_limits_steps, 3);
        assert_eq!(end.track_limits_per_penalty, 6);
        assert_eq!(end.lift_and_coast_pct, 68);
        assert_eq!(frame.tyres.front_compound.as_deref(), Some("Medium"));
        assert!((frame.tyres.brake_temp_c.unwrap()[0] - 500.0).abs() < 1e-6);
        let w = frame.weather.expect("LMU reports weather");
        assert!((w.raining - 0.25).abs() < 1e-6);
        assert_eq!(w.sector_flags, [0, 1, 0]);
        assert_eq!(frame.world_pos, Some([412.5, -280.0]));
        // Fractional SoC (0.0..=1.0, as LMU reports natively) scales to 0..100%.
        let mut frac_snap = snap;
        frac_snap.player_telemetry.m_state_of_charge = 0.72;
        let frac_frame = extract_frame(&frac_snap, &mut fuel_tracker, 123_457.0);
        assert!((frac_frame.endurance.unwrap().soc_pct - 72.0).abs() < 1e-3);
    }

    #[test]
    fn fuel_tracker_measures_burn_and_ignores_refuels() {
        let mut tracker = FuelTracker::default();
        assert_eq!(tracker.update(1, 70.0), 0.0);
        assert_eq!(tracker.update(1, 68.2), 0.0);
        // Lap 2 starts with 66.5 L → 3.5 L burned on lap 1.
        assert!((tracker.update(2, 66.5) - 3.5).abs() < 1e-6);
        // Pit stop refuel during lap 2 → lap 3 starts with 90.0 L; keep 3.5 L/lap.
        assert!((tracker.update(3, 90.0) - 3.5).abs() < 1e-6);
        // Lap 4 starts with 86.2 L → 3.8 L burned on lap 3.
        assert!((tracker.update(4, 86.2) - 3.8).abs() < 1e-6);
    }

    #[test]
    fn extracts_multiclass_field_and_local_radar_vectors() {
        let mut scoring: LmuScoringInfo = zeroed();
        scoring.m_lap_dist = 10_000.0;

        let mut player_telem: LmuVehicleTelemetry = zeroed();
        player_telem.m_id = 1;
        player_telem.m_pos = LmuVect3 { x: 100.0, y: 0.0, z: 200.0 };
        // Identity rF2 orientation: ori[0]=(1,0,0) Left, ori[1]=(0,1,0) Up, ori[2]=(0,0,1) Back
        player_telem.m_ori = [
            LmuVect3 { x: 1.0, y: 0.0, z: 0.0 },
            LmuVect3 { x: 0.0, y: 1.0, z: 0.0 },
            LmuVect3 { x: 0.0, y: 0.0, z: 1.0 },
        ];

        let mut p_row: LmuVehicleScoring = zeroed();
        p_row.m_id = 1;
        p_row.m_is_player = 1;
        p_row.m_place = 2;
        p_row.m_lap_dist = 5_000.0;
        p_row.m_pos = player_telem.m_pos;
        write_cstr(&mut p_row.m_driver_name, "L. Mourer");
        write_cstr(&mut p_row.m_vehicle_class, "Hypercar");

        // Rival 3m to the right (-X in rF2) and 6m ahead (-Z in rF2)
        let mut rival: LmuVehicleScoring = zeroed();
        rival.m_id = 2;
        rival.m_place = 1;
        rival.m_lap_dist = 5_006.0;
        rival.m_pos = LmuVect3 { x: 97.0, y: 0.0, z: 194.0 };
        rival.m_ori = player_telem.m_ori;
        write_cstr(&mut rival.m_driver_name, "A. Pier Guidi");
        write_cstr(&mut rival.m_vehicle_class, "Hypercar");

        // GT3 car further down the track (outside radar range)
        let mut gt3: LmuVehicleScoring = zeroed();
        gt3.m_id = 3;
        gt3.m_place = 3;
        gt3.m_lap_dist = 7_500.0;
        gt3.m_pos = LmuVect3 { x: 300.0, y: 0.0, z: 500.0 };
        write_cstr(&mut gt3.m_driver_name, "V. Rossi");
        write_cstr(&mut gt3.m_vehicle_class, "LMGT3");

        let snap = LmuSnapshot {
            scoring_info: scoring,
            player_scoring: Some(p_row),
            player_telemetry: player_telem,
            vehicles: vec![gt3, p_row, rival],
        };

        let mut tracker = FuelTracker::default();
        let frame = extract_frame(&snap, &mut tracker, 1_000.0);

        let field = frame.field.expect("field present");
        assert_eq!(field.len(), 3);
        assert_eq!(field[0].driver_name, "A. Pier Guidi");
        assert_eq!(field[0].class_place, 1);
        assert_eq!(field[1].driver_name, "L. Mourer");
        assert_eq!(field[1].class_place, 2);
        assert!(field[1].is_player);
        assert_eq!(field[2].car_class, VehicleClass::Gt3);
        assert_eq!(field[2].class_place, 1);

        let radar = frame.radar.expect("radar present");
        assert_eq!(radar.len(), 1);
        assert_eq!(radar[0].id, 2);
        assert!((radar[0].dx - 3.0).abs() < 1e-6); // +3m right
        assert!((radar[0].dz - 6.0).abs() < 1e-6); // +6m ahead
    }

    #[test]
    fn extracts_timed_and_lap_session_durations() {
        let telem: LmuVehicleTelemetry = zeroed();

        // Standard 30-minute timed LMU race (`m_end_et` = 1800s).
        let mut scoring: LmuScoringInfo = zeroed();
        scoring.m_session = 10;
        scoring.m_max_laps = i32::MAX;
        scoring.m_end_et = 1_800.0;
        scoring.m_game_phase = 0;
        let snap = LmuSnapshot {
            scoring_info: scoring,
            player_scoring: None,
            player_telemetry: telem,
            vehicles: vec![],
        };
        let s = extract_session(&snap);
        assert_eq!(s.total_laps, None);
        assert_eq!(s.session_duration_sec, Some(1_800));

        // Pre-race fallback when `m_end_et` is unset but `m_session_time_remaining` has the race duration.
        scoring.m_end_et = 0.0;
        scoring.m_session_time_remaining = 1_800.0;
        let s = extract_session(&LmuSnapshot {
            scoring_info: scoring,
            player_scoring: None,
            player_telemetry: telem,
            vehicles: vec![],
        });
        assert_eq!(s.session_duration_sec, Some(1_800));

        // Short pre-race grid countdown (90s) is NOT mistaken for race duration.
        scoring.m_game_phase = 2;
        scoring.m_session_time_remaining = 90.0;
        let s = extract_session(&LmuSnapshot {
            scoring_info: scoring,
            player_scoring: None,
            player_telemetry: telem,
            vehicles: vec![],
        });
        assert_eq!(s.session_duration_sec, None);

        // Lap-limited race with huge sentinel `m_end_et`.
        scoring.m_end_et = 1e12;
        scoring.m_session_time_remaining = 0.0;
        scoring.m_max_laps = 25;
        let s = extract_session(&LmuSnapshot {
            scoring_info: scoring,
            player_scoring: None,
            player_telemetry: telem,
            vehicles: vec![],
        });
        assert_eq!(s.total_laps, Some(25));
        assert_eq!(s.session_duration_sec, None);
    }
}
