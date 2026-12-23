import { readFileSync } from 'node:fs';
import {
  coachProgress,
  paceZones,
  usableLap,
  type CoachProgress,
  type RecordedSession,
} from '@pitwall/analysis';
import {
  emptyFrame,
  type EnduranceInfo,
  type SessionFrame,
} from '@pitwall/telemetry';
import { fitsAi, type AiRow } from './challenge';
import { memoryKey, progressKey, readProgress } from './coachMemory';
import type { LiveReference } from './useReferenceLapLoader';
import { biggestLoss, message, VoiceLap } from './voiceCoach';
import { chatter, clearToSpeak, CoachRadio, keepSpeaking } from './coachRadio';

const session: SessionFrame = {
  source: 'lmu',
  trackName: 'Test',
  carName: 'Test',
  sessionType: 'practice',
  gameVersion: 1,
  totalLaps: null,
  trackTempC: 25,
  airTempC: 20,
};
const samples = Array.from({ length: 201 }, (_, i) => ({
  d: i / 200,
  t: i / 2 + 0.01,
  spd: Math.min(180, 90 + Math.min(Math.abs(i - 60), Math.abs(i - 150)) * 6),
  brk: 0,
  thr: 0,
  g: 3,
}));
const ref: LiveReference = {
  ...session,
  trackLengthM: 5000,
  label: 'AI',
  kind: 'ai',
  id: 'ai-test',
  lapTimeMs: 100000,
  samples,
  corners: paceZones(samples),
};
const pass = (a: number, b: number) =>
  samples.map((p, i) => ({
    ...p,
    t: p.t + (i >= 59 ? a : 0) + (i >= 149 ? b : 0),
  }));

afterEach(() => localStorage.clear());

it('tracks the assigned split through small and negative losses, confirms twice and rotates', () => {
  const start = coachProgress(ref, pass(0.5, 0.2));
  expect(start.notice?.split.index).toBe(1);
  const same = coachProgress(ref, pass(0.5, 0.7), start.progress);
  expect(same.notice).toBeUndefined();
  expect(same.progress.focus?.index).toBe(1);
  const better = coachProgress(ref, pass(0.3, 0.7), same.progress);
  expect(better.notice?.gain).toBeCloseTo(0.2);
  const first = coachProgress(ref, pass(0.1, 0.7), better.progress);
  expect(first.progress.focus?.consecutive).toBe(1);
  const miss = coachProgress(ref, pass(0.4, 0.7), first.progress);
  expect(miss.progress.focus?.consecutive).toBe(0);
  const again = coachProgress(ref, pass(0.1, 0.7), miss.progress);
  const done = coachProgress(ref, pass(-0.1, 0.3), again.progress);
  expect(done.notice?.achieved).toBe(true);
  expect(done.notice?.gain).toBeCloseTo(0.6);
  expect(done.progress.focus?.index).toBe(2);
  expect(done.progress.focus?.initial).toBeCloseTo(0.3);
  const once = coachProgress(ref, pass(0.7, 0), done.progress);
  const twice = coachProgress(ref, pass(0.7, 0), once.progress);
  expect(twice.progress.focus).toBeUndefined();
  expect(twice.notice?.next).toBeUndefined();
});

it('does not score a missing passage or an implausible gain and spaces reminders', () => {
  const first = coachProgress(ref, pass(0.5, 0.2)).progress;
  expect(coachProgress(ref, pass(-3, 0.5), first).progress.focus).toEqual(
    first.focus,
  );
  const gap = pass(0, 0.4).filter((p) => p.d < 0.22 || p.d > 0.31);
  expect(coachProgress(ref, gap, first).progress.focus).toEqual(first.focus);
  let progress = first;
  for (let i = 1; i <= 5; i++) {
    const result = coachProgress(ref, pass(0.5, 0.2), progress);
    expect(!!result.notice).toBe(i === 4);
    progress = result.progress;
  }
});

it('recognizes cumulative small improvements without praising the same gain twice', () => {
  const first = coachProgress(ref, pass(0.6, 0.2));
  const small = coachProgress(ref, pass(0.54, 0.2), first.progress);
  expect(small.notice).toBeUndefined();
  const better = coachProgress(ref, pass(0.49, 0.2), small.progress);
  expect(better.notice?.gain).toBeCloseTo(0.11);
  expect(
    coachProgress(ref, pass(0.49, 0.2), better.progress).notice,
  ).toBeUndefined();
});

