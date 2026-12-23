/**
 * Pure math & corner-segmentation helpers for the Top-Down 2D Ghost Replay.
 *
 * Supports both Time-synchronized replay (faster car physically pulls ahead in
 * metres, just like a real ghost car) and Distance-synchronized replay (side-by-side
 * racing line comparison at the exact same track distance).
 */
import { catmullRomBezierControls, interpolateSample, type LapSample } from './analysisUtils';
import { paceZones } from './referencePace';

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

/** Precomputed cubic Bezier segment of a Centripetal Catmull-Rom track spline in world `(x, z)` metres. */
export interface SplineSegment {
  p1x: number;
  p1z: number;
  c1x: number;
  c1z: number;
  c2x: number;
  c2z: number;
  p2x: number;
  p2z: number;
  /** Start & end normalized lap distance `0..1`. */
  d1: number;
  d2: number;
  /** Start & end elapsed lap time (seconds). */
  t1: number;
  t2: number;
  /** Conservative bounding circle center & radius in world metres for fast viewport culling. */
  midX: number;
  midZ: number;
  boundR: number;
  /** Cumulative arc length in metres at the start of this segment. */
  cumLenM: number;
  /** Approximate arc length of this segment in metres. */
  lenM: number;
  /** Driving input zone at segment end: `0` = coast, `1` = throttle, `2` = brake. */
  inputZone: 0 | 1 | 2;
  /** True only for the synthetic Start/Finish loop-closing visual segment. */
  isClosing: boolean;
}

