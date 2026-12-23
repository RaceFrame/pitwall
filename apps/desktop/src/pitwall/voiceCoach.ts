import { t, type Locale } from '@pitwall/core';
import {
  coachable,
  coachProgress,
  cornerLabel,
  drivingTip,
  landmark,
  lateOnOwnLap,
  measuredPasses,
  type CoachFocus,
  type CoachProgress,
  type CornerMeasure,
  type DrivingPoint,
} from '@pitwall/analysis';
import type { SessionFrame, TelemetryFrame } from '@pitwall/telemetry';
import {
  progressKey,
  readProgress,
  saveProgress,
  trackConditions,
} from './coachMemory';
import type { LiveReference } from './useReferenceLapLoader';

export type Feedback = {
  place: string;
  loss: number;
  late: boolean;
  kind?: LiveReference['kind'];
  tip: ReturnType<typeof drivingTip>;
  gain?: number;
  achieved?: boolean;
  nextPlace?: string;
  shortPlace?: string;
};

export function instruction(tip: Feedback['tip'], locale: Locale) {
  return t(
    `tip.${tip.type}`,
    tip.speed != null ? { speed: tip.speed } : undefined,
    locale,
  );
}

export function biggestLoss(
  ref: LiveReference,
  samples: DrivingPoint[],
  locale: Locale = 'en',
): Feedback | null {
  const worst = measuredPasses(ref, samples)
    .filter((s) => coachable(s.loss))
    .sort((a, b) => b.loss - a.loss)[0];
  return worst ? feedback(ref, worst, locale) : null;
}

function feedback(
  ref: LiveReference,
  worst: CornerMeasure,
  locale: Locale,
): Feedback {
  return {
    place: cornerLabel(ref, worst, ref.corners.length, locale, true),
    shortPlace: landmark(ref.trackName, ref.trackLengthM, worst.apexD)?.name,
    loss: worst.loss,
    kind: ref.kind,
    late: lateOnOwnLap(ref, worst),
    tip: drivingTip(worst),
  };
}

export function message(f: Feedback, locale: Locale, compact = false) {
  const place = compact && f.shortPlace ? f.shortPlace : f.place;
  const tenths = Math.round((f.gain ?? f.loss) * 10);
  const time =
    tenths === 1
      ? t('tip.tenth', undefined, locale)
      : tenths < 10
        ? t('tip.tenths', { n: tenths }, locale)
        : tenths === 10
          ? t('tip.second', undefined, locale)
          : t(
              'tip.seconds',
              { n: (tenths / 10).toLocaleString(locale) },
              locale,
            );
  if (f.gain != null) {
    if (compact && f.achieved) {
      return f.nextPlace
        ? t('tip.nextBrief', { place, time, next: f.nextPlace }, locale)
        : t('tip.goalBrief', { place, time }, locale);
    }
    const praise = t(
      f.achieved ? 'tip.achieved' : 'tip.gain',
      { place, time },
      locale,
    );
    return f.nextPlace
      ? praise + ' ' + t('tip.next', { place: f.nextPlace }, locale)
      : praise;
  }
  if (compact) {
    const tip = f.late && !f.kind ? 'late' : f.tip.type;
    const instruction = t(`cue.${tip}`, { place }, locale);
    return t(
      f.kind === 'ai' ? 'tip.briefAi' : 'tip.brief',
      { time, instruction },
      locale,
    );
  }
  const cue = t(
    f.kind === 'ai' ? 'tip.ai' : 'tip.ref',
    { place: f.place, time },
    locale,
  );
  return (
    cue +
    ' ' +
    (f.late ? t('tip.late', undefined, locale) : instruction(f.tip, locale))
  );
}

// Keep only a distance-sampled trace of the current attempt in memory.
export class VoiceLap {
  private lap = -1;
  private points: DrivingPoint[] = [];
  constructor(
    private readonly locale: Locale = 'en',
    private readonly session?: SessionFrame,
    private readonly remindAfter = 4,
  ) {}
  private invalid = false;
  private reference?: LiveReference;
  private weather?: string;
  private key?: string;
  private progress?: CoachProgress;
  private proposed?: CoachFocus;
  private passedBeforeAdvice = false;

