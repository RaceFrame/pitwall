/**
 * Adapts the canonical telemetry store ({@link TelemetryFrame} +
 * {@link SessionFrame}) into the rich `SimState` shape the PITWALL widgets
 * consume, and exposes it as a fps-capped React value.
 *
 * This is the bridge between the "real" feed (Rust core → Tauri events → store,
 * or the browser mock → store) and the design's widget layer.
 */
import { useEffect, useRef, useState } from 'react';
import type { SimState, TelemetryFeed } from '@pitwall/ui';
import type { SessionFrame, TelemetryFrame } from '@pitwall/telemetry';
import { useTelemetryStore, type TelemetryState } from './telemetry';

const KPA_TO_PSI = 0.1450377;
// Empirical fit to a simultaneous four-wheel LMU HUD capture. This is a
// display estimate only. Keep the recorded surface and carcass data intact.
function estimateLmuTyre(surface: number, carcass?: number): number | null {
  if (!Number.isFinite(surface) || surface <= 0 ||
      carcass == null || !Number.isFinite(carcass) || carcass <= 0) return null;
  return carcass + 0.13 * (surface - carcass);
}
/** Steering lock used to normalise radians into the widget's -1..1 range. */
const STEER_LOCK_RAD = Math.PI / 2;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Map a canonical telemetry frame (+ session) onto the widgets' `SimState`. */
export function toSimState(f: TelemetryFrame, s: SessionFrame | null): SimState {
  const fuelPerLap = f.fuelPerLapL > 0 ? f.fuelPerLapL : 0;
  const end = f.endurance;
  return {
    t: f.timestamp / 1000,
    lap: f.lap.current,
    lapPhase: clamp(f.displayLapDistPct ?? f.lapDistPct, 0, 1),
    lapTime: f.lap.currentMs / 1000,
    speed: f.speedMs * 3.6,
    rpm: f.rpm,
    rpmMax: f.rpmMax,
    gear: f.gear,
    throttle: f.throttle,
    brake: f.brake,
    clutch: f.clutch,
    steer: clamp(f.steeringAngle / STEER_LOCK_RAD, -1, 1),
    steerDeg: Number.isFinite(f.steeringAngle) ? (f.steeringAngle * 180) / Math.PI : 0,
    tires: [...f.tyres.tempC],
    tireEstimateC: f.source === 'lmu'
      ? f.tyres.tempC.map((surface, i) => estimateLmuTyre(surface, f.tyres.carcassTempC?.[i]))
      : undefined,
    tirePressureKpa: f.source === 'lmu' ? f.tyres.pressureKpa : undefined,
    tireOptimal: f.tyres.optimalTempC,
    tirePress: f.tyres.pressureKpa.map((kpa) => kpa * KPA_TO_PSI),
    tireWear: f.tyres.wearPct ? [...f.tyres.wearPct] : [100, 100, 100, 100],
    tireCarcass: f.tyres.carcassTempC ? [...f.tyres.carcassTempC] : undefined,
    brakeTemps: f.tyres.brakeTempC ? [...f.tyres.brakeTempC] : undefined,
    frontCompound: f.tyres.frontCompound,
    rearCompound: f.tyres.rearCompound,
    dentSeverity: end?.dentSeverity,
    detached: end?.detached ?? false,
    overheating: end?.overheating ?? false,
    trackLimitsSteps: end?.trackLimitsSteps,
    trackLimitsPerPenalty: end?.trackLimitsPerPenalty,
    trackLimitsPerPoint: end?.trackLimitsPerPoint,
    liftAndCoastPct: end?.liftAndCoastPct,
    weather: f.weather,
    fuel: f.fuelLiters,
    fuelCapacity: s?.fuelCapacityL,
    fuelPerLap,
    lapsLeft: fuelPerLap > 0 ? Math.floor(f.fuelLiters / fuelPerLap) : 0,
    delta: (f.lap.deltaMs ?? 0) / 1000,
    timingUnavailable: f.lap.timingUnavailable,
    hasDelta: f.lap.deltaMs != null && Number.isFinite(f.lap.deltaMs),
    estimatedLapS:
      f.lap.estimatedLapMs != null && f.lap.estimatedLapMs > 0
        ? f.lap.estimatedLapMs / 1000
        : undefined,
    sessionType: s?.sessionType,
    sessionRemainingSec: f.sessionRemainingSec,
    trackName: s?.trackName,
    lastLap: (f.lap.lastMs ?? 0) / 1000,
    bestLap: (f.lap.bestMs ?? 0) / 1000,
    trackTemp: Math.round(s?.trackTempC ?? 0),
    airTemp: Math.round(s?.airTempC ?? 0),
    virtualEnergyPct: end?.virtualEnergyPct ?? 0,
    hasVirtualEnergy: end?.hasVirtualEnergy,
    socPct: end?.socPct ?? 0,
    regenKw: end?.regenKw ?? 0,
    motorState: end?.motorState ?? 'unavailable',
    brakeBiasPct: end?.brakeBiasPct ?? 50,
    hasBrakeBias: end != null,
    tc: end?.tc ?? 0,
    tcMax: end?.tcMax,
    tcSlip: end?.tcSlip ?? 0,
    tcSlipMax: end?.tcSlipMax,
    tcCut: end?.tcCut ?? 0,
    tcCutMax: end?.tcCutMax,
    abs: end?.abs ?? 0,
    absMax: end?.absMax,
    motorMap: end?.motorMap ?? 0,
    motorMapMax: end?.motorMapMax,
    tcActive: end?.tcActive ?? false,
    absActive: end?.absActive ?? false,
    speedLimiterActive: end?.speedLimiterActive ?? false,
    lapInvalidated: end?.lapInvalidated,
    worldPos: f.worldPos,
    radar: f.radar,
    field: f.field,
  };
}

