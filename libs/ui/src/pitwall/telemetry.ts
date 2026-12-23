/* ============================================================
   PITWALL — shared telemetry simulator (single rAF loop) + hook.

   This is the prototype's live-data source: one simulator drives every
   widget. It produces a rich, design-specific snapshot ({@link SimState})
   that is a superset of the canonical `@pitwall/telemetry` TelemetryFrame.

   Wiring this to the real Rust feed (Tauri "telemetry" events → SimState)
   is a follow-up; for UI development and the browser fallback the simulator
   stands alone, exactly like the design prototype.
   ============================================================ */
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { NearbyCar, SessionType, StandingsCar, WeatherInfo } from '@pitwall/telemetry';

/** Rich telemetry snapshot consumed by the PITWALL widgets. */
export interface SimState {
  /** Seconds since the simulator started. */
  t: number;
  /** Current lap number. */
  lap: number;
  /** Position around the lap, normalised `0..1`. */
  lapPhase: number;
  /** Elapsed time on the current lap, seconds. */
  lapTime: number;
  /** Speed in km/h. */
  speed: number;
  /** Engine speed, rpm. */
  rpm: number;
  /** Redline / max engine rpm for shift-light LEDs. */
  rpmMax?: number;
  /** Selected gear (-1 = R, 0 = N, 1..n). */
  gear: number;
  /** Throttle `0..1`. */
  throttle: number;
  /** Brake `0..1`. */
  brake: number;
  /** Clutch `0..1`. */
  clutch?: number;
  /** Steering, roughly `-1..1`. */
  steer: number;
  /** Actual steering wheel rotation in degrees (negative = left, positive = right). */
  steerDeg?: number;
  /** Tyre surface temps °C, `[FL, FR, RL, RR]`. */
  tires: number[];
  /** LMU dashboard estimate, absent when either raw temperature is missing. */
  tireEstimateC?: (number | null)[];
  tirePressureKpa?: readonly number[];
  tireOptimal?: readonly number[];
  /** Tyre pressures (psi), `[FL, FR, RL, RR]`. */
  tirePress: number[];
  /** Tyre wear %, `[FL, FR, RL, RR]`. */
  tireWear: number[];
  /** Tyre inner carcass temps °C, `[FL, FR, RL, RR]`. */
  tireCarcass?: number[];
  /** Brake disc temps °C, `[FL, FR, RL, RR]`. */
  brakeTemps?: number[];
  /** Front & rear tyre compound labels. */
  frontCompound?: string;
  rearCompound?: string;
  /** 8-zone damage severity (`0..2`), detached & overheat alerts. */
  dentSeverity?: number[];
  detached?: boolean;
  overheating?: boolean;
  /** LMU track limits & lift-and-coast guidance. */
  trackLimitsSteps?: number;
  trackLimitsPerPenalty?: number;
  trackLimitsPerPoint?: number;
  liftAndCoastPct?: number;
  /** Live weather, wetness & sector flags. */
  weather?: WeatherInfo;
  /** Fuel remaining, litres. */
  fuel: number;
  fuelCapacity?: number;
  /** Fuel burn per lap, litres. */
  fuelPerLap: number;
  /** Estimated laps of fuel left. */
  lapsLeft: number;
  /** Delta vs best lap, seconds (negative = faster). */
  delta: number;
  /** Whether a live delta vs a valid personal best is currently available. */
  hasDelta?: boolean;
  timingUnavailable?: boolean;
  /** Sim-estimated lap time in seconds (e.g. LMU `mEstimatedLapTime`). */
  estimatedLapS?: number;
  /** Active session category (`practice` | `qualifying` | `race` | `unknown`). */
  sessionType?: SessionType;
  sessionRemainingSec?: number;
  /** Active circuit name (used to reset dynamic track map outlines on track change). */
  trackName?: string;
  /** Last completed lap, seconds. */
  lastLap: number;
  /** Best lap, seconds. */
  bestLap: number;
  /** Track temperature °C. */
  trackTemp: number;
  /** Air temperature °C. */
  airTemp: number;
  /** Virtual energy remaining `0..100` (LMU / WEC). */
  virtualEnergyPct: number;
  /** Whether this car/class actually uses Virtual Energy. */
  hasVirtualEnergy?: boolean;
  /** Hybrid battery state of charge `0..100`. */
  socPct: number;
  /** Hybrid regen power in kW. */
  regenKw: number;
  /** Electric motor operating mode. */
  motorState: 'unavailable' | 'inactive' | 'propulsion' | 'regen';
  /** Front brake bias percentage `0..100`. */
  brakeBiasPct: number;
  /** Whether brake bias is actively reported by the sim. */
  hasBrakeBias?: boolean;
  /** Electronics levels (TC, TC Slip, TC Cut, ABS, Motor Map) and max steps (`0` = unavailable). */
  tc: number;
  tcMax?: number;
  tcSlip: number;
  tcSlipMax?: number;
  tcCut: number;
  tcCutMax?: number;
  abs: number;
  absMax?: number;
  motorMap: number;
  motorMapMax?: number;
  /** Live intervention flags. */
  tcActive: boolean;
  absActive: boolean;
  /** Pit limiter & current lap invalidation flags (optional). */
  speedLimiterActive?: boolean;
  lapInvalidated?: boolean;
  /** World horizontal position `[x, z]` in metres (optional). */
  worldPos?: [number, number];
  /** Nearby rival cars within ~28m in the player's local frame (360° Radar). */
  radar?: NearbyCar[];
  /** Live multiclass field for Relative, Standings & Live Track Map. */
  field?: StandingsCar[];
}

