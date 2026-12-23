import {
  sanitizeLapSamples,
  type RecordedLap,
  type LapSample,
} from './analysisUtils';
import { paceLaps } from './comparison';
import {
  coachable,
  measureCorner,
  paceZones,
  type PaceSample,
} from './referencePace';

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return (sorted[mid] + sorted[Math.floor((values.length - 1) / 2)]) / 2;
}
function spread(values: number[]) {
  if (values.length < 3) return null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(
    values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length,
  );
}

// Use only the driver's own throttle. Start at their minimum speed and require
// two consecutive readings to ignore a blip, bounded by the next braking area.
function pickup(
  samples: LapSample[],
  start: number,
  end: number,
  limit: number,
) {
  const window = samples.filter((p) => p.d >= start && p.d <= limit);
  const low = window
    .filter((p) => p.d <= end)
    .reduce<
      LapSample | undefined
    >((best, p) => (!best || p.spd < best.spd ? p : best), undefined);
  if (!low) return null;
  const i = window.indexOf(low);
  for (let j = i; j < window.length - 1; j++) {
    const p = window[j],
      next = window[j + 1];
    if (next.t - p.t > 0.6 || next.t <= p.t) return null;
    if (p.thr >= 0.5 && next.thr >= 0.5) return p.t - low.t;
  }
  return null;
}

type Target = { samples: readonly PaceSample[]; trackLengthM: number };
export function cornerTrends(ref: Target, laps: readonly RecordedLap[]) {
  const attempts = paceLaps(laps).map((lap) => sanitizeLapSamples(lap.samples));
  const zones = paceZones(ref.samples);
  const trends = zones
    .flatMap((c, i) => {
      const limit = Math.min(
        zones[i + 1]?.jumpD ?? 1,
        c.endD + 80 / ref.trackLengthM,
      );
      const passes = attempts.flatMap((samples) => {
        const split = measureCorner(ref.samples, samples, c);
        if (!split || !Number.isFinite(split.loss) || Math.abs(split.loss) > 2)
          return [];
        return [{ split, delay: pickup(samples, c.startD, c.endD, limit) }];
      });
      const losses = passes
        .filter((p) => coachable(p.split.loss))
        .sort((a, b) => a.split.loss - b.split.loss);
      if (
        passes.length < 3 ||
        losses.length < 2 ||
        losses.length * 2 < passes.length
      )
        return [];
      const typical = median(losses.map((x) => x.split.loss));
      const minimum = passes.flatMap((p) =>
        p.split.minimumSpeed == null ? [] : [p.split.minimumSpeed],
      );
      const brakes = passes.flatMap((p) =>
        p.split.brakeD == null ? [] : [p.split.brakeD * ref.trackLengthM],
      );
      const delays = passes.flatMap((p) => (p.delay == null ? [] : [p.delay]));
      const minGap = minimum.length >= 3 ? median(minimum) : null;
      const exitGap = median(passes.map((p) => p.split.exitSpeed));
      return [
        {
          zone: c,
          measured: passes.length,
          hits: losses.length,
          typical,
          // Use the same medians as the readout for speed cues. A one-off
          // speed dip must not become the main drill for the session.
          pattern: {
            entryLoss: median(losses.map((p) => p.split.entryLoss)),
            exitLoss: median(losses.map((p) => p.split.exitLoss)),
            minimumSpeed: minGap,
            exitSpeed: exitGap,
          },
          brakeSpread: spread(brakes),
          minGap,
          pickupTime: delays.length >= 3 ? median(delays) : null,
          exitGap,
          variation: spread(passes.map((p) => p.split.loss)),
        },
      ];
    })
    .sort((a, b) => b.hits * b.typical - a.hits * a.typical);
  return { count: attempts.length, zones: zones.length, trends };
}
