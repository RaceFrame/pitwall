import {
  coachable,
  drivingTip,
  measureCorner,
  type CornerMeasure,
  type DrivingPoint,
} from './referencePace';
import type { CornerSegment } from './ghostReplayUtils';

export interface CoachFocus {
  index: number;
  initial: number;
  latest: number;
  best: number;
  praised: number;
  attempts: number;
  consecutive: number;
  quiet: number;
  tip: ReturnType<typeof drivingTip>['type'];
  late: boolean;
}

export interface CoachProgress {
  focus?: CoachFocus;
  // Only indices for the last three clean laps, never the driving traces.
  recent: number[][];
  completed: number[];
}

export interface CoachUpdate {
  progress: CoachProgress;
  notice?: {
    split: CornerMeasure;
    gain?: number;
    achieved?: boolean;
    next?: CornerMeasure;
  };
}

type Target = {
  samples: readonly DrivingPoint[];
  corners: readonly CornerSegment[];
  trackLengthM: number;
  kind?: string;
};

export function measuredPasses(ref: Target, samples: readonly DrivingPoint[]) {
  return ref.corners.flatMap((c) => {
    if (c.endD >= 1) return [];
    const split = measureCorner(ref.samples, samples, c);
    return split && Math.abs(split.loss) <= 2 ? [split] : [];
  });
}

export function lateOnOwnLap(ref: Target, split: CornerMeasure) {
  return (
    !ref.kind &&
    split.brakeDelta != null &&
    split.brakeDelta * ref.trackLengthM >= 12
  );
}

// Called once per complete, valid lap, with a fixed reference for the whole lap.
export function coachProgress(
  ref: Target,
  samples: readonly DrivingPoint[],
  previous: CoachProgress = { recent: [], completed: [] },
  remindAfter = 4,
): CoachUpdate {
  const splits = measuredPasses(ref, samples);
  if (!splits.length) return { progress: previous };
  const losses = splits.filter((s) => coachable(s.loss));
  const recent = [...previous.recent.slice(-2), losses.map((s) => s.index)];
  const progress: CoachProgress = {
    recent,
    completed: [...previous.completed.slice(-2), 0],
    focus: previous.focus,
  };
  function choose() {
    // When switching, prefer repeated losses over a single large mistake.
    const score = (s: CornerMeasure) =>
      s.loss * recent.filter((lap) => lap.includes(s.index)).length;
    const next = losses
      .filter((s) => !progress.completed.includes(s.index))
      .sort((a, b) => score(b) - score(a))[0];
    progress.focus = next && {
      index: next.index,
      initial: next.loss,
      latest: next.loss,
      best: next.loss,
      praised: next.loss,
      attempts: 0,
      consecutive: 0,
      quiet: 0,
      tip: drivingTip(next).type,
      late: lateOnOwnLap(ref, next),
    };
    return next;
  }
  const old = previous.focus;
  if (!old) {
    const split = choose();
    return { progress, notice: split && { split } };
  }
  const split = splits.find((s) => s.index === old.index);
  if (!split) return { progress };
  const focus: CoachFocus = {
    ...old,
    latest: split.loss,
    best: Math.min(old.best, split.loss),
    attempts: old.attempts + 1,
    consecutive: split.loss <= old.initial / 2 + 1e-6 ? old.consecutive + 1 : 0,
    quiet: old.quiet + 1,
  };
  progress.focus = focus;
  const gain = old.initial - split.loss;
  if (focus.consecutive >= 2) {
    progress.completed[progress.completed.length - 1] = old.index;
    return {
      progress,
      notice: { split, gain, achieved: true, next: choose() },
    };
  }
  if (
    old.praised - split.loss + 1e-6 >= 0.1 ||
    (focus.consecutive && old.best > old.initial / 2)
  ) {
    focus.quiet = 0;
    focus.praised = split.loss;
    return { progress, notice: { split, gain } };
  }
  if (
    focus.quiet >= remindAfter &&
    coachable(split.loss) &&
    !focus.consecutive
  ) {
    focus.quiet = 0;
    focus.tip = drivingTip(split).type;
    focus.late = lateOnOwnLap(ref, split);
    return { progress, notice: { split } };
  }
  return { progress };
}
