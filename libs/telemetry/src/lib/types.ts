/**
 * Canonical telemetry contract shared between the Rust core (via Tauri IPC),
 * the desktop overlay frontend, and web analysis views.
 *
 * This module is the single source of truth for the TypeScript shape of telemetry
 * data. The Rust side serialises matching structs with serde `camelCase`, so the
 * field names here MUST stay byte-for-byte identical to the emitted payloads.
 */

/** Identifies where a frame originated. `"mock"` is synthetic data for UI dev. */
export type SimSource = 'iracing' | 'acc' | 'lmu' | 'mock';

/** Live lifecycle state of the connected simulator. */
export type SimStatus = 'offline' | 'menu' | 'garage' | 'driving';

/** Lifecycle status notification pushed down the telemetry channel. */
export interface SimStatusFrame {
  source: SimSource;
  status: SimStatus;
}

/** The kind of on-track session currently running. */
export type SessionType = 'practice' | 'qualifying' | 'race' | 'unknown';

/**
 * A fixed-length 4-tuple of corner-indexed values, ordered
 * `[FL, FR, RL, RR]` (front-left, front-right, rear-left, rear-right).
 */
export type CornerValues = [number, number, number, number];

/** Corner indices into a {@link CornerValues} tuple. */
export const Corner = {
  FrontLeft: 0,
  FrontRight: 1,
  RearLeft: 2,
  RearRight: 3,
} as const;

/** Per-lap timing information for the current lap. */
export interface LapInfo {
  /** Current lap number (1-based). */
  current: number;
  /** Last completed lap time in milliseconds, or `null` if no lap finished yet. */
  lastMs: number | null;
  /** LMU multiplayer only. Fresh server time at the previous crossing. */
  serverLastValid?: boolean;
  /** Best lap time in milliseconds, or `null` if no valid lap set yet. */
  bestMs: number | null;
  /** Elapsed time on the current lap in milliseconds. */
  currentMs: number;
  /**
   * Delta versus the best lap in milliseconds.
   * Negative = ahead/faster, positive = behind/slower. `null` if no best yet.
   */
  deltaMs: number | null;
  timingUnavailable?: boolean;
  /** Sim-estimated lap time in milliseconds (e.g. LMU `mEstimatedLapTime`). */
  estimatedLapMs?: number | null;
}

/** Tyre state, with every reading corner-indexed as `[FL, FR, RL, RR]`. */
export interface TyreInfo {
  /** Tyre surface temperature in degrees Celsius. */
  tempC: CornerValues;
  /** Tyre pressure in kilopascals. */
  pressureKpa: CornerValues;
  /** Remaining tyre life in percent `0..100` (100 = fresh), when reported. */
  wearPct?: CornerValues;
  /** Inner carcass temperatures in °C `[FL, FR, RL, RR]`. */
  carcassTempC?: CornerValues;
  /** Brake disc temperatures in °C `[FL, FR, RL, RR]`. */
  brakeTempC?: CornerValues;
  /** Optimal operating temperature in °C `[FL, FR, RL, RR]`. */
  optimalTempC?: CornerValues;
  /** Front tyre compound label (e.g. `"Soft"`, `"Medium"`, `"Hard"`, `"Wet"`). */
  frontCompound?: string;
  /** Rear tyre compound label. */
  rearCompound?: string;
}

/** Hybrid electric boost motor mode. */
export type HybridMotorState = 'unavailable' | 'inactive' | 'propulsion' | 'regen';

