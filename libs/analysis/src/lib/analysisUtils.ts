/**
 * Post-session telemetry analysis models, validation, export helpers, and pure
 * interpolation / delta / track-projection math.
 *
 * Types mirror `apps/desktop/src-tauri/src/telemetry/recorder.rs` (serde camelCase).
 */
import { formatRelativeTimeLocalized, type Locale } from '@pitwall/core';
import type { SessionType, SimSource } from '@pitwall/telemetry';

export interface LapSample {
  /** Normalised lap distance `0..1`. */
  d: number;
  /** Elapsed time into the lap, seconds. */
  t: number;
  /** Speed in km/h. */
  spd: number;
  /** Engine speed, rpm. */
  rpm: number;
  /** Selected gear (-1 = R, 0 = N, 1..n). */
  g: number;
  /** Throttle `0..1`. */
  thr: number;
  /** Brake `0..1`. */
  brk: number;
  /** Steering angle in degrees (negative = left, positive = right). */
  steer: number;
  /** Fuel remaining in litres. */
  fuel: number;
  /** Tyre surface temps °C `[FL, FR, RL, RR]`. */
  tFl: number;
  tFr: number;
  tRl: number;
  tRr: number;
  /** LMU Virtual Energy remaining % (optional). */
  ve?: number;
  /** LMU Battery SoC % (optional). */
  soc?: number;
  /** World horizontal position X in metres (optional; recorded since v1.1.2). */
  x?: number;
  /** World horizontal position Z in metres (optional; recorded since v1.1.2). */
  z?: number;
}


export type Conditions = 'dry' | 'wet' | 'mixed';

export function sessionWeather(session: RecordedSession): Conditions | undefined {
  const values = new Set(session.laps.map(l => l.weather).filter(Boolean));
  return values.size > 1 ? 'mixed' : values.values().next().value;
}

export interface RecordedLap {
  weather?: Conditions;
  lapNumber: number;
  startedAtMs?: number;
  lapTimeMs: number;
  valid: boolean;
  fuelUsedL: number;
  maxSpeedKmh: number;
  samples: LapSample[];
}

export interface RecordedSessionSummary {
  gameVersion?: number;
  weather?: Conditions | null;
  trackTempC?: number;
  airTempC?: number;
  id: string;
  source: SimSource;
  trackName: string;
  carName: string;
  sessionType: SessionType;
  startedAtMs: number;
  lapCount: number;
  bestLapMs: number | null;
  referenceLapMs?: number | null;
}

export interface RecordedSession {
  gameVersion?: number;
  id: string;
  source: SimSource;
  trackName: string;
  carName: string;
  sessionType: SessionType;
  startedAtMs: number;
  trackTempC: number;
  airTempC: number;
  laps: RecordedLap[];
}

export interface DeltaPoint {
  /** Normalised lap distance `0..1`. */
  d: number;
  /** `cmp.t - ref.t` in seconds (negative = compare lap is faster). */
  deltaS: number;
}

export interface TrackPoint {
  /** Normalised lap distance `0..1`. */
  d: number;
  /** Projected SVG X coordinate. */
  x: number;
  /** Projected SVG Y coordinate. */
  y: number;
}

export interface TrackDeltaSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Midpoint normalised lap distance `0..1`. */
  d: number;
  /**
   * Local time delta change across this segment in seconds (`delta[i+1] - delta[i]`).
   * Negative = compare lap (B) gained time here; positive = compare lap (B) lost time here.
   */
  rateS: number;
}

export interface TrackDeltaMap {
  points: TrackPoint[];
  segments: TrackDeltaSegment[];
  maxAbsRateS: number;
}

export interface SimBadgeMeta {
  id: SimSource;
  name: string;
  short: string;
  color: string;
  bg: string;
}

export const SIM_BADGE_META: Record<SimSource, SimBadgeMeta> = {
  lmu: {
    id: 'lmu',
    name: 'Le Mans Ultimate',
    short: 'LMU',
    color: '#f5b700',
    bg: 'rgba(245,183,0,0.16)',
  },
  iracing: {
    id: 'iracing',
    name: 'iRacing',
    short: 'iR',
    color: '#1f74d6',
    bg: 'rgba(31,116,214,0.16)',
  },
  acc: {
    id: 'acc',
    name: 'Assetto Corsa Comp.',
    short: 'ACC',
    color: '#d8323d',
    bg: 'rgba(216,50,61,0.16)',
  },
  mock: {
    id: 'mock',
    name: 'Demo',
    short: 'SIM',
    color: '#00e5ff',
    bg: 'rgba(0,229,255,0.14)',
  },
};

