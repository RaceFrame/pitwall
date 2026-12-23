//! Real-sim telemetry sources (iRacing, Assetto Corsa Competizione, and Le Mans Ultimate).
//!
//! These are gated to Windows because the underlying transports (iRacing SDK,
//! ACC shared memory, and LMU's native `LMU_Data` shared memory) only exist on
//! Windows. On non-Windows targets the constructors compile to stubs that
//! return [`Error::Unsupported`], so the crate (and the mock path) still builds
//! everywhere.

#[cfg(not(windows))]
mod imp {
    use crate::telemetry::model::Source;
    use crate::telemetry::{Error, Result, TelemetrySource};

    const UNSUPPORTED: &str = "sim telemetry is only supported on Windows";

    /// Connect to a real sim. Always fails off-Windows.
    pub async fn connect(_source: Source) -> Result<Box<dyn TelemetrySource>> {
        Err(Error::Unsupported(UNSUPPORTED.to_string()))
    }
}

#[cfg(windows)]
mod imp {
    use std::time::Duration;

    use async_trait::async_trait;

    use crate::telemetry::model::{
        Frame, Lap, Session, SessionType, Source, Tyres,
    };
    use crate::telemetry::{Error, Result, SourceEvent, TelemetrySource};

    /// Retry cadence while waiting for the sim to come online.
    const RETRY_DELAY: Duration = Duration::from_millis(250);

