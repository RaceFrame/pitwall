//! Synthetic telemetry source.
//!
//! [`MockSource`] generates smooth, plausible telemetry from sine waves so the
//! overlay can be developed on any platform (notably macOS, where no sim is
//! available). It simulates a car running laps around a fictional circuit.

use std::time::Instant;

use async_trait::async_trait;

use super::model::{
    Endurance, Frame, HybridMotorState, Lap, NearbyCar, Session, SessionType, Source, StandingsCar,
    Tyres, VehicleClass, Weather,
};
use super::{Result, TelemetrySource};

/// Length of a simulated lap, in seconds.
const LAP_SECONDS: f64 = 90.0;
/// Idle / rev-limit bounds.
const RPM_IDLE: f64 = 1_200.0;
const RPM_MAX: f64 = 7_800.0;
/// Top speed of the simulated car, m/s (~280 km/h).
const SPEED_MAX_MS: f64 = 78.0;
const FUEL_CAPACITY: f64 = 60.0;

/// A deterministic, smoothly varying telemetry generator.
pub struct MockSource {
    start: Instant,
    /// Number of full laps completed so far.
    laps_completed: u32,
    /// Best lap time observed so far, ms.
    best_ms: Option<f64>,
    /// Last completed lap time, ms.
    last_ms: Option<f64>,
    /// Elapsed seconds into the current lap on the previous poll, used to
    /// detect lap rollovers.
    prev_lap_elapsed: f64,
}

impl MockSource {
    pub fn new() -> Self {
        MockSource {
            start: Instant::now(),
            laps_completed: 0,
            best_ms: None,
            last_ms: None,
            prev_lap_elapsed: 0.0,
        }
    }
}

impl Default for MockSource {
    fn default() -> Self {
        Self::new()
    }
}

/// Current epoch time in milliseconds.
fn epoch_ms() -> f64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs_f64() * 1_000.0)
        .unwrap_or_default()
}

#[async_trait]
impl TelemetrySource for MockSource {
    async fn session(&mut self) -> Option<Session> {
        Some(Session {
            game_version: None,
            source: Source::Mock,
            track_name: "Mock International Circuit".to_string(),
            car_name: "Mock GT3".to_string(),
            session_type: SessionType::Practice,
            total_laps: None,
            session_duration_sec: None,
            track_temp_c: 31.0,
            air_temp_c: 22.0,
            fuel_capacity_l: Some(FUEL_CAPACITY),
        })
    }