type Subscriber = (state: SimState) => void;

const Telemetry = (() => {
  let subs: Subscriber[] = [];
  const state: SimState = {
    t: 0,
    lap: 14,
    lapPhase: 0,
    lapTime: 0,
    speed: 0,
    rpm: 0,
    rpmMax: 8400,
    gear: 3,
    throttle: 0,
    brake: 0,
    clutch: 0,
    steer: 0,
    tires: [88, 91, 96, 99], // FL FR RL RR temps °C
    tirePress: [27.2, 27.4, 26.9, 27.1],
    tireWear: [96, 95, 92, 90],
    tireCarcass: [84, 86, 91, 93],
    brakeTemps: [410, 420, 340, 345],
    frontCompound: 'Medium',
    rearCompound: 'Medium',
    dentSeverity: [0, 0, 0, 0, 0, 0, 0, 0],
    detached: false,
    overheating: false,
    trackLimitsSteps: 3,
    trackLimitsPerPenalty: 6,
    trackLimitsPerPoint: 2,
    liftAndCoastPct: 0,
    weather: {
      raining: 0,
      avgWetness: 0.04,
      minWetness: 0,
      maxWetness: 0.08,
      cloudCoverage: 2,
      trackGripLevel: 3,
      trackTempC: 31,
      airTempC: 22,
      windSpeedMs: 3.6,
      yellowFlagState: 0,
      sectorFlags: [0, 0, 0],
    },
    fuel: 38.4,
    fuelCapacity: 60,
    fuelPerLap: 2.62,
    lapsLeft: 21,
    delta: -0.18,
    hasDelta: true,
    estimatedLapS: 92,
    sessionType: 'race',
    lastLap: 92.842,
    bestLap: 91.205,
    trackTemp: 31,
    airTemp: 22,
    virtualEnergyPct: 78.4,
    hasVirtualEnergy: true,
    socPct: 64.0,
    regenKw: 0,
    motorState: 'propulsion',
    brakeBiasPct: 55.5,
    hasBrakeBias: true,
    tc: 4,
    tcMax: 10,
    tcSlip: 3,
    tcSlipMax: 10,
    tcCut: 2,
    tcCutMax: 10,
    abs: 5,
    absMax: 12,
    motorMap: 2,
    motorMapMax: 5,
    tcActive: false,
    absActive: false,
    speedLimiterActive: false,
    lapInvalidated: false,
    worldPos: undefined,
    radar: [],
    field: [],
  };

  // corner profile around the lap (phase 0..1): 1 = full straight, 0 = tight corner
  function speedProfile(p: number): number {
    const corners: [number, number, number][] = [
      [0.08, 0.05, 0.35],
      [0.22, 0.04, 0.55],
      [0.34, 0.06, 0.25],
      [0.5, 0.05, 0.6],
      [0.63, 0.04, 0.3],
      [0.78, 0.07, 0.5],
      [0.9, 0.04, 0.4],
    ];
    let s = 1;
    for (const [c, w, depth] of corners) {
      const d = Math.min(Math.abs(p - c), Math.abs(p - c - 1), Math.abs(p - c + 1));
      s -= depth * Math.exp(-(d * d) / (2 * w * w));
    }
    return Math.max(0.12, s);
  }

  let last = typeof performance !== 'undefined' ? performance.now() : 0;
  let rafId: number | null = null;
  function tick(now: number) {
    if (subs.length === 0) {
      rafId = null;
      return;
    }
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1 || dt < 0) dt = 0.016;
    state.t += dt;
    const prevPhase = state.lapPhase;
    state.lapPhase = (state.lapPhase + dt / 30) % 1;
    if (state.lapPhase < prevPhase) {
      state.lap += 1;
      state.lastLap = 91 + Math.random() * 2.4;
      state.fuel = Math.max(0, state.fuel - state.fuelPerLap);
      state.lapsLeft = Math.floor(state.fuel / state.fuelPerLap);
    }
    const p = state.lapPhase;
    const sp = speedProfile(p);
    const targetSpeed = 70 + sp * 218; // km/h
    state.speed += (targetSpeed - state.speed) * Math.min(1, dt * 3.5);
    // throttle / brake from speed gradient
    const ahead = speedProfile((p + 0.012) % 1);
    const grad = ahead - sp;
    let thr: number;
    let brk: number;
    if (grad < -0.02) {
      brk = Math.min(1, -grad * 9);
      thr = 0;
    } else {
      thr = Math.min(1, 0.45 + sp * 0.6);
      brk = 0;
    }
    state.throttle += (thr - state.throttle) * Math.min(1, dt * 8);
    state.brake += (brk - state.brake) * Math.min(1, dt * 10);
    // steering ~ inverse of speed profile with sign wobble
    const corner = 1 - sp;
    state.steer = corner * Math.sin(p * 28) * 0.9;
    // gear + rpm
    state.speed = Math.max(0, state.speed);
    state.gear = Math.max(1, Math.min(6, Math.floor(state.speed / 48) + 1));
    const gearSpan = 48;
    state.rpm = 3200 + ((state.speed % gearSpan) / gearSpan) * 4600 + state.throttle * 600;
    state.rpm = Math.min(8200, state.rpm);
    // tires heat with load
    const load = corner * (state.brake + state.throttle * 0.4);
    const base = [86, 89, 94, 97];
    for (let i = 0; i < 4; i++) {
      const target = base[i] + load * 22 + (i % 2 === (state.steer > 0 ? 1 : 0) ? 6 : 0);
      state.tires[i] += (target - state.tires[i]) * Math.min(1, dt * 1.2);
    }
    state.tireCarcass = state.tires.map((v) => v - 4);
    const frontBrake = 320 + state.brake * 410;
    const rearBrake = 260 + state.brake * 280;
    const prevBrk = state.brakeTemps ?? [360, 360, 300, 300];
    state.brakeTemps = [
      prevBrk[0] + (frontBrake - prevBrk[0]) * Math.min(1, dt * 3.5),
      prevBrk[1] + (frontBrake + 8 - prevBrk[1]) * Math.min(1, dt * 3.5),
      prevBrk[2] + (rearBrake - prevBrk[2]) * Math.min(1, dt * 3.5),
      prevBrk[3] + (rearBrake + 5 - prevBrk[3]) * Math.min(1, dt * 3.5),
    ];
    state.liftAndCoastPct =
      state.throttle < 0.35 && state.brake < 0.08 ? Math.round(55 + Math.sin(state.t * 2) * 30) : 0;
    state.lapTime = p * 92.0;
    // delta wanders
    state.delta += (Math.sin(state.t * 0.7) * 0.25 - state.delta) * dt * 0.8 + (Math.random() - 0.5) * dt * 0.04;
    // endurance energy / hybrid simulation
    state.virtualEnergyPct = Math.max(0, 82 - (state.t * 0.04) % 40);
    if (state.brake > 0.15) {
      state.motorState = 'regen';
      state.regenKw = state.brake * 210;
      state.socPct = Math.min(100, state.socPct + dt * 4.5 * state.brake);
    } else if (state.throttle > 0.75) {
      state.motorState = 'propulsion';
      state.regenKw = 0;
      state.socPct = Math.max(12, state.socPct - dt * 2.2 * state.throttle);
    } else {
      state.motorState = 'inactive';
      state.regenKw = 0;
    }
    state.tcActive = state.throttle > 0.9 && Math.abs(state.steer) > 0.35;
    state.absActive = state.brake > 0.72;

    // Synthetic multiclass endurance field + radar targets for live previews
    const simPos = (ph: number): [number, number] => {
      const a = ph * Math.PI * 2;
      return [420 * Math.cos(a) + 110 * Math.cos(a * 3), 260 * Math.sin(a) + 75 * Math.sin(a * 2)];
    };
    state.worldPos = simPos(p);
    const mockFieldSpecs: Array<{
      id: number;
      driverName: string;
      carName: string;
      carClass: StandingsCar['carClass'];
      classPlace: number;
      dOff: number;
      gapToLeaderS: number;
      lapsBehindLeader: number;
      bestLapMs: number;
      inPits?: boolean;
      isPlayer?: boolean;
    }> = [
      { id: 10, driverName: 'A. FUOCO', carName: 'Ferrari 499P', carClass: 'hypercar', classPlace: 1, dOff: 0.085, gapToLeaderS: 0, lapsBehindLeader: 0, bestLapMs: 204810 },
      { id: 11, driverName: 'K. ESTRE', carName: 'Porsche 963', carClass: 'hypercar', classPlace: 2, dOff: 0.042, gapToLeaderS: 2.9, lapsBehindLeader: 0, bestLapMs: 205190 },
      { id: 12, driverName: 'M. CONWAY', carName: 'Toyota GR010', carClass: 'hypercar', classPlace: 3, dOff: 0.015, gapToLeaderS: 5.4, lapsBehindLeader: 0, bestLapMs: 205640 },
      { id: 1, driverName: 'YOU', carName: 'Ferrari 499P', carClass: 'hypercar', classPlace: 4, dOff: 0, gapToLeaderS: 6.8, lapsBehindLeader: 0, bestLapMs: 205890, isPlayer: true },
      { id: 14, driverName: 'S. BOURDAIS', carName: 'Cadillac V-Series.R', carClass: 'hypercar', classPlace: 5, dOff: -0.013, gapToLeaderS: 8.1, lapsBehindLeader: 0, bestLapMs: 206120 },
      { id: 20, driverName: 'L. DELETRAZ', carName: 'Oreca 07', carClass: 'lmp2', classPlace: 1, dOff: 0.31, gapToLeaderS: 24.2, lapsBehindLeader: 1, bestLapMs: 214320 },
      { id: 21, driverName: 'F. HABSBURG', carName: 'Oreca 07', carClass: 'lmp2', classPlace: 2, dOff: -0.028, gapToLeaderS: 28.9, lapsBehindLeader: 1, bestLapMs: 215080 },
      { id: 30, driverName: 'V. ROSSI', carName: 'BMW M4 GT3', carClass: 'gt3', classPlace: 1, dOff: 0.008, gapToLeaderS: 48.6, lapsBehindLeader: 2, bestLapMs: 235410 },
      { id: 31, driverName: 'R. LIETZ', carName: 'Porsche 911 GT3 R', carClass: 'gt3', classPlace: 2, dOff: -0.22, gapToLeaderS: 53.1, lapsBehindLeader: 2, bestLapMs: 236150, inPits: true },
    ];
    state.field = mockFieldSpecs.map((f, idx) => {
      const ph = ((p + f.dOff) % 1 + 1) % 1;
      return {
        id: f.id,
        place: idx + 1,
        classPlace: f.classPlace,
        driverName: f.driverName,
        carName: f.carName,
        carClass: f.carClass,
        lapDistPct: ph,
        totalLaps: Math.max(1, state.lap - f.lapsBehindLeader),
        gapToLeaderS: f.gapToLeaderS,
        lapsBehindLeader: f.lapsBehindLeader,
        bestLapMs: f.bestLapMs,
        lastLapMs: f.bestLapMs + 420,
        inPits: Boolean(f.inPits),
        isPlayer: Boolean(f.isPlayer),
        worldPos: simPos(ph),
      };
    });
    state.radar = [
      {
        id: 14,
        dx: 2.5 + Math.sin(state.t * 0.7) * 0.7,
        dz: Math.sin(state.t * 0.55) * 9.5,
        relYaw: Math.cos(state.t * 0.7) * 0.04,
        carClass: 'hypercar',
      },
      {
        id: 30,
        dx: -3.5 + Math.cos(state.t * 0.45) * 0.6,
        dz: 6.5 - Math.sin(state.t * 0.4) * 11.0,
        relYaw: 0,
        carClass: 'gt3',
      },
    ];

    subs.forEach((fn) => fn(state));
    rafId = subs.length > 0 ? requestAnimationFrame(tick) : null;
  }

  return {
    subscribe(fn: Subscriber) {
      subs.push(fn);
      // Lazy start: only spin the fallback simulator when someone is listening.
      if (rafId === null && typeof requestAnimationFrame !== 'undefined') {
        last = typeof performance !== 'undefined' ? performance.now() : 0;
        rafId = requestAnimationFrame(tick);
      }
      return () => {
        subs = subs.filter((x) => x !== fn);
        if (subs.length === 0 && rafId !== null) {
          if (typeof cancelAnimationFrame !== 'undefined') {
            cancelAnimationFrame(rafId);
          }
          rafId = null;
        }
      };
    },
    get() {
      return state;
    },
  };
})();