  get focus() {
    return this.proposed ?? this.progress?.focus;
  }
  // Don't measure a drill the driver never heard (busy voice, traffic, etc.).
  confirmFocus(focus: CoachFocus | undefined) {
    if (!focus || focus !== this.proposed || !this.progress) return;
    const turn = this.reference?.corners.find((c) => c.index === focus.index);
    this.passedBeforeAdvice =
      !!turn && (this.points.at(-1)?.d ?? 0) >= turn.startD;
    this.progress = { ...this.progress, focus };
    this.proposed = undefined;
    if (this.key) saveProgress(this.key, this.progress);
  }
  get invalidLap() {
    return this.invalid;
  }

  private finish(ref: LiveReference): Feedback | null {
    const { progress, notice } = coachProgress(
      ref,
      this.points,
      this.progress,
      this.remindAfter,
    );
    this.proposed =
      progress.focus?.attempts === 0 && notice ? progress.focus : undefined;
    const confirmed = this.proposed
      ? { ...progress, focus: undefined }
      : progress;
    if (this.key && confirmed !== this.progress)
      saveProgress(this.key, confirmed);
    this.progress = confirmed;
    if (!notice) return null;
    return {
      ...feedback(ref, notice.split, this.locale),
      gain: notice.gain,
      achieved: notice.achieved,
      nextPlace:
        notice.next &&
        (landmark(ref.trackName, ref.trackLengthM, notice.next.apexD)?.name ??
          cornerLabel(ref, notice.next, ref.corners.length, this.locale, true)),
    };
  }

  update(
    frame: TelemetryFrame,
    ref: LiveReference,
    announcing?: CoachFocus,
  ): Feedback | null {
    const { lap, lapDistPct: d } = frame;
    const weather = trackConditions(frame);
    if (
      this.reference?.id !== ref.id ||
      this.reference.kind !== ref.kind ||
      this.reference.lapTimeMs !== ref.lapTimeMs ||
      this.weather !== weather
    ) {
      this.reference = ref;
      this.proposed = undefined;
      this.weather = weather;
      this.key = this.session && progressKey(this.session, weather, ref);
      this.progress = this.key ? readProgress(this.key) : undefined;
      this.lap = -1;
    }
    let result = null;
    if (this.lap !== lap.current) {
      if (
        lap.current === this.lap + 1 &&
        // A cue for turn one can start on the previous lap. Keep that
        // proposal alive until speech ends, without scoring the old lap.
        !(this.proposed && this.proposed === announcing) &&
        !this.passedBeforeAdvice &&
        frame.source === 'lmu' &&
        !this.invalid &&
        (lap.serverLastValid == null
          ? !lap.timingUnavailable
          : lap.serverLastValid &&
            lap.lastMs != null &&
            Math.abs(lap.lastMs - (this.points.at(-1)?.t ?? 0) * 1000) <=
              1500) &&
        this.points.length >= 30 &&
        this.points[0].t < ref.lapTimeMs * 0.00015 &&
        this.points[this.points.length - 1].t > ref.lapTimeMs * 0.0006 &&
        this.points[this.points.length - 1].t < ref.lapTimeMs * 0.0015 &&
        this.points[0].d < 0.05 &&
        this.points[this.points.length - 1].d > 0.95
      ) {
        result = this.finish(ref);
      }
      this.points = [];
      this.passedBeforeAdvice = false;
      this.invalid = false;
      this.lap = lap.current;
    }
    const last = this.points[this.points.length - 1];
    // Like the recorder, use the official flags for validity. A brief
    // limiter pulse mutes the radio but does not disqualify an entire lap.
    if (
      frame.source !== 'lmu' ||
      !(d >= 0 && d <= 1) ||
      !Number.isFinite(lap.currentMs) ||
      !Number.isFinite(frame.speedMs) ||
      !Number.isFinite(frame.brake) ||
      (lap.serverLastValid == null &&
        (lap.timingUnavailable || frame.endurance?.lapInvalidated)) ||
      frame.field?.some((c) => c.isPlayer && c.inPits)
    )
      this.invalid = true;
    const time = lap.currentMs / 1000;
    // At Spa the scoring counter advanced while distance was still just
    // behind the line (negative metres normalised to 0.9998). Don't seed
    // the new trace with that point or all subsequent distances look older.
    if (!last && time < 1 && d > 0.95) return result;
    if (!this.invalid && time > 0 && (!last || d >= last.d + 0.001)) {
      if (last && (time < last.t || time - last.t > 1.5 || d - last.d > 0.04))
        this.invalid = true;
      else
        this.points.push({
          d,
          t: time,
          brk: frame.brake,
          spd: frame.speedMs * 3.6,
        });
    }
    return result;
  }
}