const VALID_SOURCES = new Set<SimSource>(['lmu', 'iracing', 'acc', 'mock']);
const VALID_SESSION_TYPES = new Set<SessionType>(['practice', 'qualifying', 'race', 'unknown']);

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

/** Human-readable "time since" label for a saved-at timestamp (epoch ms). */
export function formatRelativeTime(ts: number, now = Date.now(), locale?: Locale): string {
  return formatRelativeTimeLocalized(ts, now, locale);
}

/** Build a lightweight summary card model from a full recorded session. */
export function summarizeSession(session: RecordedSession): RecordedSessionSummary {
  const bestIdx = findBestLapIndex(session.laps);
  return {
    id: session.id,
    weather: sessionWeather(session),
    gameVersion: session.gameVersion,
    trackTempC: session.trackTempC,
    airTempC: session.airTempC,
    source: session.source,
    trackName: session.trackName,
    carName: session.carName,
    sessionType: session.sessionType,
    startedAtMs: session.startedAtMs,
    lapCount: session.laps.length,
    bestLapMs: bestIdx >= 0 && session.laps[bestIdx].valid && isCompleteLap(session.laps[bestIdx]) ? session.laps[bestIdx].lapTimeMs : null,
    referenceLapMs: session.laps.reduce<number | null>((best, lap) =>
      lap.valid && lap.lapTimeMs >= 5000 && isCompleteLap(lap)
        ? Math.min(best ?? Infinity, lap.lapTimeMs) : best, null),
  };
}

function asFiniteNumber(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/**
 * Validate and normalize an unknown JSON payload (from file import or remote
 * storage) into a strict {@link RecordedSession}. Throws a descriptive Error if
 * required structure is missing.
 */
export function parseRecordedSessionJson(raw: unknown): RecordedSession {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid session file: expected a JSON object.');
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.laps) || obj.laps.length === 0) {
    throw new Error('Invalid session file: expected at least one recorded lap in "laps".');
  }

  const rawSource = typeof obj.source === 'string' ? obj.source.toLowerCase() : 'lmu';
  const source: SimSource = VALID_SOURCES.has(rawSource as SimSource)
    ? (rawSource as SimSource)
    : 'lmu';

  const rawType = typeof obj.sessionType === 'string' ? obj.sessionType.toLowerCase() : 'unknown';
  const sessionType: SessionType = VALID_SESSION_TYPES.has(rawType as SessionType)
    ? (rawType as SessionType)
    : 'unknown';

  const laps: RecordedLap[] = [];
  for (let i = 0; i < obj.laps.length; i++) {
    const rawLap = obj.laps[i];
    if (!rawLap || typeof rawLap !== 'object') continue;
    const lapObj = rawLap as Record<string, unknown>;
    if (!Array.isArray(lapObj.samples) || lapObj.samples.length === 0) continue;

    const samples: LapSample[] = [];
    for (const rawSample of lapObj.samples) {
      if (!rawSample || typeof rawSample !== 'object') continue;
      const s = rawSample as Record<string, unknown>;
      if (typeof s.d !== 'number' || typeof s.t !== 'number') continue;
      const sample: LapSample = {
        d: s.d,
        t: s.t,
        spd: asFiniteNumber(s.spd),
        rpm: asFiniteNumber(s.rpm),
        g: asFiniteNumber(s.g),
        thr: asFiniteNumber(s.thr),
        brk: asFiniteNumber(s.brk),
        steer: asFiniteNumber(s.steer),
        fuel: asFiniteNumber(s.fuel),
        tFl: asFiniteNumber(s.tFl, 85),
        tFr: asFiniteNumber(s.tFr, 85),
        tRl: asFiniteNumber(s.tRl, 85),
        tRr: asFiniteNumber(s.tRr, 85),
      };
      if (typeof s.ve === 'number' && Number.isFinite(s.ve)) sample.ve = s.ve;
      if (typeof s.soc === 'number' && Number.isFinite(s.soc)) sample.soc = s.soc;
      if (typeof s.x === 'number' && Number.isFinite(s.x)) sample.x = s.x;
      if (typeof s.z === 'number' && Number.isFinite(s.z)) sample.z = s.z;
      samples.push(sample);
    }

    if (!samples.length) continue;
    const maxSpeed = samples.reduce((acc, s) => Math.max(acc, s.spd), 0);
    laps.push({
      weather: lapObj.weather === "dry" || lapObj.weather === "wet" || lapObj.weather === "mixed" ? lapObj.weather : undefined,
      startedAtMs: typeof lapObj.startedAtMs === "number" ? lapObj.startedAtMs : undefined,
      lapNumber: asFiniteNumber(lapObj.lapNumber, i + 1),
      lapTimeMs: asFiniteNumber(lapObj.lapTimeMs, samples[samples.length - 1].t * 1000),
      valid: typeof lapObj.valid === 'boolean' ? lapObj.valid : true,
      fuelUsedL: asFiniteNumber(lapObj.fuelUsedL),
      maxSpeedKmh: asFiniteNumber(lapObj.maxSpeedKmh, maxSpeed),
      samples,
    });
  }

  if (!laps.length) {
    throw new Error('Invalid session file: no laps with valid telemetry samples found.');
  }

  return {
    id:
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : `import_${Date.now().toString(36)}`,
    source,
    trackName:
      typeof obj.trackName === 'string' && obj.trackName.trim()
        ? obj.trackName.trim()
        : 'Unknown Track',
    carName:
      typeof obj.carName === 'string' && obj.carName.trim()
        ? obj.carName.trim()
        : 'Unknown Car',
    sessionType,
    gameVersion: typeof obj.gameVersion === "number" && obj.gameVersion > 0 ? obj.gameVersion : undefined,
    startedAtMs: asFiniteNumber(obj.startedAtMs, Date.now()),
    trackTempC: asFiniteNumber(obj.trackTempC, 28),
    airTempC: asFiniteNumber(obj.airTempC, 22),
    laps,
  };
}