const base = emptyFrame('lmu');
const focus = coachProgress(ref, pass(0.5, 0.2)).progress.focus;
if (!focus) throw Error('Missing test exercise');
const approach = {
  ...base,
  speedMs: 50,
  gear: 5,
  timestamp: 100000,
  lapDistPct: ref.corners[0].startD - 200 / ref.trackLengthM,
};
function speakingRadio() {
  return vi.fn((_text: string, start: () => void) => start());
}
it('speaks ahead of deceleration once per permitted lap and never derives braking from AI inputs', () => {
  const radio = new CoachRadio('fr', chatter.normal);
  const speak = speakingRadio();
  const update = (ms: number, current: number, speedMs = 50) =>
    radio.update(
      { ...approach, speedMs, timestamp: ms, lap: { ...base.lap, current } },
      ref,
      { ...focus, late: true, tip: 'minimum' },
      null,
      speak,
    );
  update(1000, 1, 25);
  update(1500, 1, 75);
  expect(speak).not.toHaveBeenCalled();
  update(1800, 1);
  expect(speak).toHaveBeenCalledWith(
    'Prochain virage, garde de l’élan à la corde.',
    expect.any(Function),
  );
  update(32000, 1);
  update(100000, 2);
  expect(speak).toHaveBeenCalledOnce();
  update(200000, 3);
  expect(speak).toHaveBeenCalledTimes(2);
  new CoachRadio('en', chatter.quiet).update(approach, ref, focus, null, speak);
  expect(speak).toHaveBeenCalledTimes(2);
});

it('skips unsafe phases, intervening corners, and an approach too close to a debrief', () => {
  const speak = speakingRadio();
  const radio = new CoachRadio('en', chatter.frequent);
  for (const change of [
    { brake: 0.1 },
    { steeringAngle: -0.3 },
    { speedMs: 7 },
    { gear: -1 },
    { source: 'mock' },
    { lap: { ...base.lap, timingUnavailable: true } },
    { endurance: { lapInvalidated: true } },
    { endurance: { speedLimiterActive: true } },
    { endurance: { absActive: true } },
    { endurance: { tcActive: true } },
    { weather: { yellowFlagState: 1 } },
    { weather: { sectorFlags: [0, 1, 0] } },
    { radar: [{ dx: 3, dz: -5 }] },
    { field: [{ isPlayer: true, inPits: true }] },
  ])
    expect(clearToSpeak({ ...approach, ...change } as typeof approach)).toBe(
      false,
    );
  const speech = {
    place: 'First turn',
    tip: { type: 'entry' as const },
    loss: 0.4,
    late: false,
  };
  radio.update(
    { ...approach, lapDistPct: 0, brake: 0.4 },
    ref,
    focus,
    speech,
    speak,
  );
  expect(speak).not.toHaveBeenCalled();
  radio.update(
    { ...approach, lapDistPct: 0, timestamp: 101000 },
    ref,
    focus,
    null,
    speak,
  );
  expect(speak).not.toHaveBeenCalled();
  radio.update(
    { ...approach, lapDistPct: 0, timestamp: 101700 },
    ref,
    focus,
    null,
    speak,
  );
  expect(speak).toHaveBeenCalledOnce();
  radio.update({ ...approach, timestamp: 113000 }, ref, focus, null, speak);
  radio.update(
    { ...approach, timestamp: 118000 },
    ref,
    { ...focus, index: 2 },
    null,
    speak,
  );
  expect(speak).toHaveBeenCalledOnce();
  radio.update({ ...approach, timestamp: 120000 }, ref, focus, null, speak);
  expect(speak).toHaveBeenCalledTimes(2);
});

it('tolerates only brief small corrections during speech, never under braking', () => {
  const speech = { started: true };
  const correction = { ...approach, steeringAngle: 11 * Math.PI / 180, timestamp: 2000 };
  expect(clearToSpeak(correction)).toBe(false);
  expect(keepSpeaking(correction, { started: false })).toBe(false);
  expect(keepSpeaking(correction, speech)).toBe(true);
  expect(keepSpeaking({ ...correction, timestamp: 2160 }, speech)).toBe(false);
  expect(keepSpeaking({ ...correction, steeringAngle: 0 }, speech)).toBe(true);
  expect(keepSpeaking({ ...correction, brake: 0.1 }, speech)).toBe(false);
  expect(keepSpeaking({ ...correction, steeringAngle: -0.3 }, speech)).toBe(false);
});