/** Endurance / LMU-specific energy, hybrid, and electronics channels. */
export interface EnduranceInfo {
  /** Virtual energy remaining in percent `0..100`. */
  virtualEnergyPct: number;
  /** Whether this car/class actually uses Virtual Energy (`false` for LMP2/LMP3/GTE). */
  hasVirtualEnergy?: boolean;
  /** Hybrid battery state of charge in percent `0..100`. */
  socPct: number;
  /** Hybrid motor regeneration power in kW (or deployment when negative). */
  regenKw: number;
  /** Current electric boost motor operating mode. */
  motorState: HybridMotorState;
  /** Front brake bias percentage `0..100`. */
  brakeBiasPct: number;
  /** Traction control level and max steps. */
  tc: number;
  tcMax: number;
  /** Traction control slip level and max steps. */
  tcSlip: number;
  tcSlipMax: number;
  /** Traction control power-cut level and max steps. */
  tcCut: number;
  tcCutMax: number;
  /** ABS level and max steps. */
  abs: number;
  absMax: number;
  /** Hybrid / engine motor map level and max steps. */
  motorMap: number;
  motorMapMax: number;
  /** Whether TC is actively intervening. */
  tcActive: boolean;
  /** Whether ABS is actively intervening. */
  absActive: boolean;
  /** Whether pit speed limiter is active. */
  speedLimiterActive: boolean;
  /** Whether the current lap has been invalidated. */
  lapInvalidated: boolean;
  /** 8-zone body damage severity (`0` = clean, `1` = minor, `2` = heavy). */
  dentSeverity?: number[];
  /** Whether any wheel/wing part has detached. */
  detached?: boolean;
  /** Whether the engine is overheating. */
  overheating?: boolean;
  /** LMU accumulated track-limit steps. */
  trackLimitsSteps?: number;
  /** LMU steps required to trigger a track-limits penalty. */
  trackLimitsPerPenalty?: number;
  /** LMU steps per track-limit point (typically 2). */
  trackLimitsPerPoint?: number;
  /** LMU lift-and-coast guidance progress (`0..100`). */
  liftAndCoastPct?: number;
}

/** Live weather, track wetness, grip, and flag status (LMU `LmuScoringInfo`). */
export interface WeatherInfo {
  /** Rain intensity `0..1`. */
  raining: number;
  /** Average racing-line wetness `0..1`. */
  avgWetness: number;
  minWetness: number;
  maxWetness: number;
  /** LMU sky/cloud condition enum (`0..=10`), or legacy cloud percentage. */
  cloudCoverage: number;
  /** LMU track grip enum. */
  trackGripLevel: number;
  trackTempC: number;
  airTempC: number;
  /** Wind speed in m/s. */
  windSpeedMs: number;
  /** Global yellow / FCY state (`0` = clear, `>0` = yellow/FCY). */
  yellowFlagState: number;
  /** Per-sector flag states `[S1, S2, S3]` (`1` = yellow). */
  sectorFlags: [number, number, number];
}

/** Normalized racing class for multiclass overlays (LMU / iRacing / ACC). */
export type VehicleClass = 'hypercar' | 'lmp2' | 'lmp3' | 'gt3' | 'gte' | 'other';

/** Nearby rival car projected into the player car's local horizontal frame (360° Radar). */
export interface NearbyCar {
  id: number;
  /** Lateral offset in metres (negative = left, positive = right). */
  dx: number;
  /** Longitudinal offset in metres (positive = ahead, negative = behind). */
  dz: number;
  /** Relative yaw heading in radians (0 = aligned with player). */
  relYaw: number;
  carClass: VehicleClass;
}

/** One vehicle entry in the live multiclass field (Relative, Standings & Track Map). */
export interface StandingsCar {
  timeIntoLapS?: number;
  estimatedLapS?: number;
  id: number;
  /** Overall race position (1-based). */
  place: number;
  /** Position within the car's own class (1-based). */
  classPlace: number;
  driverName: string;
  carName: string;
  carClass: VehicleClass;
  /** Normalized track position `0..1`. */
  lapDistPct: number;
  totalLaps: number;
  /** Gap to overall leader in seconds (`0` for leader). */
  gapToLeaderS: number;
  lapsBehindLeader: number;
  bestLapMs?: number | null;
  lastLapMs?: number | null;
  inPits: boolean;
  isPlayer: boolean;
  worldPos?: [number, number];
}

/**
 * A single sampled telemetry frame.
 *
 * Emitted by the Rust core on the `"telemetry"` Tauri event at the sim's tick
 * rate (typically 60 Hz). All quantities are SI / metric unless noted.
 */
