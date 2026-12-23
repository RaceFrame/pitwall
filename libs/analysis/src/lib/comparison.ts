import {
  isCompleteLap,
  sanitizeLapSamples,
  type RecordedLap,
  type RecordedSessionSummary as Row,
} from './analysisUtils';
import type { CornerBreakdown } from './stintReport';

export function sameConditions(a: Row, b: Row) {
  return (
    a.source === b.source &&
    a.trackName.trim().toLowerCase() === b.trackName.trim().toLowerCase() &&
    a.carName.trim().toLowerCase() === b.carName.trim().toLowerCase() &&
    a.gameVersion === b.gameVersion &&
    a.sessionType === b.sessionType &&
    (a.weather ?? null) === (b.weather ?? null) &&
    a.weather !== 'mixed'
  );
}

export function usableLap(lap?: RecordedLap) {
  if (
    !lap?.valid ||
    !Number.isFinite(lap.lapTimeMs) ||
    lap.lapTimeMs < 5000 ||
    !isCompleteLap(lap)
  )
    return false;
  const samples = sanitizeLapSamples(lap.samples);
  return (
    samples.every(
      (s, i) =>
        [s.t, s.d, s.spd, s.brk, s.thr].every(Number.isFinite) &&
        s.brk >= 0 &&
        s.brk <= 1 &&
        s.thr >= 0 &&
        s.thr <= 1 &&
        (!i || (s.t >= samples[i - 1].t && s.d - samples[i - 1].d < 0.05)),
    ) && samples[samples.length - 1].t > samples[0].t
  );
}

/** A slow but genuine lap remains inspectable. Do not mix it into race pace or coaching. */
export function paceLaps(laps: readonly RecordedLap[]) {
  const clean = laps.filter(usableLap);
  const best = clean.reduce((ms,lap)=>Math.min(ms,lap.lapTimeMs),Infinity);
  return clean.filter(lap=>lap.lapTimeMs<=best*1.08);
}

export function lapStints(laps: readonly RecordedLap[]) {
  let stint = 1;
  return laps.map((lap, i) => {
    const prev = laps[i - 1];
    if (
      prev &&
      (lap.lapNumber !== prev.lapNumber + 1 ||
        (lap.startedAtMs != null &&
          prev.startedAtMs != null &&
          lap.startedAtMs > prev.startedAtMs + prev.lapTimeMs + 30000) ||
        (lap.samples[0]?.fuel ?? 0) >
          (prev.samples.at(-1)?.fuel ?? Infinity) + 0.5)
    )
      stint++;
    return stint;
  });
}

// Discard outliers, extrapolated endpoints and corners with no measured input/speed difference.
export function strongestLoss(
  corners: CornerBreakdown[],
  a: RecordedLap,
  b: RecordedLap,
) {
  const traces = [a, b].map((l) => sanitizeLapSamples(l.samples));
  return corners
    .filter(
      (c) =>
        c.deltaS >= 0.05 &&
        c.deltaS < 1.5 &&
        c.focus !== 'clean' &&
        traces.every(
          (s) =>
            s[0]?.d <= c.startD &&
            s[s.length - 1]?.d >= c.endD &&
            s.filter((p) => p.d >= c.startD && p.d <= c.endD).length >= 3,
        ),
    )
    .sort((x, y) => y.deltaS - x.deltaS)[0];
}
