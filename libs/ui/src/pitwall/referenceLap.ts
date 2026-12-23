/* ============================================================
   PITWALL — Live Reference Lap Engine (Ghost Look-Ahead &
   Brake Point Indicator).

   Powers real-time driving cues against a reference lap
   (your personal best recorded lap, an imported reference
   lap, or the built-in synthetic lap for UI previews).
   ============================================================ */
import { createContext, useContext } from 'react';

export interface ReferenceSample {
  /** Normalized lap distance `0..1`. */
  d: number;
  /** Elapsed time into the lap, seconds. */
  t: number;
  /** Speed in km/h. */
  spd: number;
  /** Selected gear. */
  g: number;
  /** Throttle `0..1`. */
  thr: number;
  /** Brake `0..1`. */
  brk: number;
  /** Steering normalized `-1..1` (optional). */
  steer?: number;
  /** World horizontal position X in metres (optional, for Live Track Map). */
  x?: number;
  /** World horizontal position Z in metres (optional, for Live Track Map). */
  z?: number;
}

export interface ReferenceLap {
  pinned?: boolean;
  kind?: 'ai' | 'optimal' | 'import';
  id: string;
  label: string;
  trackName: string;
  carName: string;
  lapTimeMs: number;
  /** Estimated track length in metres (used to convert dist % into time-to-brake). */
  trackLengthM: number;
  samples: ReferenceSample[];
}

export interface BrakeZone {
  /** Normalized distance `0..1` where braking starts. */
  startD: number;
  /** Normalized distance `0..1` of peak brake pressure. */
  peakD: number;
  /** Normalized distance `0..1` where braking ends / trail-braking releases. */
  endD: number;
  /** Maximum brake input `0..1` in this zone. */
  peakBrake: number;
  /** Entry speed at `startD` in km/h. */
  entrySpeedKmh: number;
  /** Minimum speed reached inside the braking zone in km/h. */
  minSpeedKmh: number;
  /** Lowest gear used in the braking zone. */
  targetGear: number;
}

export type BrakeCueStage = 'idle' | 'approaching' | 'prepare' | 'brake_now' | 'braking';

export interface BrakeCue {
  stage: BrakeCueStage;
  /** Upcoming or active brake zone, or `null` if no braking zones exist. */
  zone: BrakeZone | null;
  /** Forward distance fraction `0..1` until `zone.startD` (`0` while inside the zone). */
  distToStartPct: number;
  /** Estimated seconds until the braking point at current speed (`0` while inside). */
  timeToBrakeS: number;
  /** Normalized countdown fill `0..1` during the final approach window (0 = far, 1 = brake now). */
  countdownProgress: number;
  /** Reference sample at the driver's exact current lap distance. */
  refNow: ReferenceSample | null;
}

export interface GhostWindowPoint {
  /** Relative position `0..1` across the window (`nowRatio` = current lap position). */
  u: number;
  thr: number;
  brk: number;
  spd: number;
  g: number;
}

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

/** Wrap any normalized distance into `[0, 1)`. */
export function wrapDist(d: number): number {
  const m = d % 1;
  return m < 0 ? m + 1 : m;
}

/** Forward distance around a closed `[0, 1)` loop from `fromD` to `toD`. */
export function forwardDist(fromD: number, toD: number): number {
  const diff = wrapDist(toD) - wrapDist(fromD);
  return diff >= 0 ? diff : diff + 1;
}

/**
 * Sample a sorted reference lap at normalized distance `dist` (`0..1`) via
 * binary search + linear interpolation.
 */
