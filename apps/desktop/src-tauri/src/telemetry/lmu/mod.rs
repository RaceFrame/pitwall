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

pub mod ai;
pub mod layout;
pub(crate) mod outline;
pub mod reader;
pub(crate) mod results;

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

/// Tracks per-lap fuel burn from lap-to-lap `mFuel` drops, ignoring refuels,
/// pit garage adjustments, and partial/pit laps.
#[derive(Debug, Default)]
pub struct FuelTracker {
    last_lap: u32,
    fuel_at_lap_start: Option<f64>,
    min_fuel: f64,
    refueled: bool,
    lap_tainted: bool,
    lap_dist_span: Option<(f64, f64)>,
    fuel_per_lap_l: f64,
}

impl FuelTracker {
    /// Live telemetry update that excludes pit-garage fuel adjustments, pit-lane
    /// out/in laps, and incomplete laps started mid-circuit.
    pub fn update_live(
        &mut self,
        lap_current: u32,
        fuel_liters: f64,
        lap_dist_pct: f64,
        in_pits: bool,
        in_realtime: bool,
    ) -> f64 {
        if !in_realtime {
            // Returning to Pit Garage / Setup: drop in-progress lap baseline so
            // setup slider edits never poison fuel/lap on the next out-lap.
            self.fuel_at_lap_start = None;
            self.lap_tainted = false;
            self.lap_dist_span = None;
            return self.fuel_per_lap_l;
        }
        if !fuel_liters.is_finite() || fuel_liters < 0.0 {
            return self.fuel_per_lap_l;
        }
        if self.fuel_at_lap_start.is_some() && fuel_liters > self.min_fuel + 0.1 {
            self.refueled = true;
        }
        self.min_fuel = self.min_fuel.min(fuel_liters);
        let new_lap = self.fuel_at_lap_start.is_none() || lap_current != self.last_lap;
        if !new_lap {
            if in_pits {
                self.lap_tainted = true;
            }
            if lap_dist_pct.is_finite() {
                self.lap_dist_span = Some(match self.lap_dist_span {
                    // A late lap counter can show 0.99 then 0.01 on the same lap.
                    // Only count distance covered after observing the start.
                    Some((lo, _)) if lap_dist_pct < lo => (lap_dist_pct, lap_dist_pct),
                    Some((lo, hi)) => (lo, hi.max(lap_dist_pct)),
                    None => (lap_dist_pct, lap_dist_pct),
                });
            }
        }
        match self.fuel_at_lap_start {
            None => self.fuel_at_lap_start = Some(fuel_liters),
            Some(start) if lap_current > self.last_lap => {
                let used = start - fuel_liters;
                let full_lap = self
                    .lap_dist_span
                    .is_some_and(|(lo, hi)| lo <= 0.15 && hi >= 0.85);
                if !self.refueled
                    && !self.lap_tainted
                    && full_lap
                    && lap_current == self.last_lap + 1
                    && used > 0.05
                {
                    self.fuel_per_lap_l = used;
                }
                self.fuel_at_lap_start = Some(fuel_liters);
            }
            Some(_) if lap_current < self.last_lap => {
                self.fuel_at_lap_start = Some(fuel_liters);
                self.fuel_per_lap_l = 0.0;
            }
            _ => {}
        }
        if new_lap {
            self.min_fuel = fuel_liters;
            self.refueled = false;
            self.lap_tainted = in_pits;
            self.lap_dist_span = lap_dist_pct.is_finite().then_some((lap_dist_pct, lap_dist_pct));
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

/// Normalize a track distance in metres onto `[0.0, 1.0)`, wrapping negative
/// pre-start-line / grid distances cleanly around the circuit.
fn norm_lap_dist(dist: f64, track_len: f64) -> f64 {
    if track_len > 0.0 && dist.is_finite() {
        (dist / track_len).rem_euclid(1.0)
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

// Multiplayer may report unavailable timing before the server scores a lap.
// Check the completed lap on the scoring clock, just as for AI capture.
#[derive(Default)]
struct ServerTiming {
    previous: Option<(i32, i16, f64, f64)>,
    confirmed: bool,
    pits: bool,
}

impl ServerTiming {
    fn update(&mut self, snap: &LmuSnapshot) -> Option<bool> {
        let info = &snap.scoring_info;
        if !matches!(info.m_game_mode, 2 | 3) && info.m_server_public_ip == 0 {
            *self = Self::default();
            return None;
        }
        let Some(row) = snap.player_scoring.as_ref().filter(|v| {
            v.m_id == snap.player_telemetry.m_id && v.m_control == 0 && info.m_in_realtime != 0
        }) else {
            *self = Self::default();
            return Some(false);
        };
        let (id, count, start, time) = (
            row.m_id, row.m_total_laps, row.m_lap_start_et, row.m_last_lap_time,
        );
        if let Some((old_id, old_count, old_start, old_time)) = self.previous {
            if old_id != id || old_count != count {
                self.confirmed = !self.pits
                    && id == old_id
                    && old_count.checked_add(1) == Some(count)
                    && time >= 5.0
                    && time != old_time
                    && (start - old_start - time).abs() < 0.3;
                self.pits = false;
            }
        }
        self.pits |= row.m_in_pits != 0 || row.m_in_garage_stall != 0;
        self.previous = Some((id, count, start, time));
        Some(self.confirmed)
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

    // Before green flag (phase < 5), LMU's `m_end_et` can hold a short grid/warmup
    // countdown (e.g. 63s) while `m_session_time_remaining` already holds the true
    // configured race length (e.g. 1800s). Prefer the remaining clock first there.
    let pre_race = matches!(map_session_type(scoring.m_session), SessionType::Race)
        && scoring.m_game_phase < 5;
    let session_duration_sec = if pre_race {
        opt_duration_sec(
            scoring.m_session_time_remaining as f64,
            MIN_REMAINING_FALLBACK_S,
        )
        .or_else(|| opt_duration_sec(scoring.m_end_et, MIN_REMAINING_FALLBACK_S))
    } else {
        opt_duration_sec(scoring.m_end_et, 60.0).or_else(|| {
            if scoring.m_game_phase < 5 {
                opt_duration_sec(scoring.m_session_time_remaining as f64, MIN_REMAINING_FALLBACK_S)
            } else {
                None
            }
        })
    };

    let fuel_cap = telem.m_fuel_capacity;
    let fuel_capacity_l = if fuel_cap.is_finite() && fuel_cap > 5.0 {
        Some(fuel_cap)
    } else {
        None
    };

    Session {
        game_version: (snap.game_version > 0).then_some(snap.game_version),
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

// The session clock is live even in the garage. Do not feed it into Session
// metadata (that would restart the recorder and the coach every second).
fn remaining_sec(info: &layout::LmuScoringInfo) -> Option<u32> {
    let remaining = info.m_session_time_remaining as f64;
    let end = info.m_end_et;
    let elapsed = info.m_current_et;
    let timed = end.is_finite() && end >= 1.0 && end <= MAX_FINITE_DURATION_S;
    if info.m_game_phase == 8 {
        return timed.then_some(0);
    }
    if remaining > 0.0 && remaining <= MAX_FINITE_DURATION_S {
        return Some(remaining.ceil() as u32);
    }
    // Never use a formation countdown, a lap-limited sentinel or an
    // uninitialised clock as the time left in the session.
    if !timed || !(5..=9).contains(&info.m_game_phase) || !elapsed.is_finite() || elapsed < 0.0 {
        return None;
    }
    Some((end - elapsed).max(0.0).ceil() as u32)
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
    let track_len = scoring.m_lap_dist;
    let lap_dist_pct = match snap.player_scoring.as_ref() {
        Some(s) => norm_lap_dist(s.m_lap_dist, track_len),
        None => 0.0,
    };
    let in_realtime = scoring.m_in_realtime != 0;
    let player_in_pits = snap
        .player_scoring
        .as_ref()
        .is_some_and(|s| s.m_in_pits != 0 || s.m_in_garage_stall != 0);
    // Advance the HUD along the last scoring heading using measured displacement
    // since that scoring tick. Never extrapolate forward from speed alone.
    let display_lap_dist_pct = snap.player_scoring.as_ref().and_then(|row| {
        if !in_realtime || player_in_pits || speed_ms < 1.0 || vel.z >= 0.0
            || !track_len.is_finite() || track_len <= 0.0 || !row.m_lap_dist.is_finite()
            || world_pos.is_none() || row.m_id != telem.m_id {
            return None;
        }
        let origin = row.m_pos;
        let ori = row.m_ori;
        let back = LmuVect3 { x: ori[0].z, y: ori[1].z, z: ori[2].z };
        let delta = LmuVect3 { x: px - origin.x, y: pos.y - origin.y, z: pz - origin.z };
        // Reject uninitialised axes, jumps to garage and stale scoring snapshots.
        if !(0.9..=1.1).contains(&dot3(back, back))
            || dot3(delta, delta) > (speed_ms * 0.35 + 2.0).powi(2) {
            return None;
        }
        let advance = -dot3(delta, back);
        (advance.is_finite() && advance >= 0.0)
            .then(|| norm_lap_dist(row.m_lap_dist + advance, track_len))
    });
    let fuel_per_lap_l =
        fuel_tracker.update_live(lap_current, fuel_liters, lap_dist_pct, player_in_pits, in_realtime);

    let last_ms = snap
        .player_scoring
        .as_ref()
        .and_then(|s| opt_lap_ms(s.m_last_lap_time));
    let best_ms = snap
        .player_scoring
        .as_ref()
        .and_then(|s| opt_lap_ms(s.m_best_lap_time));
    let estimated_lap_ms = snap
        .player_scoring
        .as_ref()
        .and_then(|s| opt_lap_ms(s.m_estimated_lap_time));
    let elapsed = telem.m_elapsed_time;
    let lap_start = telem.m_lap_start_et;
    let current_ms = if lap_start >= 0.0 && elapsed >= lap_start {
        (elapsed - lap_start) * 1_000.0
    } else {
        0.0
    };
    let timing_unavailable = player_in_pits
        || snap.player_scoring.as_ref().map_or(true, |s| s.m_count_lap_flag != 2)
        || best_ms.is_some_and(|best| current_ms > 1.8 * best);
    // `mDeltaBest` is in seconds, negative = faster than best.
    let delta_best = telem.m_delta_best;
    let delta_ms = best_ms.and_then(|best| {
        if !timing_unavailable && delta_best.is_finite() && delta_best.abs() * 1000.0 < best {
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
        let carcass = w.m_tire_carcass_temperature;
        // Surface is sampled across the tread. Keep carcass as a separate channel.
        let mut sum = 0.0;
        let mut count = 0;
        for k in temps {
            if k.is_finite() && k > 100.0 {
                sum += k;
                count += 1;
            }
        }
        temp_c[i] = if count > 0 { kelvin_to_celsius(sum / count as f64) } else { 0.0 };
        carcass_temp_c[i] = kelvin_to_celsius(carcass);
        // LMU_Data reports 293.15 for cold discs despite the header's Celsius comment.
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

    let player_class = VehicleClass::from_lmu_class_id(telem.m_vehicle_class).unwrap_or_else(|| {
        snap.player_scoring
            .as_ref()
            .map(|s| VehicleClass::parse_label(&cstr_to_string(&s.m_vehicle_class)))
            .unwrap_or(VehicleClass::Other)
    });

    let raw_ve = telem.m_virtual_energy as f64;
    let virtual_energy_pct = if !raw_ve.is_finite() || raw_ve <= 0.0 {
        0.0
    } else if raw_ve <= 1.0 {
        (raw_ve * 100.0).clamp(0.0, 100.0)
    } else {
        raw_ve.clamp(0.0, 100.0)
    };
    let has_virtual_energy = Some(
        (raw_ve.is_finite() && raw_ve > 0.0)
            || matches!(player_class, VehicleClass::Hypercar | VehicleClass::Gt3),
    );
    let raw_soc = telem.m_state_of_charge as f64;
    let raw_batt = telem.m_battery_charge_fraction;
    let soc_pct = if raw_soc.is_finite() && raw_soc > 0.0 {
        if raw_soc <= 1.0 {
            (raw_soc * 100.0).clamp(0.0, 100.0)
        } else {
            raw_soc.clamp(0.0, 100.0)
        }
    } else if raw_batt.is_finite() && raw_batt > 0.0 {
        (raw_batt * 100.0).clamp(0.0, 100.0)
    } else {
        0.0
    };
    let raw_regen = telem.m_regen as f64;
    let regen_kw = if raw_regen.is_finite() { raw_regen } else { 0.0 };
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

    // mSpeedLimiter is the dedicated pit switch and can be armed before
    // pit entry. mSpeedLimiterActive also pulses at the engine rev limit.
    // Trust that second bit only with matching player scoring in the pits.
    let pit_limiter = telem.m_speed_limiter == 1
        || (telem.m_speed_limiter_active == 1
            && player_in_pits
            && snap.player_scoring.is_some_and(|row| row.m_id == telem.m_id));
    let endurance = Endurance {
        virtual_energy_pct,
        has_virtual_energy,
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
        speed_limiter_active: pit_limiter,
        lap_invalidated: telem.m_lap_invalidated != 0,
        dent_severity: telem.m_dent_severity,
        detached: telem.m_detached != 0,
        overheating: telem.m_overheating != 0,
        track_limits_steps: telem.m_track_limits_steps,
        track_limits_per_penalty: scoring.m_track_limits_steps_per_penalty,
        track_limits_per_point: scoring.m_track_limits_steps_per_point,
        // LMU encodes mLiftAndCoastProgress on 0..=255 (255 = 100%).
        lift_and_coast_pct: ((telem.m_lift_and_coast_progress as f64 / 2.55).round() as u8)
            .min(100),
    };

    let wind = scoring.m_wind;
    let weather = Weather {
        raining: scoring.m_raining.clamp(0.0, 1.0),
        avg_wetness: scoring.m_avg_path_wetness.clamp(0.0, 1.0),
        min_wetness: scoring.m_min_path_wetness.clamp(0.0, 1.0),
        max_wetness: scoring.m_max_path_wetness.clamp(0.0, 1.0),
        // LMU reports mCloudCoverage as a 0..=10 sky condition enum (0=Clear, 1=Light Clouds, ...).
        cloud_coverage: scoring.m_cloud_coverage,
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
        session_remaining_sec: remaining_sec(scoring),
        lap_dist_pct,
        display_lap_dist_pct,
        lap: Lap {
            server_last_valid: None,
            timing_unavailable,
            current: lap_current,
            last_ms,
            best_ms,
            current_ms,
            delta_ms,
            estimated_lap_ms: estimated_lap_ms.filter(|_| !timing_unavailable),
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
    let scoring_pose = snap.player_scoring.as_ref().map(|p| (p.m_pos, p.m_ori));
    let live_pose = snap.poses.get(&player_id).copied();
    let mut radar_available = false;
    let is_race = matches!(map_session_type(snap.scoring_info.m_session), SessionType::Race);
    let mut radar: Vec<NearbyCar> = Vec::new();
    let mut field: Vec<StandingsCar> = Vec::with_capacity(snap.vehicles.len());

    for v in &snap.vehicles {
        let vid = v.m_id;
        let is_player = vid == player_id;
        let class_str = cstr_to_string(&v.m_vehicle_class);
        let parsed_class = VehicleClass::parse_label(&class_str);
        let car_class = if parsed_class == VehicleClass::Other && is_player {
            VehicleClass::from_lmu_class_id(telem.m_vehicle_class).unwrap_or(parsed_class)
        } else {
            parsed_class
        };
        let driver_name = cstr_to_string(&v.m_driver_name);
        let car_name = cstr_to_string(&v.m_vehicle_name);

        // Use the same clock for both cars. If either pose is missing, fall
        // back to scoring for the pair, avoiding a speed-dependent radar offset.
        let pair = live_pose.zip(snap.poses.get(&vid).copied());
        let ((p_pos, ori), (vpos, v_ori)) = pair.unwrap_or_else(||
            (scoring_pose.unwrap_or_default(), (v.m_pos, v.m_ori)));
        // Columns of the local-to-world matrix are the car's world-space axes.
        let left = LmuVect3 { x: ori[0].x, y: ori[1].x, z: ori[2].x };
        let back = LmuVect3 { x: ori[0].z, y: ori[1].z, z: ori[2].z };
        let ori_valid = dot3(left, left) > 0.25 && dot3(back, back) > 0.25;
        radar_available |= ori_valid;
        let v_world = if vpos.x.is_finite() && vpos.z.is_finite() && (vpos.x != 0.0 || vpos.z != 0.0)
        {
            Some([vpos.x, vpos.z])
        } else {
            None
        };

        // Radar projection for nearby non-player cars on track
        if ori_valid && !is_player && v.m_in_garage_stall == 0 {
            let rel = LmuVect3 {
                x: vpos.x - p_pos.x,
                y: vpos.y - p_pos.y,
                z: vpos.z - p_pos.z,
            };
            let dist_sq = dot3(rel, rel);
            if dist_sq <= RADAR_RANGE_M * RADAR_RANGE_M && dist_sq > 0.01 {
                let dx = -dot3(rel, left);
                let dz = -dot3(rel, back);
                let forward = LmuVect3 { x: -v_ori[0].z, y: -v_ori[1].z, z: -v_ori[2].z };
                let right = -dot3(forward, left);
                let ahead = -dot3(forward, back);
                let rel_yaw = if right.hypot(ahead) > 0.1 { right.atan2(ahead) } else { 0.0 };

                radar.push(NearbyCar {
                    id: vid,
                    dx,
                    dz,
                    rel_yaw,
                    car_class,
                });
            }
        }

        let lap_dist_pct = norm_lap_dist(v.m_lap_dist, track_len);

        let gap_leader = v.m_time_behind_leader;
        let into = v.m_time_into_lap;
        let duration = v.m_estimated_lap_time;
        let timing_valid = duration.is_finite() && duration > 20.0 && into.is_finite()
            && into >= 0.0 && into <= duration && (into > 0.0 || lap_dist_pct < 0.001);
        field.push(StandingsCar {
            time_into_lap_s: timing_valid.then_some(into),
            estimated_lap_s: timing_valid.then_some(duration),
            id: vid,
            place: v.m_place as u32,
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
            gap_to_leader_s: if is_race && gap_leader.is_finite() && gap_leader > 0.0 {
                gap_leader
            } else {
                0.0
            },
            // In Practice/Qualifying LMU reports raw completed-lap deltas (e.g. +9L);
            // laps-down only makes sense as a Race gap.
            laps_behind_leader: if is_race {
                v.m_laps_behind_leader.max(0)
            } else {
                0
            },
            best_lap_ms: opt_lap_ms(v.m_best_lap_time),
            last_lap_ms: opt_lap_ms(v.m_last_lap_time),
            in_pits: v.m_in_pits != 0 || v.m_in_garage_stall != 0,
            is_player,
            world_pos: v_world,
        });
    }

    field.sort_by_key(|c| if c.place == 0 { u32::MAX } else { c.place });
    if !is_race {
        // In Practice/Qualifying LMU often leaves mTimeBehindLeader at 0.0;
        // compute best-lap deltas relative to P1 when available.
        let leader_best_ms = field.iter().find(|c| c.place == 1).and_then(|c| c.best_lap_ms);
        if let Some(best0) = leader_best_ms {
            for c in &mut field {
                if c.place > 1 {
                    if let Some(b) = c.best_lap_ms {
                        c.gap_to_leader_s = ((b - best0) / 1_000.0).max(0.0);
                    }
                }
            }
        }
    }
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

    (radar_available.then_some(radar), Some(field))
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
        capture: Option<super::ai::Capture>,
        fuel_tracker: FuelTracker,
        server_timing: super::ServerTiming,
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
                capture: None,
                fuel_tracker: FuelTracker::default(),
                server_timing: super::ServerTiming::default(),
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
                self.server_timing = super::ServerTiming::default();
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
        fn attach_ai(&mut self, capture:super::ai::Capture) { self.capture=Some(capture); }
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
                let previous=self.capture.as_mut().and_then(|c|c.previous_tick());
                self.shm.as_ref().and_then(|shm|shm.read_with_ai(previous)).map(|(snap,signals)|{
                    if let Some(capture)=self.capture.as_mut(){capture.update(&snap,signals);}
                    snap
                })
            };

            let Some(snap) = snap else {
                if let Some(capture)=self.capture.as_mut(){capture.reset();}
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

            let mut frame = extract_frame(&snap, &mut self.fuel_tracker, epoch_ms());
            frame.lap.server_last_valid = self.server_timing.update(&snap);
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

    #[cfg(windows)]
    #[test]
    #[ignore = "requires an active LMU session with a loaded car"]
    fn live_lmu_widget_channels() {
        let mapping = reader::LmuSharedMemory::open().expect("LMU_Data");
        let snap = mapping.read_snapshot().expect("active vehicle");
        println!("LMU game version: {:?}", extract_session(&snap).game_version);
        let frame = extract_frame(&snap, &mut FuelTracker::default(), 0.0);
        println!("tyre targets={:?} limiter switch={} active={} pit_limiter={:?}",
            frame.tyres.optimal_temp_c, snap.player_telemetry.m_speed_limiter,
            snap.player_telemetry.m_speed_limiter_active,
            frame.endurance.as_ref().map(|e| e.speed_limiter_active));
        println!("track={} remaining_sec={:?} current_et={} end_et={} remaining={}",
            extract_session(&snap).track_name, frame.session_remaining_sec,
            {snap.scoring_info.m_current_et}, {snap.scoring_info.m_end_et},
            {snap.scoring_info.m_session_time_remaining});
        if let Some(row) = snap.player_scoring {
            println!("session={:?}, mode={}, control={}, count={}, completed={}, last={:?}, best={:?}, player_slot_match={}",
                extract_session(&snap).session_type, snap.scoring_info.m_game_mode, row.m_control,
                row.m_count_lap_flag, {row.m_total_laps}, frame.lap.last_ms, frame.lap.best_ms,
                row.m_id == snap.player_telemetry.m_id);
        }
        println!("realtime={} in_pits={} speed_kmh={:.0} timing_unavailable={}",snap.scoring_info.m_in_realtime, snap.player_scoring.is_some_and(|v|v.m_in_pits!=0||v.m_in_garage_stall!=0),frame.speed_ms*3.6,frame.lap.timing_unavailable);
        let wire = serde_json::to_value(&frame).unwrap();
        let field = wire["field"].as_array().expect("scoring field");
        assert_eq!(field.iter().filter(|c| c["isPlayer"] == true).count(), 1);
        for car in wire["radar"].as_array().expect("valid scoring pose") {
            let dx = car["dx"].as_f64().unwrap();
            let dz = car["dz"].as_f64().unwrap();
            assert!(dx.hypot(dz) <= RADAR_RANGE_M + 0.01);
            assert!(car["relYaw"].is_number());
        }
        for channel in ["tempC", "carcassTempC", "brakeTempC", "optimalTempC"] {
            let values = wire["tyres"][channel].as_array().unwrap();
            assert_eq!(values.len(), 4);
            assert!(values.iter().all(|v| v.is_number()));
        }
        let end = &wire["endurance"];
        assert_eq!(end["trackLimitsSteps"], snap.player_telemetry.m_track_limits_steps);
        assert_eq!(end["trackLimitsPerPoint"], snap.scoring_info.m_track_limits_steps_per_point);
        assert!(end["liftAndCoastPct"].as_u64().unwrap() <= 100);
        println!("cars={} radar={} surface={} core={} steps={} LiCo raw={}",
            field.len(), wire["radar"].as_array().unwrap().len(),
            wire["tyres"]["tempC"], wire["tyres"]["carcassTempC"],
            end["trackLimitsSteps"], snap.player_telemetry.m_lift_and_coast_progress);
    }

    #[test]
    fn online_timing_requires_a_new_scored_time_on_the_local_car() {
        let mut snap = LmuSnapshot {
            game_version: 15000,
            scoring_info: zeroed(),
            player_scoring: Some(zeroed()),
            player_telemetry: zeroed(),
            vehicles: vec![], poses: HashMap::new(),
        };
        let mut timing = ServerTiming::default();
        assert_eq!(timing.update(&snap), None);
        snap.scoring_info.m_game_mode = 2;
        snap.scoring_info.m_in_realtime = 1;
        assert_eq!(timing.update(&snap), Some(false));
        let mut crossing = |n, start, last, pits| {
            let row = snap.player_scoring.as_mut().unwrap();
            row.m_total_laps = n;
            row.m_lap_start_et = start;
            row.m_last_lap_time = last;
            row.m_in_pits = pits;
            timing.update(&snap)
        };
        assert_eq!(crossing(1,145.,145.,0), Some(true));
        assert_eq!(crossing(1,145.,145.,0), Some(true));
        assert_eq!(crossing(2,290.,145.,0), Some(false));
        assert_eq!(crossing(3,433.,-1.,0), Some(false));
        assert_eq!(crossing(4,575.,140.,0), Some(false));
        assert_eq!(crossing(5,720.,145.,1), Some(true));
        assert_eq!(crossing(6,866.,146.,0), Some(false));
        assert_eq!(crossing(8,1013.,147.,0), Some(false));
    }

    #[test]
    fn hud_follows_live_motion_between_scoring_ticks_without_changing_lap_data() {
        let mut scoring: LmuScoringInfo = zeroed();
        scoring.m_lap_dist = 4000.0;
        scoring.m_in_realtime = 1;
        let mut row: LmuVehicleScoring = zeroed();
        row.m_lap_dist = 3996.0;
        row.m_pos = LmuVect3 { x: 100.0, y: 0.0, z: 50.0 };
        row.m_ori[0].z = 1.0; // forward along negative X
        let mut telem: LmuVehicleTelemetry = zeroed();
        telem.m_local_vel.z = -50.0;
        telem.m_pos = row.m_pos;
        let mut snap = LmuSnapshot {
            game_version: 0,
            scoring_info: scoring,
            player_scoring: Some(row),
            player_telemetry: telem,
            vehicles: vec![],
            poses: HashMap::new(),
        };
        let mut tracker = FuelTracker::default();
        for i in 0..10 {
            snap.player_telemetry.m_pos.x = 100.0 - i as f64;
            let frame = extract_frame(&snap, &mut tracker, i as f64 * 20.0);
            assert_eq!(frame.lap_dist_pct, 0.999);
            let expected = ((3996 + i) % 4000) as f64 / 4000.0;
            assert!((frame.display_lap_dist_pct.unwrap() - expected).abs() < 1e-8);
        }
        snap.player_telemetry.m_pos.x = -100.0;
        assert!(extract_frame(&snap, &mut tracker, 201.0).display_lap_dist_pct.is_none());
        snap.player_telemetry.m_pos.x = 95.0;
        snap.player_scoring.as_mut().unwrap().m_in_pits = 1;
        assert!(extract_frame(&snap, &mut tracker, 202.0).display_lap_dist_pct.is_none());
    }

    #[test]
    fn late_lap_counter_does_not_turn_partial_lap_into_full_lap() {
        let mut tracker = FuelTracker::default();
        tracker.update_live(1, 10.0, 0.93, false, true);
        tracker.update_live(1, 9.85, 0.99, false, true);
        tracker.update_live(1, 9.83, 0.001, false, true);
        assert_eq!(tracker.update_live(2, 9.82, 0.005, false, true), 0.0);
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
        scoring.m_cloud_coverage = 1;
        scoring.m_track_limits_steps_per_penalty = 6;
        scoring.m_track_limits_steps_per_point = 2;
        scoring.m_sector_flag = [0, 1, 0];

        let mut veh_scoring: LmuVehicleScoring = zeroed();
        veh_scoring.m_is_player = 1;
        veh_scoring.m_count_lap_flag = 2;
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
        telem.m_lift_and_coast_progress = 173; // 173 / 2.55 ≈ 68%
        telem.m_vehicle_class = 0; // IP_VehicleClass::Hypercar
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
            game_version: 0,
            poses: HashMap::new(),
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
        assert!((frame.tyres.temp_c[0] - 85.0).abs() < 1e-6);
        assert!((frame.tyres.carcass_temp_c.unwrap()[3] - 88.0).abs() < 1e-6);
        assert!((kelvin_to_celsius(293.15) - 20.0).abs() < 1e-6);
        assert!((frame.tyres.temp_c[3] - 86.0).abs() < 1e-6);
        assert!((frame.tyres.pressure_kpa[0] - 185.0).abs() < 1e-6);
        let wear = frame.tyres.wear_pct.expect("LMU reports tyre wear");
        assert!((wear[0] - 94.0).abs() < 1e-6);
        assert!((wear[3] - 88.0).abs() < 1e-6);

        let end = frame.endurance.expect("LMU reports endurance block");
        assert!((end.virtual_energy_pct - 74.0).abs() < 1e-3);
        assert_eq!(end.has_virtual_energy, Some(true));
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
        assert_eq!(w.cloud_coverage, 1);
        assert_eq!(w.sector_flags, [0, 1, 0]);
        assert_eq!(frame.world_pos, Some([412.5, -280.0]));
        // Fractional SoC (0.0..=1.0, as LMU reports natively) scales to 0..100%.
        // Full lift-and-coast byte (255) scales cleanly to 100%.
        let mut frac_snap = snap;
        frac_snap.player_telemetry.m_state_of_charge = 0.72;
        frac_snap.player_telemetry.m_lift_and_coast_progress = 255;
        let frac_frame = extract_frame(&frac_snap, &mut fuel_tracker, 123_457.0);
        let frac_end = frac_frame.endurance.unwrap();
        assert!((frac_end.soc_pct - 72.0).abs() < 1e-3);
        assert_eq!(frac_end.lift_and_coast_pct, 100);
    }

    #[test]
    fn fuel_tracker_live_ignores_garage_edits_and_pit_outlaps() {
        let mut tracker = FuelTracker::default();
        // Lowering fuel in Pit Garage must never become a bogus lap-burn baseline.
        assert_eq!(tracker.update_live(1, 50.0, 0.0, true, false), 0.0);
        assert_eq!(tracker.update_live(1, 20.0, 0.0, true, false), 0.0);
        // Out-lap from pits (starts in pits / partial track) is ignored on S/F crossing.
        assert_eq!(tracker.update_live(1, 20.0, 0.88, true, true), 0.0);
        assert_eq!(tracker.update_live(1, 19.6, 0.98, false, true), 0.0);
        assert_eq!(tracker.update_live(2, 19.5, 0.01, false, true), 0.0);
        // Clean full lap (0.01 -> 0.99, never in pits) calibrates fuel/lap accurately.
        assert_eq!(tracker.update_live(2, 18.0, 0.50, false, true), 0.0);
        assert_eq!(tracker.update_live(2, 16.75, 0.98, false, true), 0.0);
        assert!((tracker.update_live(3, 16.7, 0.01, false, true) - 2.8).abs() < 1e-6);
    }

    #[test]
    fn extracts_lmp3_practice_standings_and_wraps_negative_lap_dist() {
        let mut scoring: LmuScoringInfo = zeroed();
        scoring.m_session = 1; // Practice
        scoring.m_lap_dist = 4_500.0;
        scoring.m_in_realtime = 1;

        let mut p1: LmuVehicleScoring = zeroed();
        p1.m_id = 21;
        p1.m_place = 1;
        p1.m_total_laps = 11;
        p1.m_lap_dist = 1_900.0;
        p1.m_best_lap_time = 99.968;
        write_cstr(&mut p1.m_driver_name, "Dawid Bury");
        write_cstr(&mut p1.m_vehicle_class, "LMP3");

        let mut p2: LmuVehicleScoring = zeroed();
        p2.m_id = 24;
        p2.m_place = 2;
        p2.m_total_laps = 12;
        p2.m_lap_dist = -45.0; // behind start/finish line
        p2.m_best_lap_time = 102.411;
        p2.m_time_behind_leader = 21.0; // track interval is not a qualifying gap
        write_cstr(&mut p2.m_driver_name, "Michal Jereczek");
        write_cstr(&mut p2.m_vehicle_class, "LMP3");

        let mut player_row: LmuVehicleScoring = zeroed();
        player_row.m_id = 30;
        player_row.m_is_player = 1;
        player_row.m_count_lap_flag = 2;
        player_row.m_place = 3;
        player_row.m_total_laps = 2;
        player_row.m_lap_dist = 756.0;
        player_row.m_best_lap_time = -1.0;
        player_row.m_laps_behind_leader = 9; // LMU practice lap-count diff
        player_row.m_estimated_lap_time = 98.37;
        write_cstr(&mut player_row.m_driver_name, "yppe kai");
        write_cstr(&mut player_row.m_vehicle_class, "LMP3");

        let mut unranked: LmuVehicleScoring = zeroed();
        unranked.m_id = 31;
        unranked.m_place = 0; // unranked
        write_cstr(&mut unranked.m_driver_name, "Joining");
        write_cstr(&mut unranked.m_vehicle_class, "LMP3");

        let mut telem: LmuVehicleTelemetry = zeroed();
        telem.m_id = 30;
        telem.m_vehicle_class = 4; // IP_VehicleClass::LMP3
        telem.m_virtual_energy = 0.0;

        let snap = LmuSnapshot {
            game_version: 0,
            poses: HashMap::new(),
            scoring_info: scoring,
            player_scoring: Some(player_row),
            player_telemetry: telem,
            vehicles: vec![unranked, player_row, p2, p1],
        };
        let mut tracker = FuelTracker::default();
        let frame = extract_frame(&snap, &mut tracker, 2_000.0);
        assert_eq!(frame.endurance.as_ref().unwrap().has_virtual_energy, Some(false));
        assert!((frame.lap.estimated_lap_ms.unwrap() - 98_370.0).abs() < 1e-3);

        let field = frame.field.expect("field");
        assert_eq!(field.iter().map(|c| c.id).collect::<Vec<_>>(), vec![21, 24, 30, 31]);
        assert_eq!(field[0].car_class, VehicleClass::Lmp3);
        assert!((field[1].gap_to_leader_s - 2.443).abs() < 1e-3);
        assert!((field[1].lap_dist_pct - 0.99).abs() < 1e-6);
        assert_eq!(field[2].laps_behind_leader, 0);
        assert_eq!(field[3].place, 0);
    }

    #[test]
    fn fuel_tracker_ignores_partial_refills_with_positive_net_burn() {
        let mut tracker = FuelTracker::default();
        tracker.update_live(1, 10.69, 0.01, false, true);
        tracker.update_live(1, 9.0, 0.50, false, true);
        tracker.update_live(1, 13.44, 0.95, false, true);
        assert_eq!(tracker.update_live(2, 10.52, 0.01, false, true), 0.0);
        tracker.update_live(2, 7.8, 0.98, false, true);
        assert!((tracker.update_live(3, 7.72, 0.01, false, true) - 2.8).abs() < 1e-6);
    }

    #[test]
    fn fuel_tracker_measures_burn_and_ignores_refuels() {
        let mut tracker = FuelTracker::default();
        assert_eq!(tracker.update_live(1, 70.0, 0.01, false, true), 0.0);
        assert_eq!(tracker.update_live(1, 68.2, 0.95, false, true), 0.0);
        // Lap 2 starts with 66.5 L → 3.5 L burned on lap 1.
        assert!((tracker.update_live(2, 66.5, 0.01, false, true) - 3.5).abs() < 1e-6);
        tracker.update_live(2, 64.0, 0.96, false, true);
        // Pit stop refuel during lap 2 → lap 3 starts with 90.0 L; keep 3.5 L/lap.
        assert!((tracker.update_live(3, 90.0, 0.01, false, true) - 3.5).abs() < 1e-6);
        tracker.update_live(3, 86.3, 0.98, false, true);
        // Lap 4 starts with 86.2 L → 3.8 L burned on lap 3.
        assert!((tracker.update_live(4, 86.2, 0.01, false, true) - 3.8).abs() < 1e-6);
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
        p_row.m_ori = player_telem.m_ori;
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

        let mut snap = LmuSnapshot {
            game_version: 0,
            poses: HashMap::new(),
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

        // Turn 90 degrees: forward is now -X and right is +Z.
        // Leave player telemetry deliberately out of sync.
        let rotated = [
            LmuVect3 { x: 0.0, y: 0.0, z: 1.0 },
            LmuVect3 { x: 0.0, y: 1.0, z: 0.0 },
            LmuVect3 { x: -1.0, y: 0.0, z: 0.0 },
        ];
        snap.player_scoring.as_mut().unwrap().m_ori = rotated;
        snap.vehicles[2].m_pos = LmuVect3 { x: 94.0, y: 0.0, z: 203.0 };
        snap.vehicles[2].m_ori = rotated;
        let cars = extract_frame(&snap, &mut tracker, 1_100.0).radar.unwrap();
        assert_eq!(cars.len(), 1);
        assert!((cars[0].dx - 3.0).abs() < 1e-6);
        assert!((cars[0].dz - 6.0).abs() < 1e-6);
        assert!(cars[0].rel_yaw.abs() < 1e-6);

        // Live poses come from the same telemetry tick and are keyed by ID.
        snap.poses.insert(2, (LmuVect3 { x: 97.0, y: 0.0, z: 198.0 }, rotated));
        snap.poses.insert(1, (LmuVect3 { x: 101.0, y: 0.0, z: 200.0 }, rotated));
        let live = extract_frame(&snap, &mut tracker, 1_120.0);
        let radar = live.radar.unwrap();
        assert_eq!((radar[0].dx, radar[0].dz), (-2.0, 4.0));
        assert_eq!(live.field.unwrap()[0].world_pos, Some([97.0, 198.0]));
    }

    #[test]
    fn rev_cut_is_not_a_pit_limiter_or_a_lift_and_coast_change() {
        let mut snap = LmuSnapshot {
            game_version: 15000,
            poses: HashMap::new(),
            scoring_info: zeroed(),
            player_scoring: Some(zeroed()),
            player_telemetry: zeroed(),
            vehicles: vec![],
        };
        snap.scoring_info.m_in_realtime = 1;
        snap.player_telemetry.m_engine_rpm = 6961.;
        snap.player_telemetry.m_engine_max_rpm = 7000.;
        snap.player_telemetry.m_local_vel.z = -95. / 3.6;
        snap.player_telemetry.m_lift_and_coast_progress = 128;
        snap.player_telemetry.m_speed_limiter_active = 1;
        let read = |s: &LmuSnapshot| {
            let frame = extract_frame(s, &mut FuelTracker::default(), 0.);
            let wire = serde_json::to_value(frame).unwrap();
            assert_eq!(wire["endurance"]["liftAndCoastPct"], 50);
            wire["endurance"]["speedLimiterActive"].as_bool().unwrap()
        };
        assert!(!read(&snap));
        snap.player_telemetry.m_engine_rpm = 4200.;
        snap.player_telemetry.m_local_vel.z = -60. / 3.6;
        assert!(!read(&snap)); // a slow corner is not a pit lane
        snap.player_scoring.as_mut().unwrap().m_in_pits = 1;
        assert!(read(&snap));
        snap.player_scoring.as_mut().unwrap().m_id = 42;
        assert!(!read(&snap));
        snap.player_scoring = None;
        assert!(!read(&snap));
        snap.player_telemetry.m_speed_limiter_active = 0;
        snap.player_telemetry.m_speed_limiter = 1;
        assert!(read(&snap)); // manually armed before entering the lane
        snap.player_scoring = Some(zeroed());
        snap.player_scoring.as_mut().unwrap().m_in_pits = 1;
        assert!(read(&snap));
        snap.player_telemetry.m_speed_limiter = 0;
        assert!(!read(&snap));
    }

    #[test]
    fn session_clock_uses_live_time_including_the_final_minute() {
        let mut info: LmuScoringInfo = zeroed();
        assert_eq!(remaining_sec(&info), None);
        info.m_game_phase = 5;
        info.m_end_et = 3630.0;
        info.m_current_et = 1054.8;
        info.m_session_time_remaining = 2575.2;
        assert_eq!(remaining_sec(&info), Some(2576));
        info.m_in_realtime = 1;
        info.m_session_time_remaining = 37.2;
        assert_eq!(remaining_sec(&info), Some(38));
        info.m_session_time_remaining = f32::NAN;
        assert_eq!(remaining_sec(&info), Some(2576));
        info.m_current_et = 3631.0;
        assert_eq!(remaining_sec(&info), Some(0));
        info.m_game_phase = 3;
        info.m_end_et = 63.0;
        assert_eq!(remaining_sec(&info), None);
        info.m_game_phase = 5;
        info.m_end_et = 1e12;
        assert_eq!(remaining_sec(&info), None);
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
            game_version: 123,
            poses: HashMap::new(),
            scoring_info: scoring,
            player_scoring: None,
            player_telemetry: telem,
            vehicles: vec![],
        };
        let s = extract_session(&snap);
        assert_eq!(s.game_version, Some(123));
        assert_eq!(s.total_laps, None);
        assert_eq!(s.session_duration_sec, Some(1_800));

        // Pre-race fallback when `m_end_et` is unset but `m_session_time_remaining` has the race duration.
        scoring.m_end_et = 0.0;
        scoring.m_session_time_remaining = 1_800.0;
        let s = extract_session(&LmuSnapshot {
            game_version: 0,
            poses: HashMap::new(),
            scoring_info: scoring,
            player_scoring: None,
            player_telemetry: telem,
            vehicles: vec![],
        });
        assert_eq!(s.session_duration_sec, Some(1_800));

        // Real Monza 30m race pre-start: `m_end_et` can be a 63s warmup clock while
        // `m_session_time_remaining` already holds the true 1800s race duration.
        scoring.m_game_phase = 0;
        scoring.m_end_et = 63.0;
        scoring.m_session_time_remaining = 1_800.0;
        let s = extract_session(&LmuSnapshot {
            game_version: 0,
            poses: HashMap::new(),
            scoring_info: scoring,
            player_scoring: None,
            player_telemetry: telem,
            vehicles: vec![],
        });
        assert_eq!(s.session_duration_sec, Some(1_800));

        // Short pre-race grid countdown (90s) is NOT mistaken for race duration.
        scoring.m_game_phase = 2;
        scoring.m_end_et = 63.0;
        scoring.m_session_time_remaining = 90.0;
        let s = extract_session(&LmuSnapshot {
            game_version: 0,
            poses: HashMap::new(),
            scoring_info: scoring,
            player_scoring: None,
            player_telemetry: telem,
            vehicles: vec![],
        });
        assert_eq!(s.session_duration_sec, None);

        // Practice duration must not shrink as the session counts down.
        scoring.m_session = 1;
        scoring.m_end_et = 1_800.0;
        scoring.m_session_time_remaining = 700.0;
        let practice = extract_session(&LmuSnapshot {
            game_version: 0,
            poses: HashMap::new(),
            scoring_info: scoring,
            player_scoring: None,
            player_telemetry: telem,
            vehicles: vec![],
        });
        assert_eq!(practice.session_duration_sec, Some(1_800));
        scoring.m_session = 10;

        // Lap-limited race with huge sentinel `m_end_et`.
        scoring.m_end_et = 1e12;
        scoring.m_session_time_remaining = 0.0;
        scoring.m_max_laps = 25;
        let s = extract_session(&LmuSnapshot {
            game_version: 0,
            poses: HashMap::new(),
            scoring_info: scoring,
            player_scoring: None,
            player_telemetry: telem,
            vehicles: vec![],
        });
        assert_eq!(s.total_laps, Some(25));
        assert_eq!(s.session_duration_sec, None);
    }
}
