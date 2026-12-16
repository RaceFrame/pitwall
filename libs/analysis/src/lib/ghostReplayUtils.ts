/**
 * Pure math & corner-segmentation helpers for the Top-Down 2D Ghost Replay.
 *
 * Supports both Time-synchronized replay (faster car physically pulls ahead in
 * metres, just like a real ghost car) and Distance-synchronized replay (side-by-side
 * racing line comparison at the exact same track distance).
 */
import { interpolateSample, type LapSample } from './analysisUtils';

export type ReplaySyncMode = 'time' | 'dist';

export interface CarPose {
  /** World X coordinate in metres. */
  x: number;
  /** World Z coordinate in metres (+Z = North). */
  z: number;
  /** Heading angle in radians in `(x, z)` world coordinates (`atan2(dz, dx)`). */
  headingRad: number;
  /** Underlying interpolated telemetry sample. */
  sample: LapSample;
}

export interface CornerSegment {
  /** 1-based corner number (`1`, `2`, ..., `N`). */
  index: number;
  /** Normalized lap distance `0..1` where the corner/braking approach starts. */
  startD: number;
  /** Normalized lap distance `0..1` of the apex (minimum speed). */
  apexD: number;
  /** Normalized lap distance `0..1` of corner exit. */
  endD: number;
  /** Suggested jump distance slightly before braking so replay shows the full entry. */
  jumpD: number;
  /** Elapsed time (s) at `jumpD` on the reference lap. */
  jumpTimeS: number;
  /** Minimum speed in km/h on the reference lap. */
  refMinSpeedKmh: number;
  /** Net time delta (B - A) gained/lost across this corner in seconds (negative = B faster). */
  deltaS: number | null;
}

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

/**
 * Sample a sanitized lap at elapsed lap time `timeS` (seconds) via binary search
 * + linear interpolation.
 */
export function interpolateSampleByTime(
  samples: readonly LapSample[],
  timeS: number,
): LapSample | null {
  if (!samples.length) return null;
  if (samples.length === 1 || timeS <= samples[0].t) return samples[0];
  const last = samples[samples.length - 1];
  if (timeS >= last.t) return last;

  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= timeS) lo = mid;
    else hi = mid;
  }

  const a = samples[lo];
  const b = samples[hi];
  const span = b.t - a.t;
  const f = span > 1e-6 ? (timeS - a.t) / span : 0;

  return {
    d: lerp(a.d, b.d, f),
    t: timeS,
    spd: lerp(a.spd, b.spd, f),
    rpm: lerp(a.rpm, b.rpm, f),
    g: f < 0.5 ? a.g : b.g,
    thr: lerp(a.thr, b.thr, f),
    brk: lerp(a.brk, b.brk, f),
    steer: lerp(a.steer, b.steer, f),
    fuel: lerp(a.fuel, b.fuel, f),
    tFl: lerp(a.tFl, b.tFl, f),
    tFr: lerp(a.tFr, b.tFr, f),
    tRl: lerp(a.tRl, b.tRl, f),
    tRr: lerp(a.tRr, b.tRr, f),
    ve: a.ve != null && b.ve != null ? lerp(a.ve, b.ve, f) : a.ve ?? b.ve,
    soc: a.soc != null && b.soc != null ? lerp(a.soc, b.soc, f) : a.soc ?? b.soc,
    x: a.x != null && b.x != null ? lerp(a.x, b.x, f) : a.x ?? b.x,
    z: a.z != null && b.z != null ? lerp(a.z, b.z, f) : a.z ?? b.z,
  };
}

/**
 * Compute world position `(x, z)` and smooth heading angle (`atan2(dz, dx)`)
 * at normalized distance `dist` or elapsed time `timeS`.
 */