export function sampleReferenceAt(
  samples: readonly ReferenceSample[],
  dist: number,
): ReferenceSample | null {
  if (!samples.length) return null;
  const d = wrapDist(dist);
  if (samples.length === 1 || d <= samples[0].d) return samples[0];
  const last = samples[samples.length - 1];
  if (d >= last.d) return last;

  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].d <= d) lo = mid;
    else hi = mid;
  }

  const a = samples[lo];
  const b = samples[hi];
  const span = b.d - a.d;
  const f = span > 1e-6 ? (d - a.d) / span : 0;
  return {
    d,
    t: lerp(a.t, b.t, f),
    spd: lerp(a.spd, b.spd, f),
    g: f < 0.5 ? a.g : b.g,
    thr: lerp(a.thr, b.thr, f),
    brk: lerp(a.brk, b.brk, f),
    steer: a.steer != null && b.steer != null ? lerp(a.steer, b.steer, f) : a.steer ?? b.steer,
  };
}

/**
 * Extract a scrolling Ghost Reference curve around `currentDist`:
 * - `[0 .. nowRatio]` covers `[currentDist - lookBackPct .. currentDist]` (past)
 * - `[nowRatio .. 1]` covers `[currentDist .. currentDist + lookAheadPct]` (upcoming!)
 */
export function sampleReferenceWindow(
  samples: readonly ReferenceSample[],
  currentDist: number,
  lookBackPct = 0.048,
  lookAheadPct = 0.022,
  steps = 72,
): GhostWindowPoint[] {
  if (samples.length < 2 || steps < 2) return [];
  const totalSpan = lookBackPct + lookAheadPct;
  if (totalSpan <= 0) return [];
  const out: GhostWindowPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const dist = wrapDist(currentDist - lookBackPct + u * totalSpan);
    const s = sampleReferenceAt(samples, dist);
    if (!s) continue;
    out.push({ u, thr: s.thr, brk: s.brk, spd: s.spd, g: s.g });
  }
  return out;
}

/**
 * Automatically detect meaningful braking zones from a reference lap.
 * Filters out tiny brake taps (< 20% or too brief) and merges micro-blips
 * separated by < 1.2% lap distance.
 */
export function detectBrakeZones(
  samples: readonly ReferenceSample[],
  brakeThreshold = 0.2,
  minPeakBrake = 0.3,
): BrakeZone[] {
  if (samples.length < 4) return [];

  const raw: BrakeZone[] = [];
  let inZone = false;
  let startIdx = 0;

  const pushZone = (sIdx: number, eIdx: number) => {
    let peakBrake = 0;
    let peakD = samples[sIdx].d;
    let minSpeed = Infinity;
    let targetGear = samples[sIdx].g;
    for (let k = sIdx; k <= eIdx; k++) {
      const s = samples[k];
      if (s.brk > peakBrake) {
        peakBrake = s.brk;
        peakD = s.d;
      }
      if (s.spd < minSpeed) {
        minSpeed = s.spd;
        targetGear = s.g;
      }
    }
    if (peakBrake < minPeakBrake) return;
    raw.push({
      startD: samples[sIdx].d,
      peakD,
      endD: samples[eIdx].d,
      peakBrake,
      entrySpeedKmh: samples[sIdx].spd,
      minSpeedKmh: Number.isFinite(minSpeed) ? minSpeed : samples[sIdx].spd,
      targetGear: Math.max(1, targetGear),
    });
  };

  for (let i = 0; i < samples.length; i++) {
    const active = samples[i].brk >= brakeThreshold;
    if (active && !inZone) {
      inZone = true;
      startIdx = i;
    } else if (!active && inZone) {
      inZone = false;
      pushZone(startIdx, i - 1);
    }
  }
  if (inZone) {
    pushZone(startIdx, samples.length - 1);
  }

  // Merge adjacent micro-zones closer than 1.2% lap distance
  const merged: BrakeZone[] = [];
  for (const z of raw) {
    const prev = merged[merged.length - 1];
    if (prev && z.startD - prev.endD < 0.012) {
      prev.endD = z.endD;
      if (z.peakBrake > prev.peakBrake) {
        prev.peakBrake = z.peakBrake;
        prev.peakD = z.peakD;
      }
      if (z.minSpeedKmh < prev.minSpeedKmh) {
        prev.minSpeedKmh = z.minSpeedKmh;
        prev.targetGear = z.targetGear;
      }
    } else {
      merged.push({ ...z });
    }
  }

  return merged;
}