export interface TrackSpline {
  /** All visual spline segments (includes optional Start/Finish closing segment at the end). */
  segments: SplineSegment[];
  /** Number of monotonic telemetry segments (excludes any synthetic closing segment). */
  telemetrySegCount: number;
  /** Whether the lap forms a closed circuit loop. */
  isClosed: boolean;
  /** Total spline arc length in metres. */
  totalLenM: number;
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

function classifyInputZone(sample: LapSample): 0 | 1 | 2 {
  if (sample.brk > 0.12) return 2;
  if (sample.thr > 0.45) return 1;
  return 0;
}

function evalCubicPoint(
  p1x: number,
  p1z: number,
  c1x: number,
  c1z: number,
  c2x: number,
  c2z: number,
  p2x: number,
  p2z: number,
  u: number,
): [number, number] {
  const m = 1 - u;
  const m2 = m * m;
  const u2 = u * u;
  const b0 = m2 * m;
  const b1 = 3 * m2 * u;
  const b2 = 3 * m * u2;
  const b3 = u2 * u;
  return [
    b0 * p1x + b1 * c1x + b2 * c2x + b3 * p2x,
    b0 * p1z + b1 * c1z + b2 * c2z + b3 * p2z,
  ];
}

function evalCubicTangent(
  p1x: number,
  p1z: number,
  c1x: number,
  c1z: number,
  c2x: number,
  c2z: number,
  p2x: number,
  p2z: number,
  u: number,
): [number, number] {
  const m = 1 - u;
  const k0 = 3 * m * m;
  const k1 = 6 * m * u;
  const k2 = 3 * u * u;
  return [
    k0 * (c1x - p1x) + k1 * (c2x - c1x) + k2 * (p2x - c2x),
    k0 * (c1z - p1z) + k1 * (c2z - c1z) + k2 * (p2z - c2z),
  ];
}

function makeSplineSegment(
  p0x: number,
  p0z: number,
  p1x: number,
  p1z: number,
  p2x: number,
  p2z: number,
  p3x: number,
  p3z: number,
  d1: number,
  d2: number,
  t1: number,
  t2: number,
  cumLenM: number,
  inputZone: 0 | 1 | 2,
  isClosing: boolean,
): SplineSegment {
  const [c1x, c1z, c2x, c2z] = catmullRomBezierControls(
    p0x,
    p0z,
    p1x,
    p1z,
    p2x,
    p2z,
    p3x,
    p3z,
  );

  // 4-chord Bezier arc-length approximation (accurate to <0.1% for racing curves).
  const [q1x, q1z] = evalCubicPoint(p1x, p1z, c1x, c1z, c2x, c2z, p2x, p2z, 0.25);
  const [q2x, q2z] = evalCubicPoint(p1x, p1z, c1x, c1z, c2x, c2z, p2x, p2z, 0.5);
  const [q3x, q3z] = evalCubicPoint(p1x, p1z, c1x, c1z, c2x, c2z, p2x, p2z, 0.75);
  const lenM =
    Math.hypot(q1x - p1x, q1z - p1z) +
    Math.hypot(q2x - q1x, q2z - q1z) +
    Math.hypot(q3x - q2x, q3z - q2z) +
    Math.hypot(p2x - q3x, p2z - q3z);

  // Conservative convex-hull bounding circle around all 4 Bezier control points.
  const midX = (p1x + p2x) * 0.5;
  const midZ = (p1z + p2z) * 0.5;
  const boundR = Math.max(
    Math.hypot(p1x - midX, p1z - midZ),
    Math.hypot(c1x - midX, c1z - midZ),
    Math.hypot(c2x - midX, c2z - midZ),
    Math.hypot(p2x - midX, p2z - midZ),
  );

  return {
    p1x,
    p1z,
    c1x,
    c1z,
    c2x,
    c2z,
    p2x,
    p2z,
    d1,
    d2,
    t1,
    t2,
    midX,
    midZ,
    boundR,
    cumLenM,
    lenM,
    inputZone,
    isClosing,
  };
}

/**
 * Precompute a C1-smooth Centripetal Catmull-Rom cubic Bezier spline in world
 * `(x, z)` metres from a sanitized lap's telemetry samples.
 *
 * Used once per lap change so the 60/120fps canvas replay renders rounded curves
 * via native `bezierCurveTo`, culls offscreen segments in O(1), and evaluates
 * smooth car position + analytical tangent heading with zero vertex snapping.
 */
export function buildTrackSpline(samples: readonly LapSample[]): TrackSpline | null {
  const pts: { x: number; z: number; d: number; t: number; inputZone: 0 | 1 | 2 }[] = [];
  for (const s of samples) {
    if (s.x == null || s.z == null || !Number.isFinite(s.x) || !Number.isFinite(s.z)) continue;
    const prev = pts[pts.length - 1];
    // Skip stationary / identical consecutive coordinates so chord lengths stay positive.
    if (prev && Math.hypot(s.x - prev.x, s.z - prev.z) < 1e-3) continue;
    pts.push({ x: s.x, z: s.z, d: s.d, t: s.t, inputZone: classifyInputZone(s) });
  }
  const n = pts.length;
  if (n < 3) return null;

  const first = pts[0];
  const last = pts[n - 1];
  const endGap = Math.hypot(last.x - first.x, last.z - first.z);
  const isClosed = n >= 12 && first.d <= 0.14 && last.d >= 0.86 && endGap < 150;
  const endsOverlap = isClosed && endGap < 1e-2;

  const segments: SplineSegment[] = [];
  let cumLenM = 0;

  for (let i = 0; i < n - 1; i++) {
    const p1 = pts[i];
    const p2 = pts[i + 1];

    let p0x: number;
    let p0z: number;
    if (i > 0) {
      p0x = pts[i - 1].x;
      p0z = pts[i - 1].z;
    } else if (isClosed) {
      const wrapPrev = endsOverlap ? pts[n - 2] : pts[n - 1];
      p0x = wrapPrev.x;
      p0z = wrapPrev.z;
    } else {
      p0x = 2 * p1.x - p2.x;
      p0z = 2 * p1.z - p2.z;
    }

    let p3x: number;
    let p3z: number;
    if (i + 2 < n) {
      p3x = pts[i + 2].x;
      p3z = pts[i + 2].z;
    } else if (isClosed) {
      const wrapNext = endsOverlap ? pts[1] : pts[0];
      p3x = wrapNext.x;
      p3z = wrapNext.z;
    } else {
      p3x = 2 * p2.x - p1.x;
      p3z = 2 * p2.z - p1.z;
    }

    const seg = makeSplineSegment(
      p0x,
      p0z,
      p1.x,
      p1.z,
      p2.x,
      p2.z,
      p3x,
      p3z,
      p1.d,
      p2.d,
      p1.t,
      p2.t,
      cumLenM,
      p2.inputZone,
      false,
    );
    segments.push(seg);
    cumLenM += seg.lenM;
  }

  const telemetrySegCount = segments.length;

  // For real recorded full laps where last sample is ~5-20m short of first sample
  // across Start/Finish, append one seamless loop-closing visual Bezier segment.
  if (isClosed && !endsOverlap) {
    const seg = makeSplineSegment(
      pts[n - 2].x,
      pts[n - 2].z,
      last.x,
      last.z,
      first.x,
      first.z,
      pts[1].x,
      pts[1].z,
      last.d,
      1,
      last.t,
      last.t,
      cumLenM,
      first.inputZone,
      true,
    );
    segments.push(seg);
    cumLenM += seg.lenM;
  }

  return {
    segments,
    telemetrySegCount,
    isClosed,
    totalLenM: cumLenM,
  };
}

/** Evaluate exact world position `(x, z)` and analytical tangent heading on a spline segment at `u ∈ [0, 1]`. */
export function evaluateSplineSegment(
  seg: SplineSegment,
  u: number,
): { x: number; z: number; headingRad: number } {
  const clamped = u < 0 ? 0 : u > 1 ? 1 : u;
  const [x, z] = evalCubicPoint(
    seg.p1x,
    seg.p1z,
    seg.c1x,
    seg.c1z,
    seg.c2x,
    seg.c2z,
    seg.p2x,
    seg.p2z,
    clamped,
  );
  const [tx, tz] = evalCubicTangent(
    seg.p1x,
    seg.p1z,
    seg.c1x,
    seg.c1z,
    seg.c2x,
    seg.c2z,
    seg.p2x,
    seg.p2z,
    clamped,
  );
  const headingRad =
    Math.hypot(tx, tz) > 1e-6
      ? Math.atan2(tz, tx)
      : Math.atan2(seg.p2z - seg.p1z, seg.p2x - seg.p1x);
  return { x, z, headingRad };
}

/**
 * Sample a car's smooth world pose `(x, z, headingRad)` along a precomputed
 * {@link TrackSpline} in O(log N) time with zero spline recomputation.
 */
export function sampleCarPoseOnSpline(
  spline: TrackSpline,
  samples: readonly LapSample[],
  syncMode: ReplaySyncMode,
  cursorValue: number,
): CarPose | null {
  const segCount = spline.telemetrySegCount;
  if (segCount <= 0) return null;

  const cur =
    syncMode === 'time'
      ? interpolateSampleByTime(samples, cursorValue)
      : interpolateSample(samples, cursorValue);
  if (!cur) return null;

  const segs = spline.segments;
  const first = segs[0];
  const last = segs[segCount - 1];
  const isTime = syncMode === 'time';

  let segIdx = 0;
  let u = 0;

  const startKey = isTime ? first.t1 : first.d1;
  const endKey = isTime ? last.t2 : last.d2;

  if (cursorValue <= startKey) {
    segIdx = 0;
    u = 0;
  } else if (cursorValue >= endKey) {
    segIdx = segCount - 1;
    u = 1;
  } else {
    let lo = 0;
    let hi = segCount - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const midEnd = isTime ? segs[mid].t2 : segs[mid].d2;
      if (midEnd < cursorValue) lo = mid + 1;
      else hi = mid;
    }
    segIdx = lo;
    const s = segs[segIdx];
    const k1 = isTime ? s.t1 : s.d1;
    const k2 = isTime ? s.t2 : s.d2;
    const span = k2 - k1;
    u = span > 1e-6 ? Math.max(0, Math.min(1, (cursorValue - k1) / span)) : 0;
  }