/**
 * High-frequency subscribable telemetry feed. Passing a `TelemetryFeed` to
 * {@link TelemetryProvider} lets each widget subscribe at its own cadence (or
 * drive a 60/120 Hz canvas directly) without re-rendering the entire React tree.
 */
export interface TelemetryFeed {
  /** Return the latest telemetry snapshot synchronously. */
  get(): SimState;
  /** Subscribe to incoming snapshots; returns an unsubscribe callback. */
  subscribe(fn: (state: SimState) => void): () => void;
}

function isTelemetryFeed(value: SimState | TelemetryFeed | null): value is TelemetryFeed {
  return (
    value !== null &&
    typeof (value as TelemetryFeed).subscribe === 'function' &&
    typeof (value as TelemetryFeed).get === 'function'
  );
}

/**
 * Optional external telemetry source. When a {@link TelemetryProvider} supplies
 * a {@link TelemetryFeed} (recommended) or a plain `SimState` snapshot, widgets
 * read it; otherwise they fall back to the built-in simulator (used by library
 * previews, the web app, and tests).
 */
const SimStateContext = createContext<SimState | TelemetryFeed | null>(null);

/** Feed widgets an external telemetry feed or snapshot (e.g. mapped from the Rust core). */
export const TelemetryProvider = SimStateContext.Provider;