/**
 * High-frequency subscribable {@link TelemetryFeed} backed by the Zustand
 * telemetry store. Converts each incoming Rust frame via {@link toSimState} at
 * most once and forwards updates at full stream rate (~60 Hz) without
 * re-rendering the root React tree.
 */
export const storeTelemetryFeed: TelemetryFeed = (() => {
  let cachedFrame: TelemetryFrame | null = null;
  let cachedSession: SessionFrame | null = null;
  let cachedSim: SimState | null = null;
  const subs = new Set<(state: SimState) => void>();
  let unsubStore: (() => void) | null = null;

  function latest(s: TelemetryState = useTelemetryStore.getState()): SimState {
    if (cachedSim === null || s.frame !== cachedFrame || s.session !== cachedSession) {
      cachedFrame = s.frame;
      cachedSession = s.session;
      cachedSim = toSimState(s.frame, s.session);
    }
    return cachedSim;
  }

  return {
    get(): SimState {
      return latest();
    },
    subscribe(fn: (state: SimState) => void): () => void {
      subs.add(fn);
      if (unsubStore === null) {
        unsubStore = useTelemetryStore.subscribe((s: TelemetryState) => {
          if (s.frame === cachedFrame && s.session === cachedSession) return;
          const sim = latest(s);
          subs.forEach((cb) => cb(sim));
        });
      }
      return () => {
        subs.delete(fn);
        if (subs.size === 0 && unsubStore !== null) {
          unsubStore();
          unsubStore = null;
        }
      };
    },
  };
})();

/**
 * Subscribe to the telemetry store and return a `SimState` updated at most
 * `fps` times per second (the store ticks at ~60 Hz; widgets don't need that).
 */
export function useStoreSimState(fps = 30): SimState {
  const [state, setState] = useState<SimState>(() => {
    const s = useTelemetryStore.getState();
    return toSimState(s.frame, s.session);
  });
  const lastRef = useRef(0);
  useEffect(() => {
    const intervalMs = 1000 / fps;
    return useTelemetryStore.subscribe((s: TelemetryState) => {
      const now = performance.now();
      if (now - lastRef.current >= intervalMs) {
        lastRef.current = now;
        setState(toSimState(s.frame, s.session));
      }
    });
  }, [fps]);
  return state;
}
