import {
  interpolateSample,
  sanitizeLapSamples,
  type RecordedLap,
} from './analysisUtils';
import { paceLaps } from './comparison';
import type { CornerSegment } from './ghostReplayUtils';

export interface PaceSample {
  d: number;
  t: number;
  spd: number;
  brk: number;
  thr: number;
  g: number;
  steer?: number;
  x?: number;
  z?: number;
}

// Identical bounds on both traces. Never compare across a telemetry dropout.
export type DrivingPoint = Pick<PaceSample, 't' | 'spd' | 'd' | 'brk'>;

export function paceAt(
  samples: readonly Pick<DrivingPoint, 't' | 'spd' | 'd'>[],
  d: number,
) {
  let lo = 0,
    hi = samples.length - 1;
  if (hi < 1 || d < samples[lo].d || d > samples[hi].d) return null;
  while (hi > lo + 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].d < d) lo = mid;
    else hi = mid;
  }
  const a = samples[lo],
    b = samples[hi];
  if (b.d <= a.d || b.t <= a.t || b.d - a.d > 0.05 || b.t - a.t > 2)
    return null;
  const f = (d - a.d) / (b.d - a.d);
  return { d, t: a.t + f * (b.t - a.t), spd: a.spd + f * (b.spd - a.spd) };
}

// A zone is a deceleration followed by recovery, not an official circuit corner.
// Use speed to locate it: AI throttle and brake scaling varies between cars.
export function paceZones(points: readonly PaceSample[]): CornerSegment[] {
  const regions: CornerSegment[] = [];
  let peak = 0,
    low = 0;
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    if (p.spd < points[low].spd) low = i;
    const drop = points[peak].spd - points[low].spd;
    if (drop >= 25 && p.spd - points[low].spd >= 14) {
      const startD = points[peak].d,
        apexD = points[low].d;
      const jumpD = Math.max(
        points[0].d,
        startD - 0.01,
        regions.at(-1)?.endD ?? 0,
      );
      if (apexD > jumpD && p.d - jumpD >= 0.012)
        regions.push({
          index: regions.length + 1,
          startD,
          apexD,
          jumpD,
          endD: p.d,
          jumpTimeS: paceAt(points, jumpD)?.t ?? points[peak].t,
          refMinSpeedKmh: points[low].spd,
          deltaS: null,
        });
      peak = low = i;
    } else if (p.spd >= points[peak].spd) peak = low = i;
  }
  return regions;
}

// Keep the voice coach, the analysis plot and the profile on identical splits.
// The reference speed minimum is a timing landmark, not a geometric apex.
function passage(points: readonly DrivingPoint[], c: CornerSegment) {
  const start = paceAt(points, c.jumpD);
  const middle = paceAt(points, c.apexD);
  const end = paceAt(points, c.endD);
  if (!start || !middle || !end || !(start.t < middle.t && middle.t < end.t))
    return null;
  let minimum = Math.min(start.spd, middle.spd, end.spd);
  let brake: number | null = null;
  let previous = start;
  let count = 0;
  for (const point of points) {
    if (point.d < c.jumpD) continue;
    if (point.d > c.endD) break;
    if (
      point.t - previous.t > 1.5 ||
      point.t < previous.t ||
      point.d - previous.d > 0.05 ||
      point.d < previous.d
    )
      return null;
    minimum = Math.min(minimum, point.spd);
    if (brake == null && point.d <= c.apexD && point.brk >= 0.22)
      brake = point.d;
    previous = point;
    count++;
  }
  if (count < 3 || end.t - previous.t > 1.5 || !Number.isFinite(minimum))
    return null;
  return { start, middle, end, minimum, brake };
}

