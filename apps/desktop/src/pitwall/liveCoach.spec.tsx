import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  waitFor,
} from '@testing-library/react';
import { generateDemoSession, summarizeSession } from '@pitwall/analysis';
import {
  DeltaWidget,
  ReferenceLapProvider,
  TelemetryProvider,
} from '@pitwall/ui';
import { emptyFrame, type EnduranceInfo } from '@pitwall/telemetry';
import { invoke } from '@tauri-apps/api/core';
import { useTelemetryStore } from '../store/telemetry';
import { toSimState } from '../store/useStoreSimState';
import {
  useReferenceLapLoader,
  type LiveReference,
} from './useReferenceLapLoader';
import { ReferencePicker } from './ReferencePicker';
import { referenceCandidates } from './referenceChoice';
import { comboKey } from './driverMetrics';
import { LiveVoice, VoiceSettings } from './VoiceSettings';
import { VoiceLap, biggestLoss, message } from './voiceCoach';
import { progressKey, readProgress } from './coachMemory';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
const session = { ...generateDemoSession(), id: 'local' };
const summary = summarizeSession(session);
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  useTelemetryStore.getState().setStatus('offline');
});

it('only ranks valid reference laps from the same sim, circuit and car including older records', () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({
    ...summary,
    id: String(i),
    referenceLapMs: 120000 - i,
  }));
  expect(
    referenceCandidates(
      [
        { ...summary, referenceLapMs: null },
        { ...summary, source: 'acc' },
        { ...summary, carName: 'other' },
        { ...summary, trackName: 'other' },
        ...rows,
      ],
      comboKey(session),
    ).map((s) => s.id),
  ).toEqual(rows.reverse().map((s) => s.id));
});

it('pins a valid local lap and clears it when changing track', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  vi.mocked(invoke).mockImplementation(async (cmd) =>
    cmd === 'list_sessions' ? [summary] : session,
  );
  useTelemetryStore.getState().setSession({ ...session, totalLaps: null });
  const hook = renderHook(() => useReferenceLapLoader());
  await waitFor(() =>
    expect(hook.result.current?.lapTimeMs).toBe(summary.referenceLapMs),
  );
  const view = render(<ReferencePicker session={session} />);
  const select = view.getByRole('combobox') as HTMLSelectElement;
  expect(select.options.length).toBe(4);
  fireEvent.change(select, { target: { value: select.options[1].value } });
  await waitFor(() => expect(hook.result.current?.pinned).toBe(true));
  expect(hook.result.current?.lapTimeMs).toBe(session.laps[0].lapTimeMs);
  act(() =>
    useTelemetryStore
      .getState()
      .setSession({ ...session, totalLaps: null, trackName: 'other' }),
  );
  expect(hook.result.current).toBeNull();
});


it('drops the live reference immediately when the game build or session mode changes', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  const record = { ...session, gameVersion: 15000 };
  vi.mocked(invoke).mockImplementation(async cmd =>
    cmd === 'list_sessions' ? [summarizeSession(record)] : record,
  );
  const store = useTelemetryStore.getState();
  store.setSession({ ...record, totalLaps: null });
  const hook = renderHook(() => useReferenceLapLoader());
  await waitFor(() => expect(hook.result.current?.lapTimeMs).toBe(summary.referenceLapMs));
  act(() => store.setSession({ ...record, totalLaps: null, gameVersion: 16000 }));
  expect(hook.result.current).toBeNull();
  act(() => store.setSession({ ...record, totalLaps: null, sessionType:'practice' }));
  expect(hook.result.current).toBeNull();
});

const samples = Array.from({ length: 101 }, (_, i) => ({
  d: i / 100,
  t: i,
  brk: i === 22 ? 0.9 : 0,
  spd: 180,
  thr: 0,
  g: 3,
}));
const ref: LiveReference = {
  id: 'ref',
  pinned: true,
  label: 'REF L2',
  lapTimeMs: 100000,
  trackLengthM: 5000,
  carName: 'Test',
  trackName: 'Test',
  samples,
  corners: [
    {
      index: 2,
      startD: 0.22,
      jumpD: 0.2,
      jumpTimeS: 20,
      apexD: 0.27,
      endD: 0.3,
      refMinSpeedKmh: 90,
      deltaS: null,
    },
  ],
};
it('interpolates delta against the pinned trace and keeps native delta in auto', () => {
  const state = {
    ...toSimState(emptyFrame('lmu'), null),
    lapTime: 23.3,
    lapPhase: 0.23,
    delta: -0.5,
    hasDelta: true,
  };
  const tree = (pinned: boolean) => (
    <ReferenceLapProvider value={{ ...ref, pinned }}>
      <TelemetryProvider value={state}>
        <DeltaWidget />
      </TelemetryProvider>
    </ReferenceLapProvider>
  );
  const v = render(tree(true));
  expect(v.getByText('+0.300')).toBeTruthy();
  v.rerender(tree(false));
  expect(v.getByText('−0.500')).toBeTruthy();
});
it('speaks once per clean lap and suppresses invalid laps and small losses', () => {
  const live = samples.map((s, i) => ({
    ...s,
    t: s.t + 0.01 + (i >= 28 ? 0.4 : 0),
    brk: i === 24 ? 0.9 : 0,
  }));
  expect(biggestLoss(ref, samples)).toBeNull();
  for (const invalid of [false, true]) {
    const lap = new VoiceLap();
    const base = emptyFrame('lmu');
    for (const [i, s] of live.entries()) {
      const f = {
        ...base,
        lapDistPct: s.d,
        lap: { ...base.lap, current: 3, currentMs: s.t * 1000 },
        brake: s.brk,
      };
      if (invalid && i === 45)
        f.endurance = { lapInvalidated: true } as EnduranceInfo;
      expect(lap.update(f, ref)).toBeNull();
    }
    const end = { ...base, lap: { ...base.lap, current: 4 } };
    const cue = lap.update(end, ref);
    if (invalid) expect(cue).toBeNull();
    else {
      if (!cue) throw Error('Expected feedback');
      expect(cue.late).toBe(true);
      expect(message(cue, 'fr')).toContain('freiner un peu plus tôt');
      expect(message(cue, 'en')).toContain('Braking point 2');
    }
    expect(lap.update(end, ref)).toBeNull();
  }
});