it('handles the start line wrap once and drops a missed window instead of queuing speech', () => {
  const speak = speakingRadio();
  const radio = new CoachRadio('en', chatter.frequent);
  const early = { ...ref, corners: [{ ...ref.corners[0], startD: 0.02 }] };
  radio.update({ ...approach, lapDistPct: 0.98 }, early, focus, null, speak);
  radio.update(
    {
      ...approach,
      lapDistPct: 0.01,
      timestamp: 130000,
      lap: { ...base.lap, current: 2 },
    },
    early,
    focus,
    null,
    speak,
  );
  expect(speak).toHaveBeenCalledOnce();
  const busy = vi.fn(() => false);
  radio.update(
    {
      ...approach,
      lapDistPct: 0.98,
      timestamp: 190000,
      lap: { ...base.lap, current: 2 },
    },
    early,
    focus,
    null,
    busy,
  );
  expect(busy).toHaveBeenCalledOnce();
  radio.update(
    {
      ...approach,
      lapDistPct: 0.99,
      timestamp: 191000,
      lap: { ...base.lap, current: 2 },
    },
    early,
    focus,
    null,
    speak,
  );
  expect(speak).toHaveBeenCalledOnce();
});
function drive(
  lap: VoiceLap,
  n: number,
  loss: number,
  invalid = false,
  announcing?: typeof focus,
  limiter = false,
  serverLastValid?: boolean,
) {
  for (const [i, p] of pass(loss, 0.25).entries()) {
    lap.update(
      {
        ...base,
        speedMs: p.spd / 3.6,
        lapDistPct: p.d,
        endurance:
          limiter && i === 60
            ? ({ speedLimiterActive: true } as EnduranceInfo)
            : undefined,
        lap: {
          ...base.lap,
          current: n,
          currentMs: p.t * 1000,
          serverLastValid: serverLastValid == null ? undefined : false,
          timingUnavailable: invalid && i === 60,
        },
      },
      ref,
    );
  }
  return lap.update(
    {
      ...base,
      lap: {
        ...base.lap,
        current: n + 1,
        serverLastValid,
        lastMs: serverLastValid ? 100000 : null,
      },
    },
    ref,
    announcing,
  );
}

it('waits for the first post-line point when LMU increments the lap before distance wraps', () => {
  const lap = new VoiceLap('fr', session);
  lap.update({
    ...base,
    lapDistPct: 0.9998,
    lap: { ...base.lap, current: 2, currentMs: 21, serverLastValid: false },
  }, ref);
  expect(drive(lap, 2, 0.5, false, undefined, false, true)?.loss).toBeCloseTo(0.5);
});

it('waits for online scoring and keeps the offline invalidation rules', () => {
  const online = new VoiceLap('fr', session);
  expect(drive(online, 1, 0.5, true, undefined, false, true)?.loss).toBeCloseTo(
    0.5,
  );
  online.confirmFocus(online.focus);
  expect(drive(online, 2, 0.1, false, undefined, false, false)).toBeNull();
  expect(online.focus?.attempts).toBe(0);
  expect(drive(online, 3, 0.1, true, undefined, false, true)?.gain).toBeCloseTo(
    0.4,
  );
});

it('keeps the announced focus across the line, then saves it only after delivery', () => {
  const lap = new VoiceLap('fr', session);
  drive(lap, 1, 0.5);
  const key = progressKey(session, undefined, ref);
  const announcement = lap.focus;
  expect(drive(lap, 2, 0.1, false, announcement)).toBeNull();
  expect(readProgress(key)?.focus).toBeUndefined();
  lap.confirmFocus(announcement);
  expect(readProgress(key)?.focus).toMatchObject({ index: 1, attempts: 0 });
  const resumed = new VoiceLap('fr', session);
  expect(drive(resumed, 3, 0.2, false, undefined, true)?.gain).toBeCloseTo(0.3);
  expect(readProgress(key)?.focus?.attempts).toBe(1);
});

it('does not count an undelivered suggestion as a completed coaching assignment', () => {
  const lap = new VoiceLap('fr', session);
  drive(lap, 1, 0.5);
  const key = progressKey(session, undefined, ref);
  expect(readProgress(key)?.focus).toBeUndefined();
  const stale = lap.focus;
  expect(drive(lap, 2, 0.2)?.gain).toBeUndefined();
  lap.confirmFocus(stale);
  expect(readProgress(key)?.focus).toBeUndefined();
});