/**
 * Compute the live GO-Fast-style Brake Point Cue for the driver's current
 * track position and speed against the reference lap's braking zones.
 */
export function computeBrakeCue(
  zones: readonly BrakeZone[],
  samples: readonly ReferenceSample[],
  currentDist: number,
  currentSpeedKmh: number,
  trackLengthM = 5200,
): BrakeCue {
  const refNow = sampleReferenceAt(samples, currentDist);
  if (!zones.length) {
    return {
      stage: 'idle',
      zone: null,
      distToStartPct: 1,
      timeToBrakeS: 99,
      countdownProgress: 0,
      refNow,
    };
  }

  const d = wrapDist(currentDist);

  // Do not trigger braking cues when parked on the grid or crawling slowly.
  if (!Number.isFinite(currentSpeedKmh) || currentSpeedKmh < 20) {
    return {
      stage: 'idle',
      zone: null,
      distToStartPct: 1,
      timeToBrakeS: 99,
      countdownProgress: 0,
      refNow,
    };
  }

  // Check if we are currently inside an active braking zone
  for (const z of zones) {
    const inside = z.startD <= z.endD ? d >= z.startD && d <= z.endD : d >= z.startD || d <= z.endD;
    if (inside) {
      return {
        stage: 'braking',
        zone: z,
        distToStartPct: 0,
        timeToBrakeS: 0,
        countdownProgress: 1,
        refNow,
      };
    }
  }

  // Otherwise pick the nearest upcoming braking zone along the lap loop
  let nextZone = zones[0];
  let minFwd = forwardDist(d, zones[0].startD);
  for (let i = 1; i < zones.length; i++) {
    const fwd = forwardDist(d, zones[i].startD);
    if (fwd < minFwd) {
      minFwd = fwd;
      nextZone = zones[i];
    }
  }

  const speedMs = Math.max(25, currentSpeedKmh / 3.6);
  const metersToBrake = minFwd * Math.max(1500, trackLengthM);
  const timeToBrakeS = metersToBrake / speedMs;

  const APPROACH_WINDOW_S = 2.6;
  let stage: BrakeCueStage = 'idle';
  if (timeToBrakeS <= 0.35) stage = 'brake_now';
  else if (timeToBrakeS <= 1.1) stage = 'prepare';
  else if (timeToBrakeS <= APPROACH_WINDOW_S) stage = 'approaching';

  const countdownProgress =
    timeToBrakeS >= APPROACH_WINDOW_S
      ? 0
      : Math.max(0, Math.min(1, 1 - timeToBrakeS / APPROACH_WINDOW_S));

  return {
    stage,
    zone: nextZone,
    distToStartPct: minFwd,
    timeToBrakeS,
    countdownProgress,
    refNow,
  };
}

/**
 * Build a synthetic reference lap matching the built-in `telemetry.ts` simulator
 * circuit so Ghost Look-Ahead and Brake Point Indicator are immediately alive
 * in the Layout Editor, Widget Library, and web previews.
 */