/**
 * Access the active {@link TelemetryFeed} directly (for rAF/canvas widgets that
 * want every incoming telemetry sample with zero React re-renders).
 */
export function useTelemetryFeed(): TelemetryFeed {
  const provided = useContext(SimStateContext);
  const providedFeed = isTelemetryFeed(provided) ? provided : null;
  const providedSnapshot: SimState | null =
    provided !== null && !isTelemetryFeed(provided) ? provided : null;

  // Lightweight adapter when a caller passes a plain SimState value to TelemetryProvider.
  const snapRef = useRef<SimState>(providedSnapshot ?? Telemetry.get());
  const subsRef = useRef<Set<Subscriber>>(new Set());
  const adapterRef = useRef<TelemetryFeed | null>(null);
  if (!adapterRef.current) {
    adapterRef.current = {
      get: () => snapRef.current,
      subscribe: (fn: Subscriber) => {
        subsRef.current.add(fn);
        return () => {
          subsRef.current.delete(fn);
        };
      },
    };
  }

  if (providedSnapshot !== null) {
    snapRef.current = providedSnapshot;
  }

  useEffect(() => {
    if (providedSnapshot === null) return;
    snapRef.current = providedSnapshot;
    subsRef.current.forEach((fn) => fn(providedSnapshot));
  }, [providedSnapshot]);

  if (providedFeed !== null) return providedFeed;
  if (providedSnapshot !== null) return adapterRef.current;
  return Telemetry;
}