it('does not claim a gain for a turn already passed when the driver heard the advice', () => {
  const lap = new VoiceLap('fr', session);
  drive(lap, 1, 0.6);
  for (const [i, p] of pass(0.1, 0.3).entries()) {
    lap.update(
      {
        ...base,
        speedMs: p.spd / 3.6,
        lapDistPct: p.d,
        lap: { ...base.lap, current: 2, currentMs: p.t * 1000 },
      },
      ref,
    );
    if (i === 100) lap.confirmFocus(lap.focus);
  }
  expect(
    lap.update({ ...base, lap: { ...base.lap, current: 3 } }, ref),
  ).toBeNull();
  expect(lap.focus?.attempts).toBe(0);
  expect(drive(lap, 3, 0.1)?.gain).toBeCloseTo(0.5);
});

it('resumes across sessions and languages, ignores invalid laps and isolates incompatible contexts', () => {
  const lap = new VoiceLap('fr', session);
  expect(drive(lap, 2, 0.5)?.loss).toBeCloseTo(0.5);
  lap.confirmFocus(lap.focus);
  const key = progressKey(session, undefined, ref);
  const saved = localStorage.getItem(memoryKey);
  expect(saved).not.toContain('samples');
  expect(drive(lap, 3, 0, true)).toBeNull();
  expect(localStorage.getItem(memoryKey)).toEqual(saved);
  expect(readProgress(progressKey(session, 'wet', ref))).toBeUndefined();
  expect(
    readProgress(progressKey({ ...session, carName: 'New' }, undefined, ref)),
  ).toBeUndefined();
  expect(
    readProgress(progressKey(session, undefined, { ...ref, id: 'another' })),
  ).toBeUndefined();
  expect(readProgress(key, '{')).toBeUndefined();
  const resumed = new VoiceLap('en', { ...session });
  const better = drive(resumed, 1, 0.2);
  if (!better) throw Error('Expected progress');
  expect(message(better, 'en')).toContain('3 tenths');
  expect(drive(resumed, 2, 0.3)).toBeNull();
  drive(resumed, 3, 0.2);
  const done = drive(resumed, 4, 0.2);
  if (!done) throw Error('Expected new focus');
  expect(message(done, 'fr')).toMatch(
    /Objectif atteint.*3 dixièmes.*Prochain objectif/,
  );
  expect(message(done, 'fr', true)).toContain('3 dixièmes. Maintenant,');
  expect(message(done, 'en', true)).toContain('3 tenths. Next up,');
  resumed.confirmFocus(resumed.focus);
  expect(readProgress(key)?.focus?.index).toBe(2);
});