/** Build a clean, filesystem-safe filename for an exported session JSON. */
export function buildExportFilename(session: RecordedSession): string {
  const slug = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'session';
  const date = new Date(session.startedAtMs || Date.now()).toISOString().slice(0, 10);
  return `pitwall-${session.source}-${slug(session.trackName)}-${date}.json`;
}

/** Trigger a browser/webview download of the session as a standalone `.json` file. */
export function downloadSessionJson(session: RecordedSession): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([JSON.stringify(session, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = buildExportFilename(session);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Filter out non-monotonic distance jumps (e.g. pit-exit wraps recorded on
 * out-laps before crossing start/finish) so charts and binary-search delta
 * interpolation stay clean even for previously recorded sessions.
 */
export function sanitizeLapSamples(samples: readonly LapSample[]): LapSample[] {
  if (samples.length <= 1) return [...samples];
  // If a large backward jump occurs early (pit exit wrapping 0.95 -> 0.01),
  // keep the contiguous segment after the last major wrap.
  let start = 0;
  for (let i = 1; i < samples.length; i++) {
    if (samples[i].d + 0.25 < samples[i - 1].d) {
      start = i;
    }
  }
  const out: LapSample[] = [samples[start]];
  for (let i = start + 1; i < samples.length; i++) {
    if (samples[i].d > out[out.length - 1].d) {
      out.push(samples[i]);
    }
  }
  return out;
}

/**
 * Sample a lap at normalized distance `dist` (`0..1`) via binary search + linear
 * interpolation across its recorded samples.
 */
export function interpolateSample(samples: readonly LapSample[], dist: number): LapSample | null {
  if (!samples.length) return null;
  if (samples.length === 1 || dist <= samples[0].d) return samples[0];
  const last = samples[samples.length - 1];
  if (dist >= last.d) return last;

  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].d <= dist) lo = mid;
    else hi = mid;
  }

  const a = samples[lo];
  const b = samples[hi];
  const span = b.d - a.d;
  const f = span > 1e-6 ? (dist - a.d) / span : 0;

  return {
    d: dist,
    t: lerp(a.t, b.t, f),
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
 * Compute cumulative time delta (`cmp - ref`, in seconds) at evenly spaced
 * lap-distance intervals. Negative values mean `cmp` is ahead of `ref`.
 */
export function computeDeltaCurve(
  refLap: RecordedLap,
  cmpLap: RecordedLap,
  steps = 200,
): DeltaPoint[] {
  const refSamples = sanitizeLapSamples(refLap.samples);
  const cmpSamples = sanitizeLapSamples(cmpLap.samples);
  if (!refSamples.length || !cmpSamples.length || steps < 2) return [];
  const startD = Math.max(refSamples[0].d, cmpSamples[0].d);
  const endD = Math.min(refSamples[refSamples.length - 1].d, cmpSamples[cmpSamples.length - 1].d);
  if (endD <= startD) return [];
  const out: DeltaPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const d = startD + (i / steps) * (endD - startD);
    const r = interpolateSample(refSamples, d);
    const c = interpolateSample(cmpSamples, d);
    if (r && c) {
      out.push({ d, deltaS: c.t - r.t });
    }
  }
  return out;
}

/**
 * Return `true` when a lap's monotonic samples cover a full circuit loop
 * (at least ~80% span starting near S/F and finishing near S/F), filtering out
 * 30s pit-exit / ESC-to-garage partial fragments.
 */
export function isCompleteLap(lap: RecordedLap): boolean {
  const clean = sanitizeLapSamples(lap.samples);
  if (clean.length < 15) return false;
  // Joining LMU in the garage can leave the old lap clock running for hours.
  // Distance alone cannot distinguish that out-lap from a flying lap.
  const seconds = lap.lapTimeMs / 1000;
  const first = clean[0].t;
  const last = clean[clean.length - 1].t;
  if (!Number.isFinite(seconds) || seconds < 5 || first < 0 ||
      first > seconds * 0.18 || last - first < seconds * 0.70 ||
      last > seconds * 1.10 ||
      clean.some((s, i) => !Number.isFinite(s.t) || (i > 0 &&
          (s.t < clean[i-1].t || s.t-clean[i-1].t > Math.max(5, seconds*0.1))))) return false;
  const firstD = clean[0].d;
  const lastD = clean[clean.length - 1].d;
  return firstD <= 0.14 && lastD >= 0.86 && lastD - firstD >= 0.78;
}

/**
 * Return `true` when at least one sample carries meaningful Virtual Energy
 * (`> 0.1%`). Cars without Virtual Energy (e.g. LMU GTE/LMP2, iRacing, ACC)
 * often record `ve: 0` on every sample and should display Avg Tyre Temp instead.
 */
export function hasVirtualEnergyData(samples: readonly LapSample[]): boolean {
  return samples.some((s) => s.ve != null && Number.isFinite(s.ve) && s.ve > 0.1);
}

/**
 * Index of the fastest **complete** valid lap (falling back to fastest complete
 * lap, then fastest valid lap, then fastest overall). This prevents aborted
 * 36-second pit-entry fragments from beating real full laps.
 */
export function findBestLapIndex(laps: readonly RecordedLap[]): number {
  if (!laps.length) return -1;

  const pickFastest = (pred: (lap: RecordedLap) => boolean): number => {
    let best = -1;
    for (let i = 0; i < laps.length; i++) {
      if (!pred(laps[i])) continue;
      if (best === -1 || laps[i].lapTimeMs < laps[best].lapTimeMs) best = i;
    }
    return best;
  };

  const completeValid = pickFastest((l) => l.valid && isCompleteLap(l));
  if (completeValid !== -1) return completeValid;
  const completeAny = pickFastest((l) => isCompleteLap(l));
  if (completeAny !== -1) return completeAny;
  const anyValid = pickFastest((l) => l.valid);
  if (anyValid !== -1) return anyValid;
  return pickFastest(() => true);
}

/**
 * Pick the best default Compare (B) lap index paired with `refIdx`: prefers the
 * second-fastest complete valid lap rather than lap 0 (which is often a slow
 * pit out-lap).
 */
export function findSecondBestLapIndex(laps: readonly RecordedLap[], refIdx: number): number {
  if (laps.length <= 1) return Math.max(0, refIdx);

  const pickFastestOther = (pred: (lap: RecordedLap) => boolean): number => {
    let best = -1;
    for (let i = 0; i < laps.length; i++) {
      if (i === refIdx || !pred(laps[i])) continue;
      if (best === -1 || laps[i].lapTimeMs < laps[best].lapTimeMs) best = i;
    }
    return best;
  };

  const completeValid = pickFastestOther((l) => l.valid && isCompleteLap(l));
  if (completeValid !== -1) return completeValid;
  const completeAny = pickFastestOther((l) => isCompleteLap(l));
  if (completeAny !== -1) return completeAny;
  const anyOther = pickFastestOther(() => true);
  return anyOther !== -1 ? anyOther : refIdx;
}

interface ProjectionTransform {
  minX: number;
  maxZ: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

function buildTrackProjection(
  samples: readonly LapSample[],
  width: number,
  height: number,
  padding: number,
): ProjectionTransform | null {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let count = 0;

  for (const s of samples) {
    if (s.x == null || s.z == null || !Number.isFinite(s.x) || !Number.isFinite(s.z)) continue;
    if (s.x < minX) minX = s.x;
    if (s.x > maxX) maxX = s.x;
    if (s.z < minZ) minZ = s.z;
    if (s.z > maxZ) maxZ = s.z;
    count++;
  }

  if (count < 10) return null;
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  if (spanX < 1 && spanZ < 1) return null;

  const usableW = Math.max(1, width - padding * 2);
  const usableH = Math.max(1, height - padding * 2);
  const scale = Math.min(usableW / Math.max(spanX, 1e-6), usableH / Math.max(spanZ, 1e-6));
  const offsetX = padding + (usableW - spanX * scale) / 2;
  const offsetY = padding + (usableH - spanZ * scale) / 2;
  return { minX, maxZ, scale, offsetX, offsetY };
}

/**
 * Project a lap's recorded world `(x, z)` coordinates into an SVG viewBox
 * while preserving true circuit aspect ratio, orientation (+Z = North/Up in
 * DirectX/LMU world space), and centering the outline.
 */
export function projectTrackPoints(
  samples: readonly LapSample[],
  width: number,
  height: number,
  padding = 16,
): TrackPoint[] {
  const proj = buildTrackProjection(samples, width, height, padding);
  if (!proj) return [];
  const out: TrackPoint[] = [];
  for (const s of samples) {
    if (s.x == null || s.z == null || !Number.isFinite(s.x) || !Number.isFinite(s.z)) continue;
    out.push({
      d: s.d,
      x: proj.offsetX + (s.x - proj.minX) * proj.scale,
      y: proj.offsetY + (proj.maxZ - s.z) * proj.scale,
    });
  }
  return out;
}

/**
 * Compute cubic Bezier control points `(c1, c2)` for the Centripetal
 * Catmull-Rom spline (`alpha = 0.5`) spanning `p1 -> p2` with neighbors
 * `p0` and `p3`. Centripetal parameterization guarantees smooth C1 curves
 * with zero cusps or self-intersections even when sample spacing varies.
 */
export function catmullRomBezierControls(
  p0x: number,
  p0y: number,
  p1x: number,
  p1y: number,
  p2x: number,
  p2y: number,
  p3x: number,
  p3y: number,
): [number, number, number, number] {
  const d1 = Math.hypot(p1x - p0x, p1y - p0y);
  const d2 = Math.hypot(p2x - p1x, p2y - p1y);
  const d3 = Math.hypot(p3x - p2x, p3y - p2y);

  if (d2 < 1e-6) {
    return [p1x, p1y, p2x, p2y];
  }

  const d1a = Math.sqrt(Math.max(d1, 1e-6));
  const d2a = Math.sqrt(d2);
  const d3a = Math.sqrt(Math.max(d3, 1e-6));

  const d1a2 = d1a * d1a;
  const d2a2 = d2a * d2a;
  const d3a2 = d3a * d3a;

  const denom1 = 3 * d1a * (d1a + d2a);
  const denom2 = 3 * d3a * (d3a + d2a);

  const c1x =
    d1 > 1e-5 && denom1 > 1e-9
      ? (d1a2 * p2x - d2a2 * p0x + (2 * d1a2 + 3 * d1a * d2a + d2a2) * p1x) / denom1
      : p1x + (p2x - p1x) / 3;
  const c1y =
    d1 > 1e-5 && denom1 > 1e-9
      ? (d1a2 * p2y - d2a2 * p0y + (2 * d1a2 + 3 * d1a * d2a + d2a2) * p1y) / denom1
      : p1y + (p2y - p1y) / 3;

  const c2x =
    d3 > 1e-5 && denom2 > 1e-9
      ? (d3a2 * p1x - d2a2 * p3x + (2 * d3a2 + 3 * d3a * d2a + d2a2) * p2x) / denom2
      : p2x - (p2x - p1x) / 3;
  const c2y =
    d3 > 1e-5 && denom2 > 1e-9
      ? (d3a2 * p1y - d2a2 * p3y + (2 * d3a2 + 3 * d3a * d2a + d2a2) * p2y) / denom2
      : p2y - (p2y - p1y) / 3;

  return [c1x, c1y, c2x, c2y];
}

/**
 * Convert a polyline of 2D points into a smooth SVG cubic Bezier path (`M ... C ...`)
 * using Centripetal Catmull-Rom interpolation.
 */
export function buildSmoothSvgPath(
  points: readonly { x: number; y: number }[],
  closed = false,
): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  if (points.length === 2) {
    return `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)} L${points[1].x.toFixed(1)},${points[1].y.toFixed(1)}`;
  }

  // Deduplicate exact-overlap endpoints when closed so tangents wrap cleanly.
  const pts: { x: number; y: number }[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = pts[pts.length - 1];
    if (Math.hypot(points[i].x - prev.x, points[i].y - prev.y) > 1e-3) {
      pts.push(points[i]);
    }
  }
  const hasDuplicateEnd =
    closed &&
    pts.length > 2 &&
    Math.hypot(pts[pts.length - 1].x - pts[0].x, pts[pts.length - 1].y - pts[0].y) < 1e-2;
  const n = hasDuplicateEnd ? pts.length - 1 : pts.length;
  if (n < 3) {
    return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  }

  const segCount = closed ? n : n - 1;
  const parts: string[] = [`M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`];

  for (let i = 0; i < segCount; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p0 = closed
      ? pts[(i - 1 + n) % n]
      : i > 0
        ? pts[i - 1]
        : { x: 2 * p1.x - p2.x, y: 2 * p1.y - p2.y };
    const p3 = closed
      ? pts[(i + 2) % n]
      : i + 2 < n
        ? pts[i + 2]
        : { x: 2 * p2.x - p1.x, y: 2 * p2.y - p1.y };

    const [c1x, c1y, c2x, c2y] = catmullRomBezierControls(
      p0.x,
      p0.y,
      p1.x,
      p1.y,
      p2.x,
      p2.y,
      p3.x,
      p3.y,
    );
    parts.push(
      `C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`,
    );
  }

  if (closed) parts.push('Z');
  return parts.join(' ');
}

/**
 * Build projected circuit segments coloured by smoothed local time gain/loss
 * between Reference (A) and Compare (B) laps. Negative `rateS` means B gained
 * time on that corner/segment; positive `rateS` means B lost time.
 *
 * `maxAbsRateS` is a robust 90th-percentile scale (with a small floor) so one
 * sharp braking-point outlier cannot wash the rest of the circuit out to grey.
 */
export function computeTrackDeltaSegments(
  refSamples: readonly LapSample[],
  cmpSamples: readonly LapSample[],
  width: number,
  height: number,
  padding = 16,
  steps = 150,
): TrackDeltaMap {
  const proj = buildTrackProjection(refSamples, width, height, padding);
  if (!proj || !cmpSamples.length || steps < 2) {
    return { points: [], segments: [], maxAbsRateS: 0 };
  }

  const startD = Math.max(refSamples[0].d, cmpSamples[0].d);
  const endD = Math.min(refSamples[refSamples.length - 1].d, cmpSamples[cmpSamples.length - 1].d);
  if (endD <= startD) return { points: [], segments: [], maxAbsRateS: 0 };

  const points: TrackPoint[] = [];
  const deltas: number[] = [];

  for (let i = 0; i <= steps; i++) {
    const d = startD + (i / steps) * (endD - startD);
    const r = interpolateSample(refSamples, d);
    const c = interpolateSample(cmpSamples, d);
    if (!r || !c || r.x == null || r.z == null || !Number.isFinite(r.x) || !Number.isFinite(r.z)) {
      continue;
    }
    points.push({
      d,
      x: proj.offsetX + (r.x - proj.minX) * proj.scale,
      y: proj.offsetY + (proj.maxZ - r.z) * proj.scale,
    });
    deltas.push(c.t - r.t);
  }

  const win = Math.min(3, Math.floor(points.length / 10));
  const segments: TrackDeltaSegment[] = [];
  const absRates: number[] = [];

  for (let i = 0; i < points.length - 1; i++) {
    const loIdx = Math.max(0, i - win);
    const hiIdx = Math.min(points.length - 1, i + 1 + win);
    const span = Math.max(1, hiIdx - loIdx);
    const rateS = (deltas[hiIdx] - deltas[loIdx]) / span;
    absRates.push(Math.abs(rateS));
    segments.push({
      x1: points[i].x,
      y1: points[i].y,
      x2: points[i + 1].x,
      y2: points[i + 1].y,
      d: (points[i].d + points[i + 1].d) * 0.5,
      rateS,
    });
  }

  absRates.sort((a, b) => a - b);
  const p90 = absRates.length
    ? absRates[Math.min(absRates.length - 1, Math.floor(absRates.length * 0.9))]
    : 0;
  const maxAbsRateS = Math.max(p90, 0.004);

  return { points, segments, maxAbsRateS };
}

/**
 * Interpolate a projected track position at normalized distance `dist` (`0..1`).
 */
export function interpolateTrackPoint(
  points: readonly TrackPoint[],
  dist: number,
): TrackPoint | null {
  if (!points.length) return null;
  if (points.length === 1 || dist <= points[0].d) return points[0];
  const last = points[points.length - 1];
  if (dist >= last.d) return last;

  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].d <= dist) lo = mid;
    else hi = mid;
  }
  const a = points[lo];
  const b = points[hi];
  const span = b.d - a.d;
  const f = span > 1e-6 ? (dist - a.d) / span : 0;
  return {
    d: dist,
    x: lerp(a.x, b.x, f),
    y: lerp(a.y, b.y, f),
  };
}

