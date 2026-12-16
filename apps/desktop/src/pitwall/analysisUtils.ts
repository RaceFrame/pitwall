/**
 * Post-session telemetry analysis models and pure interpolation/delta math.
 *
 * Types mirror `apps/desktop/src-tauri/src/telemetry/recorder.rs` (serde camelCase).
 */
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
}

export interface RecordedLap {
  lapNumber: number;
  lapTimeMs: number;
  valid: boolean;
  fuelUsedL: number;
  maxSpeedKmh: number;
  samples: LapSample[];
}

export interface RecordedSessionSummary {
  id: string;
  source: SimSource;
  trackName: string;
  carName: string;
  sessionType: SessionType;
  startedAtMs: number;
  lapCount: number;
  bestLapMs: number | null;
}

export interface RecordedSession {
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

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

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

/** Index of the fastest valid lap (or fastest overall if none are valid). */
export function findBestLapIndex(laps: readonly RecordedLap[]): number {
  if (!laps.length) return -1;
  let bestIdx = -1;
  for (let i = 0; i < laps.length; i++) {
    if (!laps[i].valid) continue;
    if (bestIdx === -1 || laps[i].lapTimeMs < laps[bestIdx].lapTimeMs) bestIdx = i;
  }
  if (bestIdx !== -1) return bestIdx;
  bestIdx = 0;
  for (let i = 1; i < laps.length; i++) {
    if (laps[i].lapTimeMs < laps[bestIdx].lapTimeMs) bestIdx = i;
  }
  return bestIdx;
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