    async fn next_frame(&mut self) -> Result<Frame> {
        let t = self.start.elapsed().as_secs_f64();

        // Position around the lap, 0..1.
        let lap_elapsed = t % LAP_SECONDS;
        let phase = lap_elapsed / LAP_SECONDS;

        // Detect a lap rollover (elapsed wrapped back towards zero).
        if lap_elapsed < self.prev_lap_elapsed {
            // The lap that just ended took LAP_SECONDS plus a small jitter.
            let jitter_ms = (self.laps_completed as f64 * 0.7).sin() * 800.0;
            let lap_ms = LAP_SECONDS * 1_000.0 + jitter_ms;
            self.last_ms = Some(lap_ms);
            self.best_ms = Some(match self.best_ms {
                Some(b) => b.min(lap_ms),
                None => lap_ms,
            });
            self.laps_completed += 1;
        }
        self.prev_lap_elapsed = lap_elapsed;

        // Two "straights" per lap give two acceleration/braking cycles.
        let throttle_wave = (phase * std::f64::consts::TAU * 2.0).sin();
        let throttle = (0.5 + 0.5 * throttle_wave).clamp(0.0, 1.0);
        // Brake is the inverse, only meaningful on the trailing edge.
        let brake = (-throttle_wave).max(0.0).clamp(0.0, 1.0) * 0.9;
        let clutch = 0.0;

        let speed_ms = throttle * SPEED_MAX_MS;
        // RPM follows speed but resets per gear; approximate with a sawtooth.
        let gear = gear_for_speed(speed_ms);
        let rpm = RPM_IDLE + (RPM_MAX - RPM_IDLE) * throttle * gear_rpm_factor(gear);

        // Steering oscillates as the car negotiates corners.
        let steering_angle = (phase * std::f64::consts::TAU * 3.0).sin() * 0.45;

        // Fuel burns down linearly over a stint.
        let fuel_liters = (FUEL_CAPACITY - t * 0.02).clamp(0.0, FUEL_CAPACITY);

        let current_ms = lap_elapsed * 1_000.0;
        let delta_ms = self.best_ms.map(|best| {
            // Pretend the current pace is a hair off the best lap.
            let projected = current_ms / phase.max(1e-3);
            projected - best
        });

        // Tyre temps rise with use, fronts warmer than rears, with small
        // left/right asymmetry from the corner phase.
        let base_temp = 80.0 + 12.0 * throttle;
        let side = (phase * std::f64::consts::TAU).sin() * 4.0;
        let tyres = Tyres {
            temp_c: [
                base_temp + 6.0 + side,
                base_temp + 6.0 - side,
                base_temp + side,
                base_temp - side,
            ],
            // Pressures grow slightly with temperature.
            pressure_kpa: [
                165.0 + 0.1 * (base_temp + side),
                165.0 + 0.1 * (base_temp - side),
                160.0 + 0.1 * (base_temp + side),
                160.0 + 0.1 * (base_temp - side),
            ],
            wear_pct: Some([96.0, 95.0, 92.0, 90.0]),
            carcass_temp_c: Some([base_temp + 3.0, base_temp + 3.0, base_temp - 1.0, base_temp - 2.0]),
            brake_temp_c: Some([
                340.0 + brake * 360.0,
                345.0 + brake * 355.0,
                290.0 + brake * 240.0,
                295.0 + brake * 235.0,
            ]),
            optimal_temp_c: Some([90.0; 4]),
            front_compound: Some("Medium".to_string()),
            rear_compound: Some("Medium".to_string()),
        };

        let motor_state = if brake > 0.15 {
            HybridMotorState::Regen
        } else if throttle > 0.7 {
            HybridMotorState::Propulsion
        } else {
            HybridMotorState::Inactive
        };
        let endurance = Endurance {
            virtual_energy_pct: (82.0 - t * 0.03).clamp(0.0, 100.0),
            has_virtual_energy: Some(true),
            soc_pct: (58.0 + (phase * std::f64::consts::TAU).sin() * 14.0).clamp(0.0, 100.0),
            regen_kw: if brake > 0.15 { brake * 200.0 } else { 0.0 },
            motor_state,
            brake_bias_pct: 55.5,
            tc: 4,
            tc_max: 10,
            tc_slip: 3,
            tc_slip_max: 10,
            tc_cut: 2,
            tc_cut_max: 10,
            abs: 5,
            abs_max: 12,
            motor_map: 2,
            motor_map_max: 5,
            tc_active: throttle > 0.92 && side.abs() > 2.5,
            abs_active: brake > 0.75,
            speed_limiter_active: false,
            lap_invalidated: false,
            dent_severity: [0; 8],
            detached: false,
            overheating: false,
            track_limits_steps: 2,
            track_limits_per_penalty: 6,
            track_limits_per_point: 2,
            lift_and_coast_pct: if throttle < 0.35 && brake < 0.1 { 74 } else { 0 },
        };

        let weather = Weather {
            raining: 0.0,
            avg_wetness: 0.0,
            min_wetness: 0.0,
            max_wetness: 0.0,
            cloud_coverage: 2,
            track_grip_level: 3,
            track_temp_c: 31.0,
            air_temp_c: 22.0,
            wind_speed_ms: 3.4,
            yellow_flag_state: 0,
            sector_flags: [0, 0, 0],
        };

        let angle = phase * std::f64::consts::TAU;
        let wx = 420.0 * angle.cos() + 110.0 * (angle * 3.0).cos();
        let wz = 260.0 * angle.sin() + 75.0 * (angle * 2.0).sin();

        let (radar, field) = build_mock_multicar(phase, t, self.laps_completed as i32 + 1);

        Ok(Frame {
            source: Source::Mock,
            timestamp: epoch_ms(),
            speed_ms,
            rpm,
            rpm_max: Some(RPM_MAX),
            gear,
            throttle,
            brake,
            clutch,
            steering_angle,
            fuel_liters,
            fuel_per_lap_l: 2.6,
            session_remaining_sec: None,
            display_lap_dist_pct: None,
            lap_dist_pct: phase,
            lap: Lap {
                server_last_valid: None,
                timing_unavailable: false,
                current: self.laps_completed + 1,
                last_ms: self.last_ms,
                best_ms: self.best_ms,
                current_ms,
                delta_ms,
                estimated_lap_ms: Some(92_000.0),
            },
            position: 4,
            tyres,
            endurance: Some(endurance),
            world_pos: Some([wx, wz]),
            radar: Some(radar),
            field: Some(field),
            weather: Some(weather),
        })
    }
}

fn mock_track_pos(phase: f64) -> [f64; 2] {
    let angle = phase * std::f64::consts::TAU;
    let wx = 420.0 * angle.cos() + 110.0 * (angle * 3.0).cos();
    let wz = 260.0 * angle.sin() + 75.0 * (angle * 2.0).sin();
    [wx, wz]
}

type MockEntry<'a> = (i32, &'a str, &'a str, VehicleClass, f64, f64, i32, bool);