  const { x, z, headingRad } = evaluateSplineSegment(segs[segIdx], u);
  return {
    x,
    z,
    headingRad,
    sample: { ...cur, x, z },
  };
}

/**
 * Compute smooth world position `(x, z)` and C1-continuous heading angle (`atan2(dz, dx)`)
 * at normalized distance `dist` or elapsed time `timeS` using local Centripetal
 * Catmull-Rom interpolation.
 */
export function sampleCarPose(
  samples: readonly LapSample[],
  syncMode: ReplaySyncMode,
  cursorValue: number,
): CarPose | null {
  if (!samples.length) return null;
  const cur =
    syncMode === 'time'
      ? interpolateSampleByTime(samples, cursorValue)
      : interpolateSample(samples, cursorValue);
  if (!cur || cur.x == null || cur.z == null || !Number.isFinite(cur.x) || !Number.isFinite(cur.z)) {
    return null;
  }

  // Locate bracketing indices [lo, hi] in O(log N) for local 4-point Catmull-Rom spline.
  const isTime = syncMode === 'time';
  const n = samples.length;
  let lo = 0;
  let hi = n - 1;
  const firstKey = isTime ? samples[0].t : samples[0].d;
  const lastKey = isTime ? samples[n - 1].t : samples[n - 1].d;
  if (n < 2) {
    return { x: cur.x, z: cur.z, headingRad: 0, sample: cur };
  }
  if (cursorValue <= firstKey) {
    lo = 0;
    hi = 1;
  } else if (cursorValue >= lastKey) {
    lo = n - 2;
    hi = n - 1;
  } else {
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      const midKey = isTime ? samples[mid].t : samples[mid].d;
      if (midKey <= cursorValue) lo = mid;
      else hi = mid;
    }
  }

  const s1 = samples[lo];
  const s2 = samples[hi];
  if (
    s1.x == null ||
    s1.z == null ||
    s2.x == null ||
    s2.z == null ||
    !Number.isFinite(s1.x) ||
    !Number.isFinite(s1.z) ||
    !Number.isFinite(s2.x) ||
    !Number.isFinite(s2.z)
  ) {
    return { x: cur.x, z: cur.z, headingRad: 0, sample: cur };
  }

  const k1 = isTime ? s1.t : s1.d;
  const k2 = isTime ? s2.t : s2.d;
  const span = k2 - k1;
  const u = span > 1e-6 ? Math.max(0, Math.min(1, (cursorValue - k1) / span)) : 0;

  const s0 = lo > 0 ? samples[lo - 1] : null;
  const s3 = hi + 1 < n ? samples[hi + 1] : null;
  const p0x = s0?.x != null && Number.isFinite(s0.x) ? s0.x : 2 * s1.x - s2.x;
  const p0z = s0?.z != null && Number.isFinite(s0.z) ? s0.z : 2 * s1.z - s2.z;
  const p3x = s3?.x != null && Number.isFinite(s3.x) ? s3.x : 2 * s2.x - s1.x;
  const p3z = s3?.z != null && Number.isFinite(s3.z) ? s3.z : 2 * s2.z - s1.z;

  const [c1x, c1z, c2x, c2z] = catmullRomBezierControls(
    p0x,
    p0z,
    s1.x,
    s1.z,
    s2.x,
    s2.z,
    p3x,
    p3z,
  );
  const [x, z] = evalCubicPoint(s1.x, s1.z, c1x, c1z, c2x, c2z, s2.x, s2.z, u);
  const [tx, tz] = evalCubicTangent(s1.x, s1.z, c1x, c1z, c2x, c2z, s2.x, s2.z, u);
  const headingRad =
    Math.hypot(tx, tz) > 1e-6 ? Math.atan2(tz, tx) : Math.atan2(s2.z - s1.z, s2.x - s1.x);

  return {
    x,
    z,
    headingRad,
    sample: { ...cur, x, z },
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

  function delta(startD: number, endD: number) {
    if (!cmpSamples || cmpSamples.length <= 10 || cmpSamples[0].d > startD ||
        cmpSamples[cmpSamples.length - 1].d < endD) return null;
    const rStart = interpolateSample(refSamples, startD);
    const rEnd = interpolateSample(refSamples, endD);
    const cStart = interpolateSample(cmpSamples, startD);
    const cEnd = interpolateSample(cmpSamples, endD);
    return rStart && rEnd && cStart && cEnd
      ? (cEnd.t - cStart.t) - (rEnd.t - rStart.t)
      : null;
  }

  // Steering can stay above the threshold for most of a technical sector.
  // Do not attribute several slowdowns and throttle pickups to one corner.
  const slowdowns = paceZones(refSamples);
  const mergedSector = merged.some(({ startIdx, endIdx }) => {
    const from = refSamples[startIdx].d, to = refSamples[endIdx].d;
    return to - from > 0.1 &&
      slowdowns.filter(c => c.apexD >= from && c.apexD <= to).length >= 2;
  });
  if (mergedSector) {
    return slowdowns.map(c => ({ ...c, deltaS: delta(c.startD, c.endD) }));
  }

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

    return {
      index: idx + 1,
      startD,
      apexD,
      endD,
      jumpD,
      jumpTimeS: jumpSample?.t ?? 0,
      refMinSpeedKmh: Number.isFinite(minSpd) ? minSpd : refSamples[z.startIdx].spd,
      deltaS: delta(startD, endD),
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
