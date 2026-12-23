import type { Locale } from '@pitwall/core';
import {
  interpolateSample,
  sanitizeLapSamples,
  type LapSample,
  type RecordedSession,
} from './analysisUtils';
import { paceLaps, usableLap } from './comparison';
import { detectCornerSegments } from './ghostReplayUtils';
import { buildStintReport, type CornerBreakdown } from './stintReport';

export interface Exercise {
  corner: CornerBreakdown;
  refIndex: number;
  exampleIndex: number;
  typicalLossMs: number;
  occurrences: number;
  targetMs: number;
}
export interface Coaching {
  bestMs: number | null;
  score: number | null;
  exercise: Exercise | null;
  targetLapMs: number | null;
  repetitions: number;
}
export interface Progress {
  bestRun: number;
  measured: number;
  hits: number;
  achieved: boolean;
}

function traces(session: RecordedSession) {
  return session.laps.map((lap, index) => ({
    index,
    lap,
    samples:
      usableLap(lap)
        ? sanitizeLapSamples(lap.samples)
        : null,
  }));
}

// Do not extrapolate into a missing section at either end of the trace.
function split(samples: LapSample[], start: number, end: number) {
  if (samples[0].d > start || samples[samples.length - 1].d < end) return null;
  const a = interpolateSample(samples, start);
  const b = interpolateSample(samples, end);
  return a && b && b.t > a.t ? Math.round((b.t - a.t) * 1000) : null;
}

export function buildCoaching(session: RecordedSession, locale?: Locale): Coaching {
  const pace = new Set(paceLaps(session.laps));
  const valid = traces(session)
    .filter(x=>pace.has(x.lap))
    .filter((t): t is typeof t & { samples: LapSample[] } => !!t.samples)
    .sort((a, b) => a.lap.lapTimeMs - b.lap.lapTimeMs);
  const ref = valid[0];
  const bestMs = ref?.lap.lapTimeMs ?? null;
  const result: Coaching = {
    bestMs,
    score: null,
    exercise: null,
    targetLapMs: bestMs == null ? null : Math.round(bestMs * 1.01),
    repetitions: 3,
  };
  if (valid.length < 3 || new Set(valid.map(x => x.lap.weather)).size > 1 || ref.lap.weather === 'mixed') return result;
  let candidate:
    | {
        index: number;
        exampleIndex: number;
        typicalLossMs: number;
        occurrences: number;
        targetMs: number;
      }
    | undefined;
  for (const seg of detectCornerSegments(ref.samples)) {
    const base = split(ref.samples, seg.startD, seg.endD);
    if (base == null) continue;
    const losses = valid
      .slice(1)
      .flatMap((t) => {
        const time = split(t.samples, seg.startD, seg.endD);
        return time == null ? [] : [{ index: t.index, ms: time - base }];
      })
      .sort((a, b) => a.ms - b.ms);
    // Exclude isolated mistakes and extreme traffic/spin deltas.
    const repeated = losses.filter((x) => x.ms >= 50 && x.ms < 1500);
    if (repeated.length < 2 || repeated.length * 2 < valid.length - 1) continue;
    const example = repeated[Math.floor((repeated.length - 1) / 2)];
    if (!candidate || example.ms > candidate.typicalLossMs) {
      candidate = {
        index: seg.index,
        exampleIndex: example.index,
        typicalLossMs: example.ms,
        occurrences: repeated.length,
        targetMs: base + Math.floor(example.ms / 2),
      };
    }
  }
  const report = buildStintReport(
    session,
    ref.lap,
    candidate ? session.laps[candidate.exampleIndex] : undefined,
    locale,
  );
  result.score = report.overallScore;
  const corner = report.corners.find((c) => c.index === candidate?.index);
  if (candidate && corner) {
    result.exercise = { ...candidate, refIndex: ref.index, corner };
    result.targetLapMs = null;
    result.repetitions = 5;
  }
  return result;
}

export function evaluateGoal(
  goal: Coaching,
  session: RecordedSession,
): Progress {
  let hits = 0,
    measured = 0,
    run = 0,
    bestRun = 0;
  const exercise = goal.exercise;
  for (const { lap, index, samples } of traces(session)) {
    if (!samples) {
      run = 0;
      continue;
    }
    const value = exercise
      ? split(samples, exercise.corner.startD, exercise.corner.endD)
      : lap.lapTimeMs;
    if (value == null) {
      run = 0;
      continue;
    }
    measured++;
    const limit = exercise?.targetMs ?? goal.targetLapMs;
    if (limit != null && value > limit) {
      run = 0;
      continue;
    }
    hits++;
    if (index === 0 || lap.lapNumber !== session.laps[index - 1].lapNumber + 1)
      run = 0;
    bestRun = Math.max(bestRun, ++run);
  }
  return { hits, measured, bestRun, achieved: bestRun >= goal.repetitions };
}
