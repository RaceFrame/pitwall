import { t, type Locale } from '@pitwall/core';
import { sampleReferenceAt, type ReferenceSample } from '@pitwall/ui';
import type { TelemetryFrame } from '@pitwall/telemetry';
import type { LiveReference } from './useReferenceLapLoader';

type Sample = Pick<ReferenceSample, 'd' | 't' | 'brk'>;
export type Feedback = { corner: number; loss: number; late: boolean };

// Measure the same distance window in each lap. Skip missing or stale samples.
function crossing(samples: Sample[], d: number) {
  const i = samples.findIndex((s) => s.d >= d);
  if (i < 0) return null;
  const b = samples[i],
    a = samples[i - 1];
  if (b.d === d) return b.t;
  if (!a || b.t <= a.t || b.t - a.t > 1) return null;
  return a.t + ((b.t - a.t) * (d - a.d)) / (b.d - a.d);
}
export function biggestLoss(
  ref: LiveReference,
  samples: Sample[],
): Feedback | null {
  let worst: Feedback | null = null;
  for (const c of ref.corners) {
    if (c.endD >= 1 || c.endD > ref.samples[ref.samples.length - 1].d) continue;
    const start = c.jumpD,
      end = c.endD;
    const from = crossing(samples, start),
      to = crossing(samples, end);
    const a = sampleReferenceAt(ref.samples, start),
      b = sampleReferenceAt(ref.samples, end);
    if (from == null || to == null || !a || !b || b.t <= a.t) continue;
    const loss = to - from - (b.t - a.t);
    if (loss < 0.15 || loss > 2 || loss <= (worst?.loss ?? 0)) continue;
    const brake = (s: Sample[]) =>
      s.find((p) => p.d >= start && p.d <= c.apexD && p.brk >= 0.22);
    const base = brake(ref.samples),
      live = brake(samples);
    const late = !!base && !!live && (live.d - base.d) * ref.trackLengthM >= 12;
    worst = { corner: c.index, loss, late };
  }
  return worst;
}

export function message(f: Feedback, locale: Locale) {
  const seconds = f.loss.toLocaleString(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return t(
    f.late ? 'voice.late' : 'voice.loss',
    { n: f.corner, seconds },
    locale,
  );
}

// Keep only a distance-sampled trace of the current attempt in memory.
export class VoiceLap {
  private lap = -1;
  private points: Sample[] = [];
  private invalid = false;
  private reference?: LiveReference;
  update(frame: TelemetryFrame, ref: LiveReference): Feedback | null {
    const { lap, lapDistPct: d } = frame;
    let result = null;
    if (this.lap !== lap.current || this.reference?.id !== ref.id) {
      if (
        this.reference?.id === ref.id &&
        lap.current === this.lap + 1 &&
        !this.invalid &&
        this.points.length >= 30 &&
        this.points[0].d < 0.05 &&
        this.points[this.points.length - 1].d > 0.95
      ) {
        result = biggestLoss(this.reference, this.points);
      }
      this.reference = ref;
      this.points = [];
      this.invalid = false;
      this.lap = lap.current;
    }
    const last = this.points[this.points.length - 1];
    if (
      frame.endurance?.lapInvalidated ||
      frame.endurance?.speedLimiterActive ||
      frame.field?.some((c) => c.isPlayer && c.inPits)
    )
      this.invalid = true;
    const time = lap.currentMs / 1000;
    if (!this.invalid && time > 0 && (!last || d >= last.d + 0.001)) {
      if (last && (time < last.t || time - last.t > 1.5 || d - last.d > 0.04))
        this.invalid = true;
      else this.points.push({ d, t: time, brk: frame.brake });
    }
    return result;
  }
}