fn build_mock_multicar(phase: f64, t: f64, player_laps: i32) -> (Vec<NearbyCar>, Vec<StandingsCar>) {
    let entries: [MockEntry<'static>; 9] = [
        (10, "A. FUOCO", "Ferrari 499P", VehicleClass::Hypercar, 0.08, 0.0, 0, false),
        (11, "K. ESTRE", "Porsche 963", VehicleClass::Hypercar, 0.045, 2.8, 0, false),
        (12, "M. CONWAY", "Toyota GR010", VehicleClass::Hypercar, 0.014, 5.1, 0, false),
        (1, "YOU", "Ferrari 499P", VehicleClass::Hypercar, 0.0, 6.4, 0, true),
        (14, "S. BOURDAIS", "Cadillac V-Series.R", VehicleClass::Hypercar, -0.012, 7.6, 0, false),
        (20, "L. DELETRAZ", "Oreca 07", VehicleClass::Lmp2, 0.34, 24.5, 1, false),
        (21, "F. HABSBURG", "Oreca 07", VehicleClass::Lmp2, -0.025, 28.2, 1, false),
        (30, "V. ROSSI", "BMW M4 GT3", VehicleClass::Gt3, 0.008, 48.0, 2, false),
        (31, "R. LIETZ", "Porsche 911 GT3 R", VehicleClass::Gt3, -0.18, 52.4, 2, false),
    ];

    let mut hyp_p = 0u32;
    let mut p2_p = 0u32;
    let mut gt3_p = 0u32;
    let mut field = Vec::with_capacity(entries.len());

    for (idx, (id, driver, car, cls, d_off, gap, laps_down, is_player)) in entries.iter().enumerate() {
        let class_place = match cls {
            VehicleClass::Hypercar => {
                hyp_p += 1;
                hyp_p
            }
            VehicleClass::Lmp2 => {
                p2_p += 1;
                p2_p
            }
            _ => {
                gt3_p += 1;
                gt3_p
            }
        };
        let p = (phase + d_off).rem_euclid(1.0);
        field.push(StandingsCar {
            time_into_lap_s: None,
            estimated_lap_s: None,
            id: *id,
            place: (idx + 1) as u32,
            class_place,
            driver_name: (*driver).to_string(),
            car_name: (*car).to_string(),
            car_class: *cls,
            lap_dist_pct: p,
            total_laps: (player_laps - laps_down).max(1),
            gap_to_leader_s: *gap,
            laps_behind_leader: *laps_down,
            best_lap_ms: Some(match cls {
                VehicleClass::Hypercar => 204_800.0 + idx as f64 * 420.0,
                VehicleClass::Lmp2 => 214_200.0 + idx as f64 * 350.0,
                _ => 235_600.0 + idx as f64 * 510.0,
            }),
            last_lap_ms: Some(205_900.0 + idx as f64 * 450.0),
            in_pits: idx == 8,
            is_player: *is_player,
            world_pos: Some(mock_track_pos(p)),
        });
    }

    // Two nearby moving cars in the player's blind spot for smooth Radar preview
    let radar = vec![
        NearbyCar {
            id: 14,
            dx: 2.6 + (t * 0.7).sin() * 0.6,
            dz: (t * 0.55).sin() * 9.5,
            rel_yaw: (t * 0.7).cos() * 0.04,
            car_class: VehicleClass::Hypercar,
        },
        NearbyCar {
            id: 30,
            dx: -3.4 + (t * 0.4).cos() * 0.5,
            dz: 7.0 - (t * 0.45).sin() * 12.0,
            rel_yaw: 0.0,
            car_class: VehicleClass::Gt3,
        },
    ];

    (radar, field)
}

/// Map speed to a plausible gear (1..6).
fn gear_for_speed(speed_ms: f64) -> i32 {
    let kmh = speed_ms * 3.6;
    match kmh {
        k if k < 30.0 => 1,
        k if k < 70.0 => 2,
        k if k < 120.0 => 3,
        k if k < 170.0 => 4,
        k if k < 220.0 => 5,
        _ => 6,
    }
}

/// Per-gear RPM scaling so RPM looks like it resets on upshifts.
fn gear_rpm_factor(gear: i32) -> f64 {
    // Higher gears sit lower in the rev range for the same throttle.
    1.0 - (gear as f64 - 1.0) * 0.06
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn mock_source_produces_valid_session_and_frames() {
        let mut src = MockSource::new();
        let session = src.session().await.expect("mock session");
        assert_eq!(session.source, Source::Mock);
        assert!(!session.track_name.is_empty());

        let frame = src.next_frame().await.expect("mock frame");
        assert_eq!(frame.source, Source::Mock);
        assert!((0.0..=1.0).contains(&frame.throttle));
        assert!((0.0..=1.0).contains(&frame.brake));
        assert!((0.0..=1.0).contains(&frame.lap_dist_pct));
        assert!(frame.tyres.wear_pct.is_some());
        assert!(frame.endurance.is_some());
    }
}