const stint = process.env.PITWALL_INTERLAGOS_STINT;
const rival = process.env.PITWALL_INTERLAGOS_RIVAL;
const liveStint = process.env.PITWALL_LIVE_STINT;
const liveRival = process.env.PITWALL_LIVE_RIVAL;
it.skipIf(!liveStint || !liveRival)(
  'waits until the straight after Curva do Sol on the recorded Mercedes stint',
  () => {
    if (!liveStint || !liveRival) return;
    const s: RecordedSession = JSON.parse(readFileSync(liveStint, 'utf8'));
    const ai: AiRow & LiveReference = JSON.parse(
      readFileSync(liveRival, 'utf8'),
    );
    const target = {
      ...ai,
      kind: 'ai' as const,
      corners: paceZones(ai.samples),
    };
    const usable = s.laps.filter(usableLap);
    expect(usable.map((l) => l.lapNumber)).toEqual([3, 4, 5]);
    for (const lap of usable) {
      expect(fitsAi(ai, { ...s, weather: lap.weather })).toBe(true);
    }
    // Check the measured splits independently of live speech delivery.
    const first = coachProgress(target, usable[0].samples);
    const second = coachProgress(target, usable[1].samples, first.progress);
    const third = coachProgress(target, usable[2].samples, second.progress);
    expect(first.progress.focus?.index).toBe(3);
    expect(first.progress.focus?.initial).toBeCloseTo(0.428, 3);
    expect(second.progress.focus?.latest).toBeCloseTo(0.107, 3);
    expect(third.notice?.split.loss).toBeCloseTo(0.104, 3);
    expect(third.notice?.achieved).toBe(true);
    expect(third.notice?.next?.index).toBe(4);
    // The failed radio call was based on lap 4. Replay the recorded inputs
    // from lap 5, without assuming any radar, assists or speech duration.
    const feedback = biggestLoss(target, usable[1].samples, 'fr');
    expect(feedback?.shortPlace).toBe('S do Senna');
    const lap = usable[2];
    if (lap.startedAtMs == null) throw Error('Missing lap timestamp');
    const radio = new CoachRadio('fr', chatter.normal);
    const calls: { text: string; seconds: number; beforeBrake: number }[] = [];
    for (const [i, p] of lap.samples.entries()) {
      radio.update(
        {
          source: s.source,
          speedMs: p.spd / 3.6,
          gear: p.g,
          brake: p.brk,
          steeringAngle: (p.steer * Math.PI) / 180,
          lapDistPct: p.d,
          timestamp: lap.startedAtMs + p.t * 1000,
          lap: { current: lap.lapNumber },
        },
        target,
        undefined,
        i === 0 ? feedback : null,
        (text, start) => {
          start();
          const brake = lap.samples.find(
            (point) => point.t > p.t && point.brk >= 0.04,
          );
          if (!brake) throw Error('Missing braking point');
          calls.push({ text, seconds: p.t, beforeBrake: brake.t - p.t });
        },
      );
    }
    console.info('Interlagos — recorded debrief window', calls);
    expect(calls).toHaveLength(1);
    expect(calls[0].text).toContain('S do Senna');
    expect(calls[0].text).toContain('IA');
    expect(calls[0].seconds).toBeGreaterThan(18);
    expect(calls[0].beforeBrake).toBeGreaterThan(6);
  },
);

it.skipIf(!stint || !rival)(
  'follows the same measured split on the recorded Interlagos stint',
  () => {
    if (!stint || !rival) return;
    const s: RecordedSession = JSON.parse(readFileSync(stint, 'utf8'));
    const ai: AiRow & LiveReference = JSON.parse(readFileSync(rival, 'utf8'));
    const target = {
      ...ai,
      kind: 'ai' as const,
      corners: paceZones(ai.samples),
    };
    let progress: CoachProgress | undefined;
    const passes = [];
    const calls: { text: string; seconds: number }[] = [];
    const radio = new CoachRadio('fr', chatter.normal);
    for (const lap of s.laps.filter(usableLap)) {
      expect(fitsAi(ai, { ...s, weather: lap.weather })).toBe(true);
      // Only replay recorded channels. These JSON laps have no radar or flags.
      if (lap.startedAtMs != null && progress?.focus) {
        for (const p of lap.samples) {
          radio.update(
            {
              source: s.source,
              speedMs: p.spd / 3.6,
              gear: p.g,
              brake: p.brk,
              steeringAngle: (p.steer * Math.PI) / 180,
              lapDistPct: p.d,
              timestamp: lap.startedAtMs + p.t * 1000,
              lap: { current: lap.lapNumber },
            },
            target,
            progress.focus,
            null,
            (text, start) => {
              start();
              const seconds =
                ((target.corners[2].startD - p.d) * ai.trackLengthM) /
                (p.spd / 3.6);
              calls.push({ text, seconds });
            },
          );
        }
      }
      const result = coachProgress(target, lap.samples, progress);
      progress = result.progress;
      const f = progress.focus;
      passes.push([
        lap.lapNumber,
        f?.index,
        f?.initial.toFixed(3),
        f?.latest.toFixed(3),
        result.notice?.achieved ?? false,
      ]);
    }
    console.info('Interlagos — lap, focus, initial, latest, achieved', passes);
    expect(passes).toEqual([
      [32, 4, '0.609', '0.609', false],
      [35, 4, '0.609', '0.357', false],
      [39, 4, '0.609', '0.224', false],
      [43, 4, '0.609', '0.313', false],
    ]);
    expect(progress?.focus?.consecutive).toBe(0);
    expect(progress?.focus?.late).toBe(false);
    console.info('Interlagos — cues before Ferradura', calls);
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      expect(call.text).toContain('Laranjinha');
      expect(call.seconds).toBeGreaterThanOrEqual(3.5);
      expect(call.seconds).toBeLessThanOrEqual(5.5);
    }
  },
);
