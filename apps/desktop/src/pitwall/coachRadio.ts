import { cornerDirection, landmark, type CoachFocus } from '@pitwall/analysis';
import { t, type Locale } from '@pitwall/core';
import type { TelemetryFrame } from '@pitwall/telemetry';
import { forwardDist } from '@pitwall/ui';
import type { LiveReference } from './useReferenceLapLoader';
import { message, type Feedback } from './voiceCoach';

export const chatter = {
  quiet: { intervalMs: 45000, reminderLaps: 6, approachLaps: 0 },
  normal: { intervalMs: 25000, reminderLaps: 4, approachLaps: 2 },
  frequent: { intervalMs: 15000, reminderLaps: 3, approachLaps: 1 },
};
type Level = typeof chatter.normal;

type RadioFrame = Pick<
  TelemetryFrame,
  | 'source'
  | 'speedMs'
  | 'gear'
  | 'brake'
  | 'steeringAngle'
  | 'lapDistPct'
  | 'displayLapDistPct'
  | 'timestamp'
  | 'endurance'
  | 'weather'
  | 'field'
  | 'radar'
> & { lap: Pick<TelemetryFrame['lap'], 'current' | 'timingUnavailable'> };

const straightLimit = 0.18;

export function clearToSpeak(f: RadioFrame, steeringLimit = straightLimit) {
  return (
    f.source === 'lmu' &&
    f.speedMs > 15 &&
    f.gear >= 0 &&
    f.brake < 0.04 &&
    Math.abs(f.steeringAngle) < steeringLimit &&
    !f.lap.timingUnavailable &&
    !f.endurance?.lapInvalidated &&
    !f.endurance?.speedLimiterActive &&
    !f.endurance?.tcActive &&
    !f.endurance?.absActive &&
    !(f.weather && f.weather.yellowFlagState > 0) &&
    !f.weather?.sectorFlags.some((flag) => flag === 1) &&
    !f.radar?.some((car) => Math.abs(car.dz) < 18 && Math.abs(car.dx) < 8) &&
    !f.field?.some((c) => c.isPlayer && c.inPits)
  );
}

// Allow a momentary steering correction during speech already in progress.
// Braking, traffic, flags, assists and pronounced steering still cut it at once.
export function keepSpeaking(
  f: RadioFrame,
  speech: { started: boolean; correctionSince?: number },
) {
  if (!speech.started) return clearToSpeak(f);
  if (!clearToSpeak(f, 0.22)) return false;
  if (Math.abs(f.steeringAngle) < straightLimit) {
    speech.correctionSince = undefined;
    return true;
  }
  speech.correctionSince ??= f.timestamp;
  return f.timestamp - speech.correctionSince < 160;
}

// Aim for the start of deceleration. AI pedal positions never enter the estimate.
function nextTurn(f: RadioFrame, ref: LiveReference) {
  const d = f.displayLapDistPct ?? f.lapDistPct;
  let distance = Infinity;
  let turn;
  for (const c of ref.corners) {
    if (d >= c.startD && d <= c.endD) return;
    const ahead = forwardDist(d, c.startD);
    if (ahead < distance) {
      distance = ahead;
      turn = c;
    }
  }
  if (!turn) return;
  return {
    turn,
    seconds: (distance * ref.trackLengthM) / f.speedMs,
    lap: f.lap.current + Number(turn.startD < f.lapDistPct),
  };
}

export class CoachRadio {
  private last = -Infinity;
  private nextLap = 0;
  private pending?: { feedback: Feedback; lap: number; expires: number };
  private clearSince?: number;
  private checkAt = 0;
  constructor(
    private readonly locale: Locale,
    private readonly level: Level,
  ) {}

  update(
    frame: RadioFrame,
    ref: LiveReference,
    focus: CoachFocus | undefined,
    feedback: Feedback | null,
    speak: (text: string, onStart: () => void) => void,
  ) {
    const now = frame.timestamp;
    if (feedback) {
      this.clearSince = undefined;
      // A short start/finish straight may not leave time for a full debrief.
      this.pending = {
        feedback,
        lap: frame.lap.current,
        expires: now + 35000,
      };
    }
    if (
      this.pending &&
      (this.pending.lap !== frame.lap.current || now > this.pending.expires)
    )
      this.pending = undefined;
    if (!this.pending && (!focus || !this.level.approachLaps)) return;
    if (
      now - this.last < this.level.intervalMs ||
      (!feedback && now < this.checkAt)
    )
      return;
    this.checkAt = now + 100;
    const next = clearToSpeak(frame) && nextTurn(frame, ref);
    if (!next) {
      this.clearSince = undefined;
      return;
    }
    if (this.pending && next.seconds >= 6) {
      // A moment of zero steering between two bends is not a straight.
      this.clearSince ??= now;
      if (now - this.clearSince < 700) return;
      this.clearSince = undefined;
      const text = message(
        this.pending.feedback,
        this.locale,
        next.seconds < 10,
      );
      // Queuing can be cancelled before the first sound. Only a started
      // utterance consumes the debrief and the radio cooldown.
      speak(text, () => {
        this.last = now;
        this.pending = undefined;
      });
      return;
    }
    this.clearSince = undefined;
    if (
      !focus ||
      !this.level.approachLaps ||
      next.lap < this.nextLap ||
      focus.consecutive ||
      next.seconds < 3.5 ||
      next.seconds > 5.5
    )
      return;
    const target = ref.corners.find((c) => c.index === focus.index);
    if (!target) return;
    const name = landmark(ref.trackName, ref.trackLengthM, target.apexD)?.name;
    // For linked turns like Ferradura / Laranjinha there is no straight
    // between them. Only brief the second one early if we can name it.
    if (
      next.turn.index !== focus.index &&
      (!name ||
        target.index !== next.turn.index + 1 ||
        target.startD < next.turn.endD ||
        (target.startD - next.turn.endD) * ref.trackLengthM > 90)
    )
      return;
    const side = name ? null : cornerDirection(ref, target.apexD);
    const place =
      name ??
      t(
        side === 'tip.left'
          ? 'cue.left'
          : side === 'tip.right'
            ? 'cue.right'
            : 'cue.turn',
        undefined,
        this.locale,
      );
    const tip = focus.late && !ref.kind ? 'late' : focus.tip;
    speak(t(`cue.${tip}`, { place }, this.locale), () => {
      this.last = now;
      this.nextLap = next.lap + this.level.approachLaps;
      this.pending = undefined;
    });
  }
}