/**
 * Find the nearest projected track point to SVG pointer coordinates `(svgX, svgY)`
 * within `maxDistPx` (returns `null` if the pointer is too far from the circuit).
 */
export function findNearestTrackPoint(
  points: readonly TrackPoint[],
  svgX: number,
  svgY: number,
  maxDistPx = 38,
): TrackPoint | null {
  let best: TrackPoint | null = null;
  let bestD2 = maxDistPx * maxDistPx;
  for (const p of points) {
    const dx = p.x - svgX;
    const dy = p.y - svgY;
    const d2 = dx * dx + dy * dy;
    if (d2 <= bestD2) {
      bestD2 = d2;
      best = p;
    }
  }
  return best;
}

// Closed-loop Circuit de la Sarthe-inspired waypoints (world metres, +X = East, +Z = North).
const DEMO_LE_MANS_WAYPOINTS: readonly [number, number][] = [
  [-120, 260],   // Start / Finish straight
  [-80, 680],    // Dunlop sweep
  [40, 900],     // Dunlop chicane
  [180, 820],    // Dunlop bridge / Esses entry
  [330, 960],    // Forest Esses
  [540, 1040],   // Tertre Rouge
  [820, 780],    // Mulsanne straight part 1
  [1120, 470],   // Forza chicane entry
  [1160, 400],   // Forza chicane
  [1240, 340],   // Mulsanne straight part 2
  [1520, 40],    // Michelin chicane entry
  [1540, -40],   // Michelin chicane
  [1620, -120],  // Mulsanne hump
  [1920, -440],  // Mulsanne braking
  [1980, -560],  // Mulsanne corner
  [1620, -740],  // Straight toward Indianapolis
  [1160, -880],  // Indianapolis fast right-left
  [920, -1020],  // Arnage approach
  [780, -960],   // Arnage hairpin
  [640, -680],   // Straight toward Porsche curves
  [440, -400],   // Porsche curves entry
  [310, -320],   // Porsche curves fast left
  [240, -160],   // Corvette curves
  [90, -110],    // Karting
  [-40, -140],   // Ford chicane 1
  [-130, -80],   // Ford chicane 2
  [-140, 60],    // Pit straight entry
  [-120, 260],   // Close loop at S/F
];