export function sampleCarPose(
  samples: readonly LapSample[],
  syncMode: ReplaySyncMode,
  cursorValue: number,
): CarPose | null {
  const cur =
    syncMode === 'time'
      ? interpolateSampleByTime(samples, cursorValue)
      : interpolateSample(samples, cursorValue);
  if (!cur || cur.x == null || cur.z == null || !Number.isFinite(cur.x) || !Number.isFinite(cur.z)) {
    return null;
  }

  // Compute heading from a small +/- window in distance so orientation is rock-steady.
  const epsD = 0.0025;
  const dPrev = Math.max(samples[0].d, cur.d - epsD);
  const dNext = Math.min(samples[samples.length - 1].d, cur.d + epsD);
  const pPrev = interpolateSample(samples, dPrev);
  const pNext = interpolateSample(samples, dNext);

  let headingRad = 0;
  if (
    pPrev?.x != null &&
    pPrev?.z != null &&
    pNext?.x != null &&
    pNext?.z != null &&
    Math.hypot(pNext.x - pPrev.x, pNext.z - pPrev.z) > 1e-3
  ) {
    headingRad = Math.atan2(pNext.z - pPrev.z, pNext.x - pPrev.x);
  }

  return {
    x: cur.x,
    z: cur.z,
    headingRad,
    sample: cur,
  };
}

/**
 * Automatically segment a circuit into numbered corner/braking zones (`1..N`)
 * from the reference lap and compute per-corner time delta (`B - A`) when a
 * compare lap is present.
 */
export function detectCornerSegments(
  refSamples: readonly LapSample[],
  cmpSamples?: readonly LapSample[],
): CornerSegment[] {
  if (refSamples.length < 15) return [];

  // Identify braking or heavy-steering corner regions
  const rawZones: { startIdx: number; endIdx: number }[] = [];
  let inZone = false;
  let startIdx = 0;

  for (let i = 0; i < refSamples.length; i++) {
    const s = refSamples[i];
    const isCorner = s.brk >= 0.22 || Math.abs(s.steer) >= 32;
    if (isCorner && !inZone) {
      inZone = true;
      startIdx = i;
    } else if (!isCorner && inZone) {
      inZone = false;
      rawZones.push({ startIdx, endIdx: i - 1 });
    }
  }
  if (inZone) {
    rawZones.push({ startIdx, endIdx: refSamples.length - 1 });
  }

  // Merge chicanes / adjacent zones separated by < 2.2% lap distance
  const merged: { startIdx: number; endIdx: number }[] = [];
  for (const z of rawZones) {
    const prev = merged[merged.length - 1];
    if (prev && refSamples[z.startIdx].d - refSamples[prev.endIdx].d < 0.022) {
      prev.endIdx = z.endIdx;
    } else if (refSamples[z.endIdx].d - refSamples[z.startIdx].d >= 0.005) {
      merged.push({ ...z });
    }
  }

  const hasCmp = Boolean(cmpSamples && cmpSamples.length > 10);

  return merged.map((z, idx) => {
    let minSpd = Infinity;
    let apexIdx = z.startIdx;
    for (let k = z.startIdx; k <= z.endIdx; k++) {
      if (refSamples[k].spd < minSpd) {
        minSpd = refSamples[k].spd;
        apexIdx = k;
      }
    }
    const startD = refSamples[z.startIdx].d;
    const apexD = refSamples[apexIdx].d;
    const endD = Math.min(1, refSamples[z.endIdx].d + 0.012);
    const jumpD = Math.max(refSamples[0].d, startD - 0.015);
    const jumpSample = interpolateSample(refSamples, jumpD);

    let deltaS: number | null = null;
    if (hasCmp && cmpSamples) {
      const rStart = interpolateSample(refSamples, startD);
      const rEnd = interpolateSample(refSamples, endD);
      const cStart = interpolateSample(cmpSamples, startD);
      const cEnd = interpolateSample(cmpSamples, endD);
      if (rStart && rEnd && cStart && cEnd) {
        deltaS = (cEnd.t - cStart.t) - (rEnd.t - rStart.t);
      }
    }

    return {
      index: idx + 1,
      startD,
      apexD,
      endD,
      jumpD,
      jumpTimeS: jumpSample?.t ?? 0,
      refMinSpeedKmh: Number.isFinite(minSpd) ? minSpd : refSamples[z.startIdx].spd,
      deltaS,
    };
  });
}

/** Euclidean separation in metres between two world car poses. */
export function carDistanceMetres(a: CarPose, b: CarPose): number {
  return Math.hypot(b.x - a.x, b.z - a.z);
}

/** Check whether a lap has enough valid `(x, z)` coordinates for 2D Ghost Replay. */
export function hasTrackCoordinates(samples: readonly LapSample[]): boolean {
  let count = 0;
  for (const s of samples) {
    if (s.x != null && s.z != null && Number.isFinite(s.x) && Number.isFinite(s.z)) {
      count++;
      if (count >= 12) return true;
    }
  }
  return false;
}