export function buildSyntheticReferenceLap(): ReferenceLap {
  const corners: [number, number, number][] = [
    [0.08, 0.05, 0.35],
    [0.22, 0.04, 0.55],
    [0.34, 0.06, 0.25],
    [0.5, 0.05, 0.6],
    [0.63, 0.04, 0.3],
    [0.78, 0.07, 0.5],
    [0.9, 0.04, 0.4],
  ];

  const speedProfile = (p: number): number => {
    let s = 1;
    for (const [c, w, depth] of corners) {
      const dist = Math.min(Math.abs(p - c), Math.abs(p - c - 1), Math.abs(p - c + 1));
      s -= depth * Math.exp(-(dist * dist) / (2 * w * w));
    }
    return Math.max(0.12, s);
  };

  const N = 240;
  const trackLengthM = 5200;
  const samples: ReferenceSample[] = [];
  let elapsed = 0;

  for (let i = 0; i <= N; i++) {
    const d = i / N;
    const sp = speedProfile(d);
    const spd = 72 + sp * 222; // slightly faster target reference
    const ahead = speedProfile((d + 0.012) % 1);
    const grad = ahead - sp;
    const brk = grad < -0.02 ? Math.min(1, -grad * 9.2) : 0;
    const thr = brk > 0.05 ? 0 : Math.min(1, 0.48 + sp * 0.6);
    const g = Math.max(1, Math.min(6, Math.floor(spd / 48) + 1));
    const steer = (1 - sp) * Math.sin(d * 28) * 0.9;

    if (i > 0) {
      const avgMs = Math.max(15, ((samples[i - 1].spd + spd) * 0.5) / 3.6);
      elapsed += trackLengthM / N / avgMs;
    }

    samples.push({ d, t: elapsed, spd, g, thr, brk, steer });
  }

  return {
    id: 'synthetic_ref',
    label: 'BEST REF',
    trackName: 'Demo Circuit',
    carName: 'GT3 / LMH Reference',
    lapTimeMs: elapsed * 1000,
    trackLengthM,
    samples,
  };
}

const DEFAULT_SYNTHETIC_REF = buildSyntheticReferenceLap();

/**
 * Context value semantics:
 * - `undefined` (no provider mounted, e.g. Landing / Widget Library previews):
 *   falls back to the built-in synthetic reference lap so previews stay alive.
 * - `null` (explicitly provided on a real sim before the first complete lap on
 *   this track): signals "no reference lap for this circuit yet" so widgets
 *   never display bogus synthetic braking cues or ghost curves on a real track.
 * - `ReferenceLap`: real recorded or imported reference lap for this circuit.
 */
const ReferenceLapContext = createContext<ReferenceLap | null | undefined>(undefined);

/** Supply a real recorded or imported reference lap (or `null` while awaiting lap 1). */
export const ReferenceLapProvider = ReferenceLapContext.Provider;

// Separate from pace, brake and pedal data. An outline is never a ghost lap.
export interface TrackOutline {
  points: Array<[number, number]>;
  startsAtLine: boolean;
}
const OutlineContext = createContext<TrackOutline | undefined>(undefined);
export const TrackOutlineProvider = OutlineContext.Provider;
export const useOutline = () => useContext(OutlineContext);

export function referenceDelta(ref:ReferenceLap|null,tel:Pick<import('./telemetry').SimState,'lapPhase'|'lapTime'|'delta'|'hasDelta'|'bestLap'|'timingUnavailable'|'lapInvalidated'>){
  if(tel.timingUnavailable||tel.lapInvalidated)return null;
  if(!ref?.pinned)return (tel.hasDelta??tel.bestLap>0) && Number.isFinite(tel.delta) ? tel.delta:null;
  if(!ref.samples.length||tel.lapPhase<ref.samples[0].d||tel.lapPhase>ref.samples[ref.samples.length-1].d||
     tel.lapPhase>=1||tel.lapTime<=0||tel.lapTime>=ref.lapTimeMs*0.0018)return null;
  const target=sampleReferenceAt(ref.samples,tel.lapPhase);
  return target?tel.lapTime-target.t:null;
}

/** Active reference lap, or `null` when explicitly unavailable on a real track. */
export function useOptionalReferenceLap(): ReferenceLap | null {
  const ctx = useContext(ReferenceLapContext);
  if (ctx === undefined) return DEFAULT_SYNTHETIC_REF;
  return ctx;
}

/** Active reference lap (always returns a ReferenceLap, falling back to synthetic). */
export function useReferenceLap(): ReferenceLap {
  return useOptionalReferenceLap() ?? DEFAULT_SYNTHETIC_REF;
}