function sampleClosedTrackLoop(waypoints: readonly [number, number][], d: number): [number, number] {
  const cumLen: number[] = [0];
  for (let i = 1; i < waypoints.length; i++) {
    const dx = waypoints[i][0] - waypoints[i - 1][0];
    const dy = waypoints[i][1] - waypoints[i - 1][1];
    cumLen.push(cumLen[i - 1] + Math.hypot(dx, dy));
  }
  const total = cumLen[cumLen.length - 1] || 1;
  const target = Math.max(0, Math.min(1, d)) * total;
  let seg = 0;
  while (seg < cumLen.length - 2 && cumLen[seg + 1] < target) {
    seg++;
  }
  const segLen = Math.max(1e-6, cumLen[seg + 1] - cumLen[seg]);
  const f = (target - cumLen[seg]) / segLen;
  return [
    lerp(waypoints[seg][0], waypoints[seg + 1][0], f),
    lerp(waypoints[seg][1], waypoints[seg + 1][1], f),
  ];
}

/**
 * Build a realistic synthetic LMU Hypercar session so the Analysis screen is
 * immediately explorable before the user records their first real stint.
 */
export function generateDemoSession(): RecordedSession {
  // Representative Le Mans corner zones: [centerDist, width, minSpeedKmh, steerSign]
  const corners: [number, number, number, number][] = [
    [0.06, 0.028, 128, 1],  // Dunlop chicane
    [0.18, 0.025, 115, -1], // Tertre Rouge
    [0.34, 0.022, 86, 1],   // Forza chicane
    [0.49, 0.022, 92, -1],  // Michelin chicane
    [0.62, 0.024, 72, 1],   // Mulsanne corner
    [0.74, 0.028, 105, -1], // Indianapolis / Arnage
    [0.86, 0.032, 172, 1],  // Porsche curves
    [0.95, 0.018, 78, -1],  // Ford chicanes
  ];

  const lapSpecs = [
    { lapNumber: 1, paceBias: 1.012, brakeShift: -0.004, valid: true, fuelStart: 78.0, veStart: 96.0 },
    { lapNumber: 2, paceBias: 1.003, brakeShift: -0.001, valid: true, fuelStart: 73.9, veStart: 88.2 },
    { lapNumber: 3, paceBias: 0.996, brakeShift: 0.002, valid: true, fuelStart: 69.8, veStart: 80.5 },
    { lapNumber: 4, paceBias: 1.006, brakeShift: 0.005, valid: false, fuelStart: 65.7, veStart: 72.7 },
  ];

  const trackLenM = 13_626;
  const N = 220;

  const laps: RecordedLap[] = lapSpecs.map((spec) => {
    const samples: LapSample[] = [];
    let elapsedS = 0;
    let maxSpeedKmh = 0;
    let soc = 68;

    for (let i = 0; i <= N; i++) {
      const d = i / N;
      let speed = 328 / spec.paceBias;
      let steer = 0;

      for (const [c, w, apex, sign] of corners) {
        const dist = d - (c + spec.brakeShift);
        const g = Math.exp(-(dist * dist) / (2 * w * w));
        const dip = (328 - apex) * g;
        speed = Math.min(speed, 328 / spec.paceBias - dip);
        steer += sign * g * 125;
      }

      // Look slightly ahead to derive throttle & braking zones
      const dAhead = Math.min(1, d + 0.012);
      let speedAhead = 328 / spec.paceBias;
      for (const [c, w, apex] of corners) {
        const dist = dAhead - (c + spec.brakeShift);
        const g = Math.exp(-(dist * dist) / (2 * w * w));
        speedAhead = Math.min(speedAhead, 328 / spec.paceBias - (328 - apex) * g);
      }

      const deltaV = speedAhead - speed;
      const brk = deltaV < -6 ? Math.min(1, (-deltaV - 6) / 68) : 0;
      const thr = brk > 0.05 ? 0 : Math.min(1, Math.max(0.25, 0.72 + deltaV / 55));

      if (i > 0) {
        const prevSpdMs = Math.max(15, samples[i - 1].spd / 3.6);
        const curSpdMs = Math.max(15, speed / 3.6);
        const avgMs = (prevSpdMs + curSpdMs) * 0.5;
        elapsedS += (trackLenM / N) / avgMs;
      }

      if (speed > maxSpeedKmh) maxSpeedKmh = speed;
      const gear = Math.max(1, Math.min(7, Math.floor(speed / 46) + 1));
      const rpm = Math.min(8_400, 4_100 + ((speed % 46) / 46) * 4_100);
      soc = Math.max(18, Math.min(96, soc + (brk > 0.15 ? 1.8 * brk : -0.35 * thr)));

      const loadHeat = brk * 8 + Math.abs(steer) * 0.06;
      const [wxBase, wzBase] = sampleClosedTrackLoop(DEMO_LE_MANS_WAYPOINTS, d);
      // Slight realistic per-lap lateral line difference (±2.5m through corners)
      // so 2D Ghost Replay immediately visualizes apex & entry line differences.
      const [wxNext, wzNext] = sampleClosedTrackLoop(DEMO_LE_MANS_WAYPOINTS, Math.min(1, d + 0.004));
      const tdx = wxNext - wxBase;
      const tdz = wzNext - wzBase;
      const tLen = Math.hypot(tdx, tdz) || 1;
      const lateralOffsetM = (spec.lapNumber - 2.5) * 1.15 * Math.sin(d * Math.PI * 16);
      const wx = wxBase + (-tdz / tLen) * lateralOffsetM;
      const wz = wzBase + (tdx / tLen) * lateralOffsetM;
      samples.push({
        d,
        t: elapsedS,
        spd: speed,
        rpm,
        g: gear,
        thr,
        brk,
        steer,
        fuel: Math.max(0, spec.fuelStart - d * 4.1),
        tFl: 86 + loadHeat + (steer < 0 ? 3 : 0),
        tFr: 88 + loadHeat + (steer > 0 ? 3 : 0),
        tRl: 92 + loadHeat * 0.8,
        tRr: 91 + loadHeat * 0.8,
        ve: Math.max(0, spec.veStart - d * 7.8),
        soc,
        x: wx,
        z: wz,
      });
    }

    return {
      lapNumber: spec.lapNumber,
      lapTimeMs: elapsedS * 1_000,
      valid: spec.valid,
      fuelUsedL: 4.1,
      maxSpeedKmh,
      samples,
    };
  });

  return {
    id: 'demo_lmu_lemans',
    source: 'lmu',
    trackName: 'Circuit de la Sarthe (Demo)',
    carName: 'Ferrari 499P',
    sessionType: 'race',
    startedAtMs: Date.now() - 1000 * 60 * 18,
    trackTempC: 33,
    airTempC: 24,
    laps,
  };
}