    /// Current epoch time in milliseconds.
    fn epoch_ms() -> f64 {
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs_f64() * 1_000.0)
            .unwrap_or_default()
    }

    /// An iRacing lap time of `0` (or negative) means "not set yet".
    fn opt_ms(secs: f32) -> Option<f64> {
        if secs > 0.0 {
            Some(secs as f64 * 1_000.0)
        } else {
            None
        }
    }

    /// Dispatch to the concrete sim source.
    pub async fn connect(source: Source) -> Result<Box<dyn TelemetrySource>> {
        match source {
            Source::Iracing => Ok(Box::new(IracingSource::connect().await?)),
            Source::Acc => Ok(Box::new(AccSource::connect().await?)),
            Source::Lmu => Ok(Box::new(crate::telemetry::lmu::LmuSource::connect().await?)),
            Source::Mock => {
                Err(Error::Unsupported("mock is not a sim source".to_string()))
            }
        }
    }

    // ------------------------------------------------------------------
    // iRacing
    // ------------------------------------------------------------------

    /// iRacing telemetry via the iRacing SDK (memory-mapped telemetry +
    /// session-info YAML).
    pub struct IracingSource {
        client: simetry::iracing::Client,
        // iRacing exposes no per-lap fuel channel, so we derive it: remember the
        // lap counter and the FuelLevel (litres) at the start of the current lap,
        // and diff when the lap advances.
        last_lap: u32,
        fuel_at_lap_start: Option<f64>,
        fuel_per_lap_l: f64,
    }

    impl IracingSource {
        async fn connect() -> Result<Self> {
            let client = simetry::iracing::Client::try_connect()
                .await
                .map_err(|e| Error::Connect(e.to_string()))?;
            Ok(IracingSource {
                client,
                last_lap: 0,
                fuel_at_lap_start: None,
                fuel_per_lap_l: 0.0,
            })
        }
    }

    #[async_trait]
    impl TelemetrySource for IracingSource {
        async fn session(&mut self) -> Option<Session> {
            // Pull one state so we can read the session-info YAML.
            let state = self.client.next_sim_state().await?;
            let info = state.session_info();

            let track_name = info["WeekendInfo"]["TrackDisplayName"]
                .as_str()
                .unwrap_or("Unknown Track")
                .to_string();
            let car_name = info["DriverInfo"]["Drivers"][0]["CarScreenName"]
                .as_str()
                .unwrap_or("Unknown Car")
                .to_string();

            // The active session metadata lives under SessionInfo.Sessions[n].
            let active_session = state
                .read_name::<i32>("SessionNum")
                .map(|n| &info["SessionInfo"]["Sessions"][n as usize]);
            let session_type = active_session
                .and_then(|s| s["SessionType"].as_str())
                .map(parse_session_type)
                .unwrap_or(SessionType::Unknown);
            let total_laps = active_session.and_then(|s| {
                let v = &s["SessionLaps"];
                let n = v
                    .as_i64()
                    .or_else(|| v.as_str().and_then(|raw| raw.trim().parse::<i64>().ok()))?;
                (1..100_000).contains(&n).then_some(n as u32)
            });
            let session_duration_sec = active_session.and_then(|s| {
                let v = &s["SessionTime"];
                let secs = v.as_f64().or_else(|| {
                    v.as_str().and_then(|raw| {
                        raw.trim()
                            .trim_end_matches("sec")
                            .trim()
                            .parse::<f64>()
                            .ok()
                    })
                })?;
                (secs.is_finite() && (60.0..=172_800.0).contains(&secs))
                    .then_some(secs.round() as u32)
            });

            // Ambient/track temps are live telemetry channels (°C).
            let track_temp_c = state.read_name::<f32>("TrackTempCrew").unwrap_or(0.0) as f64;
            let air_temp_c = state.read_name::<f32>("AirTemp").unwrap_or(0.0) as f64;

            Some(Session {
                game_version: None,
                source: Source::Iracing,
                track_name,
                car_name,
                session_type,
                total_laps,
                session_duration_sec,
                track_temp_c,
                air_temp_c,
                fuel_capacity_l: None,
            })
        }

        async fn next_event(&mut self) -> Result<SourceEvent> {
            let state = self.client.next_sim_state().await.ok_or(Error::Ended)?;
            let in_realtime = state.read_name::<bool>("IsOnTrackCar").unwrap_or(true);
            let frame = self.build_frame(&state);
            Ok(SourceEvent::Frame { frame, in_realtime })
        }

        async fn next_frame(&mut self) -> Result<Frame> {
            let state = self.client.next_sim_state().await.ok_or(Error::Ended)?;
            Ok(self.build_frame(&state))
        }
    }

    impl IracingSource {
        fn build_frame(&mut self, state: &simetry::iracing::SimState) -> Frame {

            let speed_ms = state.read_name::<f32>("Speed").unwrap_or(0.0) as f64;
            let rpm = state.read_name::<f32>("RPM").unwrap_or(0.0) as f64;
            let gear = state.read_name::<i32>("Gear").unwrap_or(0);
            let throttle = state.read_name::<f32>("Throttle").unwrap_or(0.0) as f64;
            let brake = state.read_name::<f32>("Brake").unwrap_or(0.0) as f64;
            let clutch = state.read_name::<f32>("Clutch").unwrap_or(0.0) as f64;
            // iRacing reports steering in radians, positive = left, so negate
            // to match our positive = right contract.
            let steering_angle =
                -(state.read_name::<f32>("SteeringWheelAngle").unwrap_or(0.0) as f64);
            let fuel_liters = state.read_name::<f32>("FuelLevel").unwrap_or(0.0) as f64;
            // Position around the lap, 0..1.
            let lap_dist_pct = state.read_name::<f32>("LapDistPct").unwrap_or(0.0) as f64;

            let last_ms = opt_ms(state.read_name::<f32>("LapLastLapTime").unwrap_or(0.0));
            let best_ms = opt_ms(state.read_name::<f32>("LapBestLapTime").unwrap_or(0.0));
            let current_ms =
                (state.read_name::<f32>("LapCurrentLapTime").unwrap_or(0.0) as f64) * 1_000.0;
            // LapDeltaToBestLap is in seconds; only meaningful with a best lap.
            let delta_ms = best_ms.map(|_| {
                state.read_name::<f32>("LapDeltaToBestLap").unwrap_or(0.0) as f64 * 1_000.0
            });
            let lap_current = state.read_name::<i32>("Lap").unwrap_or(1).max(1) as u32;

            // Derive litres-per-lap from the FuelLevel drop across a lap. When the
            // lap counter advances, the burn over the completed lap is the
            // difference since that lap began; a rise (refuel) is ignored. Holds
            // at 0 until the first full lap completes.
            match self.fuel_at_lap_start {
                None => self.fuel_at_lap_start = Some(fuel_liters),
                Some(start) if lap_current > self.last_lap => {
                    let used = start - fuel_liters;
                    if used > 0.0 {
                        self.fuel_per_lap_l = used;
                    }
                    self.fuel_at_lap_start = Some(fuel_liters);
                }
                _ => {}
            }
            self.last_lap = lap_current;
            let fuel_per_lap_l = self.fuel_per_lap_l;

            let position = state.read_name::<i32>("PlayerCarPosition").unwrap_or(1).max(1) as u32;

            // Tyre temps: iRacing exposes carcass temps per corner (L/M/R);
            // use the middle reading. Pressures are in kPa.
            let tyres = Tyres {
                temp_c: [
                    state.read_name::<f32>("LFtempCM").unwrap_or(0.0) as f64,
                    state.read_name::<f32>("RFtempCM").unwrap_or(0.0) as f64,
                    state.read_name::<f32>("LRtempCM").unwrap_or(0.0) as f64,
                    state.read_name::<f32>("RRtempCM").unwrap_or(0.0) as f64,
                ],
                pressure_kpa: [
                    state.read_name::<f32>("LFpress").unwrap_or(0.0) as f64,
                    state.read_name::<f32>("RFpress").unwrap_or(0.0) as f64,
                    state.read_name::<f32>("LRpress").unwrap_or(0.0) as f64,
                    state.read_name::<f32>("RRpress").unwrap_or(0.0) as f64,
                ],
                wear_pct: None,
                ..Default::default()
            };

            Frame {
                source: Source::Iracing,
                timestamp: epoch_ms(),
                speed_ms,
                rpm,
                rpm_max: None,
                gear,
                throttle,
                brake,
                clutch,
                steering_angle,
                fuel_liters,
                fuel_per_lap_l,
                session_remaining_sec: None,
                display_lap_dist_pct: None,
                lap_dist_pct,
                lap: Lap {
                    server_last_valid: None,
                timing_unavailable: false,
                    current: lap_current,
                    last_ms,
                    best_ms,
                    current_ms,
                    delta_ms,
                    estimated_lap_ms: None,
                },
                position,
                tyres,
                endurance: None,
                world_pos: None,
                radar: None,
                field: None,
                weather: None,
            }
        }
    }

    // ------------------------------------------------------------------
    // Assetto Corsa Competizione
    // ------------------------------------------------------------------

    /// ACC telemetry via the game's shared-memory pages
    /// (`Physics`, `Graphics`, `StaticData`).
    pub struct AccSource {
        client: simetry::assetto_corsa_competizione::Client,
    }

    impl AccSource {
        async fn connect() -> Result<Self> {
            let client =
                simetry::assetto_corsa_competizione::Client::connect(RETRY_DELAY).await;
            Ok(AccSource { client })
        }
    }

    #[async_trait]
    impl TelemetrySource for AccSource {
        async fn session(&mut self) -> Option<Session> {
            let state = self.client.next_sim_state().await?;
            let track = if state.static_data.track_configuration.is_empty() {
                state.static_data.track.clone()
            } else {
                format!(
                    "{} ({})",
                    state.static_data.track, state.static_data.track_configuration
                )
            };

            let acc_duration_s = state.graphics.session_time_left as f64 / 1_000.0;
            let session_duration_sec =
                (acc_duration_s.is_finite() && (60.0..=172_800.0).contains(&acc_duration_s))
                    .then_some(acc_duration_s.round() as u32);

            Some(Session {
                game_version: None,
                source: Source::Acc,
                track_name: track,
                car_name: state.static_data.car_model.clone(),
                session_type: acc_session_type(&state.graphics.session),
                total_laps: None,
                session_duration_sec,
                // ACC ambient temps live on the Physics page (°C).
                track_temp_c: state.physics.road_temperature as f64,
                air_temp_c: state.physics.air_temperature as f64,
                fuel_capacity_l: (state.static_data.max_fuel > 5.0)
                    .then_some(state.static_data.max_fuel as f64),
            })
        }

        async fn next_frame(&mut self) -> Result<Frame> {
            let state = self.client.next_sim_state().await.ok_or(Error::Ended)?;
            let physics = &state.physics;
            let graphics = &state.graphics;

            // ACC steering is normalized -1..1 (left..right) of full lock; the
            // shared memory doesn't expose the per-car rotation. Map to real
            // wheel radians like iRacing using a representative GT3 lock of
            // ~640° lock-to-lock (±320°), keeping positive = right.
            const ACC_HALF_LOCK_RAD: f64 = 320.0 * std::f64::consts::PI / 180.0;
            let steering_angle = physics.steer_angle as f64 * ACC_HALF_LOCK_RAD;

            let last_ms = acc_opt_ms(graphics.lap_timing.last.millis);
            let best_ms = acc_opt_ms(graphics.lap_timing.best.millis);
            let current_ms = graphics.lap_timing.current.millis.max(0) as f64;
            // `iDeltaLapTime` is already signed (positive = slower than best),
            // so pass it through as-is — don't re-derive the sign from
            // `is_delta_positive`, which doesn't reliably track it.
            let delta_ms = best_ms.map(|_| graphics.lap_timing.delta_lap.millis as f64);

            let tyres = Tyres {
                temp_c: [
                    physics.wheels.front_left.tyre_core_temperature as f64,
                    physics.wheels.front_right.tyre_core_temperature as f64,
                    physics.wheels.rear_left.tyre_core_temperature as f64,
                    physics.wheels.rear_right.tyre_core_temperature as f64,
                ],
                // ACC reports tyre pressure in psi; convert to kPa.
                pressure_kpa: [
                    physics.wheels.front_left.tyre_pressure as f64 * PSI_TO_KPA,
                    physics.wheels.front_right.tyre_pressure as f64 * PSI_TO_KPA,
                    physics.wheels.rear_left.tyre_pressure as f64 * PSI_TO_KPA,
                    physics.wheels.rear_right.tyre_pressure as f64 * PSI_TO_KPA,
                ],
                wear_pct: None,
                ..Default::default()
            };

            Ok(Frame {
                source: Source::Acc,
                timestamp: epoch_ms(),
                speed_ms: physics.speed_kmh as f64 / 3.6,
                rpm: physics.rpm as f64,
                rpm_max: None,
                gear: acc_gear(physics.gear),
                throttle: physics.gas as f64,
                brake: physics.brake as f64,
                clutch: physics.clutch as f64,
                steering_angle,
                fuel_liters: physics.fuel as f64,
                // ACC's running average of litres burned per lap.
                fuel_per_lap_l: graphics.fuel_used_per_lap as f64,
                session_remaining_sec: None,
                // Car position on the track spline, 0..1.
                display_lap_dist_pct: None,
                lap_dist_pct: graphics.normalized_car_position as f64,
                lap: Lap {
                server_last_valid: None,
                timing_unavailable: false,
                    current: (graphics.completed_laps.max(0) as u32) + 1,
                    last_ms,
                    best_ms,
                    current_ms,
                    delta_ms,
                    estimated_lap_ms: None,
                },
                position: graphics.position.max(1) as u32,
                tyres,
                endurance: None,
                world_pos: None,
                radar: None,
                field: None,
                weather: None,
            })
        }
    }

    const PSI_TO_KPA: f64 = 6.894_757_293_168_36;

    /// ACC encodes reverse as gear 0 and neutral as gear 1, then 1st = 2, etc.
    /// Re-map onto our contract (-1 = reverse, 0 = neutral, 1.. = forward).
    fn acc_gear(raw: i32) -> i32 {
        match raw {
            0 => -1,
            1 => 0,
            n => n - 1,
        }
    }

    /// ACC uses `i32::MAX` (and similar sentinels) for "no time".
    fn acc_opt_ms(millis: i32) -> Option<f64> {
        if millis > 0 && millis < i32::MAX {
            Some(millis as f64)
        } else {
            None
        }
    }

    fn acc_session_type(
        s: &simetry::assetto_corsa_competizione::SessionType,
    ) -> SessionType {
        use simetry::assetto_corsa_competizione::SessionType as S;
        match s {
            S::Practice => SessionType::Practice,
            S::Qualify => SessionType::Qualifying,
            S::Race => SessionType::Race,
            _ => SessionType::Unknown,
        }
    }

    fn parse_session_type(raw: &str) -> SessionType {
        let lower = raw.to_ascii_lowercase();
        if lower.contains("race") {
            SessionType::Race
        } else if lower.contains("qual") {
            SessionType::Qualifying
        } else if lower.contains("practice") || lower.contains("open") || lower.contains("test") {
            SessionType::Practice
        } else {
            SessionType::Unknown
        }
    }
}

pub use imp::connect;