/**
 * Latest telemetry snapshot, throttled to `fps` per widget.
 *
 * - If wrapped in a {@link TelemetryProvider} with a {@link TelemetryFeed},
 *   subscribes directly and re-renders only this widget at most `fps` times/sec
 *   (with leading + trailing delivery so final values are never dropped).
 * - If wrapped with a plain `SimState` snapshot, returns it directly.
 * - Otherwise subscribes to the built-in lazy simulator at `fps`.
 */
export function useTelemetry(fps = 18): SimState {
  const provided = useContext(SimStateContext);
  const providedFeed = isTelemetryFeed(provided) ? provided : null;
  const providedSnapshot: SimState | null =
    provided !== null && !isTelemetryFeed(provided) ? provided : null;
  const isSnapshot = providedSnapshot !== null;
  const feed: TelemetryFeed = providedFeed ?? Telemetry;

  const [, force] = useState(0);
  const lastRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (isSnapshot) return;
    // Coalesce bursts of IPC frames into a single paint for fast instruments.
    // Avoid a second interval timer racing the sim's own 60 Hz clock.
    if (fps >= 60 && typeof requestAnimationFrame === 'function') {
      let scheduled: number | null = null;
      const unsub = feed.subscribe(() => {
        if (scheduled !== null) return;
        scheduled = requestAnimationFrame(() => {
          scheduled = null;
          force(n => n + 1);
        });
      });
      return () => {
        unsub();
        if (scheduled !== null) cancelAnimationFrame(scheduled);
      };
    }
    lastRef.current = typeof performance !== 'undefined' ? performance.now() : 0;

    const intervalMs = 1000 / Math.max(1, fps);
    // Small tolerance avoids 60 Hz → 30 Hz beat-frequency frame drops (e.g. 33.1ms vs 33.33ms).
    const toleranceMs = Math.min(2, intervalMs * 0.1);

    const flush = () => {
      timerRef.current = null;
      lastRef.current = typeof performance !== 'undefined' ? performance.now() : 0;
      force((n) => n + 1);
    };

    const unsub = feed.subscribe(() => {
      const now = typeof performance !== 'undefined' ? performance.now() : 0;
      const elapsed = now - lastRef.current;
      if (elapsed >= intervalMs - toleranceMs) {
        if (timerRef.current !== null) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        lastRef.current = now;
        force((n) => n + 1);
      } else if (timerRef.current === null) {
        timerRef.current = setTimeout(flush, Math.max(1, intervalMs - elapsed));
      }
    });

    return () => {
      unsub();
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [fps, feed, isSnapshot]);

  return providedSnapshot ?? feed.get();
}