export function measureCorner(
  ref: readonly DrivingPoint[],
  driver: readonly DrivingPoint[],
  c: CornerSegment,
) {
  const a = passage(ref, c);
  const b = passage(driver, c);
  if (!a || !b) return null;
  const loss = b.end.t - b.start.t - (a.end.t - a.start.t);
  const entryLoss = b.middle.t - b.start.t - (a.middle.t - a.start.t);
  return {
    ...c,
    loss,
    entryLoss,
    exitLoss: loss - entryLoss,
    minimumSpeed: b.minimum > 0 && a.minimum > 0 ? b.minimum - a.minimum : null,
    exitSpeed: b.end.spd - a.end.spd,
    brakeD: b.brake,
    brakeDelta: b.brake != null && a.brake != null ? b.brake - a.brake : null,
  };
}

export type CornerMeasure = NonNullable<ReturnType<typeof measureCorner>>;
export function coachable(loss: number) {
  return loss >= 0.15 && loss <= 2;
}

export function drivingTip(
  c: Pick<
    CornerMeasure,
    'minimumSpeed' | 'exitSpeed' | 'entryLoss' | 'exitLoss'
  >,
) {
  // Only describe measured differences. In particular a slower exit need not
  // mean the driver was late on the throttle or used the wrong brake pressure.
  const slower = (delta: number | null): delta is number =>
    delta != null && delta <= -5 && delta >= -35;
  if (
    slower(c.exitSpeed) &&
    (c.exitLoss > 0.04 ||
      c.minimumSpeed == null ||
      c.exitSpeed <= c.minimumSpeed - 4)
  )
    return { type: 'exit', speed: Math.round(-c.exitSpeed) } as const;
  if (slower(c.minimumSpeed) && c.entryLoss >= 0.08)
    return { type: 'minimum', speed: Math.round(-c.minimumSpeed) } as const;
  if (c.exitLoss > c.entryLoss && c.exitLoss >= 0.1)
    return { type: 'pickup' } as const;
  if (c.entryLoss >= 0.1) return { type: 'entry' } as const;
  return { type: 'repeat' } as const;
}

export function comparePace(
  ref: readonly PaceSample[],
  driver: readonly PaceSample[],
) {
  const trace = driver.flatMap((p) => {
    const a = paceAt(ref, p.d);
    return a ? [{ d: p.d, delta: p.t - a.t, driver: p.spd, ref: a.spd }] : [];
  });
  const zones = paceZones(ref).flatMap((zone) => {
    const result = measureCorner(ref, driver, zone);
    return result ? [result] : [];
  });
  return { trace, zones };
}

// A personal target only. Stitch the quickest thirds of measured clean laps at
// exact interpolated distance boundaries. Never persist as a completed lap.
export function optimalPace(laps: readonly RecordedLap[]) {
  const valid = paceLaps(laps).filter((l) => l.weather !== 'mixed');
  if (valid.length < 2 || new Set(valid.map((l) => l.weather)).size !== 1)
    return null;
  const traces = valid.map((l) => ({
    samples: sanitizeLapSamples(l.samples),
    ms: l.lapTimeMs,
  }));
  const samples: PaceSample[] = [];
  let elapsed = 0;
  for (let n = 0; n < 3; n++) {
    const from = n / 3,
      to = (n + 1) / 3;
    const best = traces
      .flatMap(({ samples, ms }) => {
        const start = n === 0 ? 0 : interpolateSample(samples, from)?.t;
        const end = n === 2 ? ms / 1000 : interpolateSample(samples, to)?.t;
        if (start == null || end == null) return [];
        return { samples, start, duration: end - start };
      })
      .sort((a, b) => a.duration - b.duration)[0];
    if (!best || !(best.duration > 0)) return null;
    const chunk = best.samples.filter((s) => s.d >= from && s.d < to);
    for (const s of chunk)
      samples.push({
        ...s,
        t: elapsed + s.t - best.start,
        steer: s.steer / 180,
      });
    elapsed += best.duration;
    if (n === 2 && best.samples.at(-1)?.d === 1)
      samples.push({ ...best.samples[best.samples.length - 1], t: elapsed });
  }
  if (samples.some((s, i) => i > 0 && s.t <= samples[i - 1].t)) return null;
  return { samples, lapTimeMs: elapsed * 1000 };
}