it('uses a local opt-in voice, retries an unstarted debrief and ignores late callbacks', () => {
  const speak = vi.fn();
  const cancel = vi.fn();
  const voice = {
    lang: 'en-US',
    name: 'Local voice',
    voiceURI: 'local',
    localService: true,
  };
  vi.stubGlobal('speechSynthesis', {
    speak,
    cancel,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    getVoices: () => [
      { ...voice, localService: false, voiceURI: 'cloud', name: 'Cloud' },
      voice,
    ],
  });
  vi.stubGlobal(
    'SpeechSynthesisUtterance',
    class {
      constructor(public text: string) {}
    },
  );
  const store = useTelemetryStore.getState();
  store.setSession({ ...session, totalLaps: null });
  store.setStatus('driving', 'lmu');
  const v = render(
    <>
      <VoiceSettings />
      <LiveVoice reference={ref} />
      <ReferenceLapProvider value={ref}>
        <ReferencePicker live={session} />
      </ReferenceLapProvider>
    </>,
  );
  expect(v.queryByText('Cloud')).toBeNull();
  const frequency = v.getByLabelText('Frequency') as HTMLSelectElement;
  expect(frequency.value).toBe('normal');
  fireEvent.change(frequency, { target: { value: 'quiet' } });
  expect(localStorage.getItem('pitwall.coach.chatter.v1')).toBe('quiet');
  const base = emptyFrame('lmu');
  function drive(current: number) {
    for (const [i, p] of samples.entries()) {
      store.setFrame({
        ...base,
        lapDistPct: p.d,
        speedMs: 50,
        lap: {
          ...base.lap,
          current,
          currentMs: 10 + p.t * 1000 + (i >= 28 ? 400 : 0),
        },
        brake: i === 24 ? 0.9 : 0,
      });
    }
    store.setFrame({
      ...base,
      speedMs: 50,
      timestamp: (current + 1) * 100000,
      lap: { ...base.lap, current: current + 1 },
    });
  }
  act(() => drive(1));
  expect(speak).not.toHaveBeenCalled();
  fireEvent.click(v.getByRole('checkbox'));
  act(() => drive(2));
  const afterLine = (ms: number, steeringAngle = 0) => {
    store.setFrame({
      ...base,
      speedMs: 50,
      steeringAngle,
      lapDistPct: ms / 100000,
      timestamp: 300000 + ms,
      lap: { ...base.lap, current: 3, currentMs: ms },
    });
  };
  expect(speak).not.toHaveBeenCalled();
  act(() => afterLine(700));
  expect(speak).toHaveBeenCalledOnce();
  expect(speak.mock.calls[0][0].voice).toBe(voice);
  expect(speak.mock.calls[0][0].text).toContain('braking a little earlier');
  const key = progressKey(session, undefined, ref);
  expect(readProgress(key)?.focus).toBeUndefined();
  act(() => afterLine(735, 0.3));
  expect(cancel).toHaveBeenCalled();
  act(() => afterLine(900));
  expect(speak).toHaveBeenCalledOnce();
  act(() => afterLine(1700));
  expect(speak).toHaveBeenCalledTimes(2);
  act(() => speak.mock.calls[0][0].onstart());
  act(() => speak.mock.calls[0][0].onend());
  expect(readProgress(key)?.focus).toBeUndefined();
  act(() => speak.mock.calls[1][0].onstart());
  act(() => speak.mock.calls[1][0].onend());
  expect(readProgress(key)?.focus?.initial).toBeCloseTo(0.4);
  expect(v.getByText('Current focus')).toBeTruthy();
  expect(v.getByText(/Initial gap 0.40 s/)).toBeTruthy();
  expect(v.getByText(/Target ≤ 0.20 s/)).toBeTruthy();
  act(() => drive(3));
  expect(readProgress(key)?.focus?.attempts).toBe(1);
  expect(speak).toHaveBeenCalledTimes(2);
  fireEvent.click(v.getByRole('checkbox'));
  expect(cancel).toHaveBeenCalled();
});