/* ---------- shared display helpers ---------- */

/** Same primary temperature for the overlay and the dashboard. */
export function displayedTyreTemp(
  tel: Pick<SimState, 'tires' | 'tireEstimateC' | 'tireCarcass'>, i: number,
): number {
  const estimate = tel.tireEstimateC?.[i];
  if (estimate != null && Number.isFinite(estimate) && estimate > 0) return estimate;
  const core = tel.tireCarcass?.[i];
  if (core != null && Number.isFinite(core) && core > 0) return core;
  const surface = tel.tires[i];
  return Number.isFinite(surface) && surface > 0 ? surface : 0;
}

// Visual warm-up scale relative to each tyre's LMU target. These display
// stops are not estimates of available grip. Preserve the existing hot limits.
const temperatureStops = [
  [0.40, 0x4aa3ff], // cold
  [0.54, 0x00dfff],
  [0.67, 0x00debf],
  [0.80, 0x3cddb0],
  [0.92, 0x2ee6a0],
] as const;

/** Map a tyre temp °C to a cold→optimal→hot colour. */
export const tireColor = (temp: number, optimal?: number): string => {
  if (!Number.isFinite(temp) || temp <= 0) return 'var(--tx-2)';
  const target = optimal != null && optimal >= 40 && optimal <= 140 ? optimal : undefined;
  if (target != null) {
    const ratio = temp / target;
    if (ratio <= temperatureStops[0][0]) return '#4aa3ff';
    for (let i = 1; i < temperatureStops.length; i++) {
      const [end, b] = temperatureStops[i];
      if (ratio > end) continue;
      const [start, a] = temperatureStops[i - 1];
      const mix = (ratio - start) / (end - start);
      const channel = (shift: number) => Math.round(
        ((a >> shift) & 255) * (1 - mix) + ((b >> shift) & 255) * mix,
      );
      const rgb = (channel(16) << 16) | (channel(8) << 8) | channel(0);
      return '#' + rgb.toString(16).padStart(6, '0');
    }
  } else if (temp < 78) return '#4aa3ff';
  const offset = temp - (target ?? 85);
  if (offset < 7) return '#2ee6a0';
  if (offset < 17) return '#ffb020';
  return '#ff3b46';
};

/** Format seconds as `m:ss.mmm`. */
export const fmtTime = (s: number | null | undefined): string => {
  if (s == null) return '--:--.---';
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return `${m}:${sec.toFixed(3).padStart(6, '0')}`;
};