export interface TelemetryFrame {
  /** Optional high-rate lap position for the ghost and braking HUD. */
  displayLapDistPct?: number;
  /** Origin of this frame. */
  source: SimSource;
  /** Sample time as epoch milliseconds. */
  timestamp: number;
  /** Vehicle speed in metres per second. */
  speedMs: number;
  /** Engine speed in revolutions per minute. */
  rpm: number;
  /** Car's true redline / max engine RPM when reported by the sim. */
  rpmMax?: number;
  /** Selected gear: `-1` = reverse, `0` = neutral, `1..n` = forward gears. */
  gear: number;
  /** Throttle input, normalised `0..1`. */
  throttle: number;
  /** Brake input, normalised `0..1`. */
  brake: number;
  /** Clutch input, normalised `0..1` (`1` = fully engaged/pressed). */
  clutch: number;
  /** Steering angle in radians; negative = left, positive = right. */
  steeringAngle: number;
  /** Remaining fuel in litres. */
  fuelLiters: number;
  /** Average fuel burned per lap in litres (for strategy / laps-remaining). */
  fuelPerLapL: number;
  /** Whole seconds remaining on the simulator's live session clock. */
  sessionRemainingSec?: number;
  /** Position around the lap, normalised `0..1` (0 = start/finish line). */
  lapDistPct: number;
  /** Lap counter and timing. */
  lap: LapInfo;
  /** Race position (1-based). */
  position: number;
  /** Tyre temperatures and pressures. */
  tyres: TyreInfo;
  /** Endurance / hybrid / electronics telemetry (populated natively by LMU). */
  endurance?: EnduranceInfo;
  /** Horizontal world position `[x, z]` in metres for real circuit track maps. */
  worldPos?: [number, number];
  /** Nearby rival cars within ~28m in the player's local frame (360° Radar). */
  radar?: NearbyCar[];
  /** Live multiclass field for Relative, Standings & Live Track Map. */
  field?: StandingsCar[];
  /** Live weather, wetness & track flags (populated natively by LMU). */
  weather?: WeatherInfo;
}

/**
 * Static (or slowly-changing) session metadata.
 *
 * Emitted by the Rust core on the `"session"` Tauri event, typically once per
 * session and whenever the track/car/session type changes.
 */
export interface SessionFrame {
  gameVersion?: number;
  /** Origin of this frame. */
  source: SimSource;
  /** Human-readable track name. */
  trackName: string;
  /** Human-readable car name. */
  carName: string;
  /** Session type. */
  sessionType: SessionType;
  /** Total race laps, or `null` for a timed session. */
  totalLaps: number | null;
  /** Scheduled session duration in seconds for timed sessions, when reported by the sim. */
  sessionDurationSec?: number;
  /** Track surface temperature in degrees Celsius. */
  trackTempC: number;
  /** Ambient air temperature in degrees Celsius. */
  airTempC: number;
  /** Car's maximum fuel tank capacity in litres, when reported by the sim. */
  fuelCapacityL?: number;
}

/**
 * Build a zeroed {@link TelemetryFrame} for the given source.
 *
 * Useful as an initial store value and as a safe fallback before the first real
 * frame arrives. `timestamp` is the only non-zero numeric field; it is stamped
 * with `Date.now()` so consumers can reason about frame age immediately.
 */
export function emptyFrame(source: SimSource): TelemetryFrame {
  return {
    source,
    timestamp: Date.now(),
    speedMs: 0,
    rpm: 0,
    gear: 0,
    throttle: 0,
    brake: 0,
    clutch: 0,
    steeringAngle: 0,
    fuelLiters: 0,
    fuelPerLapL: 0,
    lapDistPct: 0,
    lap: {
      current: 1,
      lastMs: null,
      bestMs: null,
      currentMs: 0,
      deltaMs: null,
    },
    position: 0,
    tyres: {
      tempC: [0, 0, 0, 0],
      pressureKpa: [0, 0, 0, 0],
    },
  };
}
