//! Synthetic telemetry source.
//!
//! [`MockSource`] generates smooth, plausible telemetry from sine waves so the
//! overlay can be developed on any platform (notably macOS, where no sim is
//! available). It simulates a car running laps around a fictional circuit.

use std::time::Instant;

use async_trait::async_trait;

use super::model::{Endurance, Frame, HybridMotorState, Lap, Session, SessionType, Source, Tyres};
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
            source: Source::Mock,
            track_name: "Mock International Circuit".to_string(),
            car_name: "Mock GT3".to_string(),
            session_type: SessionType::Practice,
            total_laps: None,
            track_temp_c: 31.0,
            air_temp_c: 22.0,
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
        };

        let angle = phase * std::f64::consts::TAU;
        let wx = 420.0 * angle.cos() + 110.0 * (angle * 3.0).cos();
        let wz = 260.0 * angle.sin() + 75.0 * (angle * 2.0).sin();

        Ok(Frame {
            source: Source::Mock,
            timestamp: epoch_ms(),
            speed_ms,
            rpm,
            gear,
            throttle,
            brake,
            clutch,
            steering_angle,
            fuel_liters,
            fuel_per_lap_l: 2.6,
            lap_dist_pct: phase,
            lap: Lap {
                current: self.laps_completed + 1,
                last_ms: self.last_ms,
                best_ms: self.best_ms,
                current_ms,
                delta_ms,
            },
            position: 1,
            tyres,
            endurance: Some(endurance),
            world_pos: Some([wx, wz]),
        })
    }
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
