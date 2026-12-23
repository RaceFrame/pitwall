import {
  fireEvent,
  render,
  renderHook,
  waitFor,
  act,
  cleanup,
} from '@testing-library/react';
import { invoke } from '@tauri-apps/api/core';
import {
  generateDemoSession,
  usableLap,
  optimalPace,
  paceZones,
  comparePace,
  cornerTrends,
  cornerLabel,
  buildStintReport,
  landmark,
  summarizeSession,
  type RecordedSession,
} from '@pitwall/analysis';
import { emptyFrame } from '@pitwall/telemetry';
import { referenceDelta } from '@pitwall/ui';
import { useTelemetryStore } from '../store/telemetry';
import { ReferencePicker } from './ReferencePicker';
import { useReferenceLapLoader } from './useReferenceLapLoader';
import {
  fitsAi,
  adaptiveChoice,
  adaptivePrefix,
  compatibleBest,
  rankAi,
  aiForGain,
  importedLibrary,
  importKey,
  matchingImports,
  removeImport,
  importTarget,
  loadTarget,
  idealPin,
  type AiRow,
} from './challenge';
import { biggestLoss, message } from './voiceCoach';
import { DriverTrends } from './DriverTrends';
import { deriveBaselineFromSession } from './fuelStrategy';
import { comboKey, driverMetrics, personalLap } from './driverMetrics';
import { clearDeletedReference, referenceKey } from './referenceChoice';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
const data = generateDemoSession();
const session: RecordedSession = {
  ...data,
  id: 'mine',
  source: 'lmu',
  carName: 'Mercedes LMGT3',
  gameVersion: 15000,
  sessionType: 'practice',
  laps: data.laps.map((l) => ({ ...l, weather: 'dry' })),
};
const context = { ...session, weather: 'dry' as const };
const best = personalLap(session);
const row: AiRow = {
  ...context,
  id: 'ai-2',
  carName: 'Ferrari LMGT3',
  carClass: 'gt3',
  capturedAtMs: 1000,
  trackLengthM: 4200,
  lapTimeMs: best.lapTimeMs - 1100,
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  localStorage.clear();
  useTelemetryStore.getState().setStatus('offline');
});

it('matches only known comparable conditions and prefers an identical model for the next target', () => {
  const exact = {
    ...row,
    carName: session.carName,
    lapTimeMs: row.lapTimeMs - 500,
  };
  expect(rankAi([row, exact], context, best.lapTimeMs).near).toBe(exact);
  for (const mismatch of [
    { gameVersion: undefined },
    { weather: 'mixed' as const },
    { sessionType: 'race' as const },
    { source: 'acc' as const },
    { trackName: 'Spa' },
    { carName: 'Ferrari GTE' },
  ]) {
    expect(fitsAi(row, { ...context, ...mismatch })).toBe(false);
  }
  expect(rankAi([row], context, row.lapTimeMs - 100).near).toBeUndefined();
  expect(
    driverMetrics(session, best.lapTimeMs, 'fr', row.lapTimeMs).axes[0].score,
  ).toBeLessThan(100);
});
it('keeps the optimal and imported target local and refuses a different car', async () => {
  const saved = JSON.stringify(session);
  const opt = optimalPace(session.laps);
  expect(opt).not.toBeNull();
  expect(opt?.lapTimeMs).toBeLessThanOrEqual(best.lapTimeMs + 0.001);
  vi.mocked(invoke).mockResolvedValue(session);
  expect((await loadTarget(idealPin(session), context))?.kind).toBe('optimal');
  const id = importTarget(saved, context);
  expect((await loadTarget(id, context))?.lapTimeMs).toBe(best.lapTimeMs);
  expect(() =>
    importTarget(saved, { ...context, carName: 'Porsche' }),
  ).toThrow();
  expect(JSON.stringify(session)).toEqual(saved);
});

it('chooses real difficulty steps, rejecting incompatible classes, outliers, and jumps above 1%', () => {
  const laps = [40000, 97000, 98000, 98600, 99100, 99700, 130000].map(
    (lapTimeMs, i) => ({
      ...row,
      id: 'ai-' + i,
      lapTimeMs,
    }),
  );
  const result = rankAi(laps, context, 100000);
  expect(result.pool).toEqual(laps.slice(1, 6));
  expect(result.suggested?.lapTimeMs).toBe(99700);
  expect(result.intermediate?.lapTimeMs).toBe(98600);
  expect(result.fastest?.lapTimeMs).toBe(97000);
  expect(adaptiveChoice(laps, context, 99600)).toBe('adaptive:ai-4');
  expect(adaptiveChoice(laps, context, 100000, 'adaptive:ai-4')).toBe(
    'adaptive:ai-4',
  );
  expect(adaptiveChoice(laps, context, 97000)).toBe(adaptivePrefix);
  expect(adaptiveChoice(laps.slice(1, 3), context, 100000)).toBe(
    adaptivePrefix,
  );
  expect(adaptiveChoice(laps, context)).toBe(adaptivePrefix);
  expect(
    fitsAi({ ...row, carName: session.carName, carClass: 'gte' }, context),
  ).toBe(false);
  expect(fitsAi({ ...row, trackLengthM: 0 }, context)).toBe(false);
  const good = summarizeSession(session);
  expect(
    compatibleBest(
      [good, { ...good, weather: 'wet', referenceLapMs: 25000 }],
      context,
    ),
  ).toBe(best.lapTimeMs);
});

it('updates both windows from a new compatible PB, leaving manual pins alone', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  const store = useTelemetryStore.getState();
  store.setSession({ ...session, totalLaps: null });
  const base = emptyFrame('lmu');
  const frame = {
    ...base,
    weather: { raining: 0, avgWetness: 0 } as NonNullable<typeof base.weather>,
  };
  store.setFrame(frame);
  const history = summarizeSession(session);
  const choices = [300, 600, 900].map((gain, i) => ({
    ...row,
    id: 'ai-' + i,
    lapTimeMs: best.lapTimeMs - gain,
    samples: best.samples,
  }));
  const key = referenceKey(comboKey(session));
  localStorage.setItem(key, adaptivePrefix);
  vi.mocked(invoke).mockImplementation(async (cmd, args) => {
    if (cmd === 'list_sessions') return [history];
    if (cmd === 'list_ai_laps') return choices;
    if (cmd === 'load_ai_lap')
      return choices.find((c) => c.id === (args as { id: string }).id);
    throw Error('Unexpected request');
  });
  const main = renderHook(() => useReferenceLapLoader());
  const hud = renderHook(() => useReferenceLapLoader(true));
  await waitFor(() => expect(main.result.current?.id).toBe('ai-0'));
  await waitFor(() => expect(hud.result.current?.id).toBe('ai-0'));
  expect(
    vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === 'list_ai_laps'),
  ).toHaveLength(1);
  history.referenceLapMs = best.lapTimeMs - 400;
  act(() => store.setFrame({ ...frame, lap: { ...base.lap, current: 2 } }));
  await waitFor(() => expect(main.result.current?.id).toBe('ai-1'));
  await waitFor(() => expect(hud.result.current?.id).toBe('ai-1'));
  expect(localStorage.getItem(key)).toBe('adaptive:ai-1');
  const picker = render(<ReferencePicker session={session} />);
  fireEvent.click(await picker.findByText('Fastest AI'));
  await waitFor(() => expect(hud.result.current?.id).toBe('ai-2'));
  clearDeletedReference({ ...history, id: 'unrelated' });
  expect(localStorage.getItem(key)).toBe('ai:ai-2');
  act(() => store.setFrame({ ...frame, lap: { ...base.lap, current: 3 } }));
  expect(main.result.current?.id).toBe('ai-2');
});
it('only speaks meaningful speed and timing differences for the AI', () => {
  const points = Array.from({ length: 101 }, (_, i) => ({
    d: i / 100,
    t: i,
    brk: i === 22 ? 0.9 : 0,
    thr: 0,
    g: 2,
    spd: Math.min(200, 70 + Math.abs(i - 30) * 12),
  }));
  const ref = {
    ...row,
    samples: points,
    kind: 'ai' as const,
    pinned: true,
    label: 'IA',
    corners: paceZones(points),
  };
  const attempt = points.map((p, i) => ({
    ...p,
    brk: i === 24 ? 1 : 0,
    spd: p.spd - 10,
    t: p.t + (i >= 28 ? 0.4 : 0),
  }));
  const cue = biggestLoss(ref, attempt, 'fr');
  if (!cue) throw Error('Missing AI split');
  expect(cue.late).toBe(false);
  expect(message(cue, 'fr')).toMatch(/IA.*10/);
  expect(message(cue, 'fr')).not.toMatch(/zone|mètres\./);
  expect(message(cue, 'fr')).not.toContain('freiner');
  expect(comparePace(points, attempt).zones[0].loss).toBeCloseTo(0.4);
  const cut = attempt.filter((p) => p.d < 0.24 || p.d > 0.29);
  expect(biggestLoss(ref, cut, 'fr')).toBeNull();
  const noExitLoss = attempt.map((p) => ({
    ...p,
    spd: p.d > 0.3 ? p.spd + 13 : p.spd,
  }));
  const feedback = biggestLoss(ref, noExitLoss, 'en');
  if (!feedback) throw Error('Expected minimum-speed drill');
  expect(feedback.tip.type).toBe('minimum');
  expect(message(feedback, 'en')).not.toContain('braking');
});

it('filters invalid and isolated losses and combines only earlier matching stints on request', async () => {
  const samples = Array.from({ length: 501 }, (_, i) => ({
    ...best.samples[0],
    d: i / 500,
    t: i / 5,
    spd: Math.min(190, 85 + Math.abs(i - 384) * 6),
    thr: 0.6,
    brk: 0,
  }));
  const ref = {
    ...row,
    trackName: 'Interlagos',
    trackLengthM: 4273,
    kind: 'ai' as const,
    label: 'Ferrari',
    lapTimeMs: 100000,
    samples,
    corners: paceZones(samples),
  };
  const slow = {
    ...best,
    lapTimeMs: 100400,
    samples: samples.map((p, i) => ({ ...p, t: p.t + (i >= 380 ? 0.4 : 0) })),
  };
  const fast = { ...best, lapTimeMs: 100000, samples };
  const testSession = {
    ...session,
    trackName: ref.trackName,
    laps: [slow, fast, { ...slow, valid: false }],
  };
  expect(cornerTrends(ref, [slow, fast, fast]).trends).toHaveLength(0);
  expect(cornerTrends(ref, testSession.laps).count).toBe(2);
  const prior = {
    ...testSession,
    id: 'earlier',
    startedAtMs: testSession.startedAtMs - 500000,
    laps: [slow, slow],
  };
  const summary = summarizeSession(prior);
  vi.mocked(invoke).mockResolvedValue(prior);
  const view = render(
    <DriverTrends
      session={testSession}
      target={ref}
      history={[
        summary,
        { ...summary, id: 'wet', weather: 'wet' },
        { ...summary, id: 'newer', startedAtMs: testSession.startedAtMs + 100 },
      ]}
    />,
  );
  expect(view.getByText(/Complete three clean laps/)).toBeTruthy();
  fireEvent.click(view.getByRole('button', { name: /matching sessions/ }));
  expect(await view.findByText('3 of 4 laps')).toBeTruthy();
  expect(view.getByRole('heading', { name: /Junção/ })).toBeTruthy();
  expect(invoke).toHaveBeenCalledTimes(1);
  expect(invoke).toHaveBeenCalledWith('load_session', { id: 'earlier' });
  fireEvent.click(view.getByRole('button', { name: 'This session' }));
  expect(view.queryByText('3 of 4 laps')).toBeNull();
});

async function selectTarget(
  record: RecordedSession,
  ai: AiRow & { samples: typeof best.samples },
) {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  vi.mocked(invoke).mockImplementation(async (cmd) =>
    cmd === 'list_ai_laps'
      ? [ai]
      : cmd === 'load_ai_lap'
        ? ai
        : cmd === 'list_sessions'
          ? []
          : record,
  );
  const store = useTelemetryStore.getState();
  const frame = emptyFrame('lmu');
  const weather = {
    minWetness: 0,
    maxWetness: 0,
    cloudCoverage: 0,
    trackGripLevel: 1,
    trackTempC: record.trackTempC,
    airTempC: record.airTempC,
    windSpeedMs: 0,
    yellowFlagState: 0,
    sectorFlags: [0, 0, 0] as [number, number, number],
  };
  store.setSession({ ...record, totalLaps: null });
  useTelemetryStore.setState({
    frame: {
      ...frame,
      weather: { ...weather, raining: 0, avgWetness: 0 },
    },
  });
  const hook = renderHook(() => useReferenceLapLoader());
  const view = render(<ReferencePicker session={record} expanded />);
  fireEvent.click(await view.findByText('Next faster AI'));
  await waitFor(() => expect(hook.result.current?.id).toBe(ai.id));
  const ref = hook.result.current;
  if (!ref) throw Error('No AI reference');
  expect(ref.pinned).toBe(true);
  expect(await view.findByText('Lap gap')).toBeTruthy();
  const point = ref.samples[Math.floor(ref.samples.length / 2)];
  const tel = {
    lapPhase: point.d,
    lapTime: point.t + 0.1,
    delta: 0,
    hasDelta: false,
    bestLap: 0,
  };
  expect(referenceDelta(ref, tel)).toBeCloseTo(0.1);
  expect(referenceDelta(ref, { ...tel, timingUnavailable: true })).toBeNull();
  expect(ref.corners.length).toBeGreaterThan(0);
  act(() =>
    useTelemetryStore.setState({
      frame: {
        ...frame,
        weather: { ...weather, raining: 1, avgWetness: 0.1 },
      },
    }),
  );
  expect(hook.result.current).toBeNull();
}
it('pins a compatible AI on both screens and drops it immediately when it rains', async () => {
  await selectTarget(session, { ...row, samples: best.samples });
});
const directory = process.env.PITWALL_REVIEW_AI;
it('keeps imports separate from PB, migrates a single import and removes only the chosen rival', async () => {
  const legacy = { ...session, id: 'import:old', laps: [session.laps[0]] };
  localStorage.setItem(importKey(context), JSON.stringify(legacy));
  const saved = JSON.stringify(session);
  const id = importTarget(saved, context, 'Alex');
  const rows = () =>
    importedLibrary(localStorage.getItem(importKey(context)) ?? '');
  expect(rows()).toHaveLength(2);
  expect(importTarget(saved, context, 'Another name')).toBe(id);
  expect(rows()).toHaveLength(2);
  expect(matchingImports(rows(), { ...context, weather: 'wet' })).toHaveLength(
    0,
  );
  expect(matchingImports(rows(), context)[0].alias).toBe('Alex');
  expect((await loadTarget(id, context))?.label).toBe('Alex');
  expect(await loadTarget(id, { ...context, gameVersion: 14000 })).toBeNull();
  removeImport(context, id);
  expect(await loadTarget(id, context)).toBeNull();
  expect((await loadTarget(legacy.id, context))?.kind).toBe('import');
  expect(invoke).not.toHaveBeenCalled();
});
it('selects a real lap closest to the requested gain, never a slower or wet one', () => {
  const near = { ...row, lapTimeMs: best.lapTimeMs - 420 };
  const slower = { ...row, lapTimeMs: best.lapTimeMs + 20 };
  const wet = {
    ...near,
    lapTimeMs: best.lapTimeMs - 500,
    weather: 'wet' as const,
  };
  expect(
    aiForGain([row, near, slower, wet], context, best.lapTimeMs, 500),
  ).toBe(near);
  expect(
    aiForGain([row, near, slower, wet], context, best.lapTimeMs, 1000),
  ).toBe(row);
  expect(
    aiForGain([slower, wet], context, best.lapTimeMs, 500),
  ).toBeUndefined();
});
it('matches low-speed landmarks independently of index and avoids invented track names', () => {
  const track = {
    trackName: 'Autódromo José Carlos Pace',
    trackLengthM: 4273,
    samples: [],
  };
  expect(
    cornerLabel(track, { index: 3, apexD: 0.768 }, 6, 'fr', true),
  ).toContain('Junção');
  expect(cornerLabel(track, { index: 6, apexD: 0.552 }, 6, 'fr')).toMatch(
    /T8.*Laranjinha/,
  );
  expect(landmark('Monza', 5750, 0.686)?.name).toBe('Ascari');
  expect(landmark('Fuji Speedway', 4504, 0.45)?.name).toBe('Advan');
  expect(landmark('Monza Junior', 5750, 0.686)).toBeNull();
  expect(landmark('Interlagos', 6000, 0.768)).toBeNull();
  expect(
    cornerLabel(
      { ...track, trackName: 'Test' },
      { index: 6, apexD: 0.768 },
      6,
      'fr',
      true,
    ),
  ).toBe('Dernier freinage');
});
const stintPath = process.env.PITWALL_INTERLAGOS_STINT;
const rivalPath = process.env.PITWALL_INTERLAGOS_RIVAL;
it.skipIf(!directory || !stintPath || !rivalPath)(
  'recommends the nearest recorded AI to the real compatible personal best',
  () => {
    if (!directory || !stintPath || !rivalPath) return;
    const record = JSON.parse(
      readFileSync(stintPath, 'utf8'),
    ) as RecordedSession;
    const actual = { ...record, weather: 'dry' as const };
    const rows = readdirSync(directory)
      .filter((f) => f.endsWith('.json'))
      .map((f) =>
        summarizeSession(JSON.parse(readFileSync(join(directory, f), 'utf8'))),
      );
    const pb = compatibleBest(
      rows.filter((s) => s.startedAtMs <= record.startedAtMs),
      actual,
    );
    const root = join(directory, 'ai');
    const ai: AiRow[] = readdirSync(root).flatMap((dir) =>
      readdirSync(join(root, dir))
        .filter((f) => f.endsWith('.json'))
        .map((f) => JSON.parse(readFileSync(join(root, dir, f), 'utf8'))),
    );
    const ranked = rankAi(ai, actual, pb);
    expect(pb).toBeCloseTo(96680.664, 2);
    const end = record.laps.at(-1)?.startedAtMs;
    if (end == null || pb == null) throw Error('Missing recorded timing');
    const historical = rankAi(
      ai.filter((r) => r.capturedAtMs <= end),
      actual,
      pb,
    );
    const ferrari = JSON.parse(readFileSync(rivalPath, 'utf8'));
    expect(historical.suggested?.id).toBe(ferrari.id);
    const nearest = Math.max(
      ...ranked.pool.filter((r) => r.lapTimeMs < pb).map((r) => r.lapTimeMs),
    );
    expect(ranked.suggested?.lapTimeMs).toBe(nearest);
    expect(adaptiveChoice(ai, actual, pb, adaptivePrefix + ferrari.id)).toBe(
      adaptivePrefix + ferrari.id,
    );
    console.info(
      'Interlagos — compatible AI, personal best, suggestion (ms)',
      ranked.pool.length,
      pb,
      ranked.suggested?.lapTimeMs,
    );
  },
);
it.skipIf(!stintPath || !rivalPath)(
  'replays the recorded Interlagos lap and checks the named drill and recurrence',
  async () => {
    if (!stintPath || !rivalPath) return;
    const record = JSON.parse(
      readFileSync(stintPath, 'utf8'),
    ) as RecordedSession;
    const ai = JSON.parse(readFileSync(rivalPath, 'utf8'));
    const ref = {
      ...ai,
      kind: 'ai',
      label: 'Ferrari',
      corners: paceZones(ai.samples),
    };
    const lap = record.laps.find((l) => l.lapNumber === 43);
    if (!lap) throw Error('Missing test lap');
    const cue = biggestLoss(ref, lap.samples, 'fr');
    if (!cue) throw Error('Expected replay cue');
    expect(cue.loss).toBeCloseTo(0.408, 2);
    expect(message(cue, 'fr')).toMatch(/Junção.*4 dixièmes.*11.*élan/);
    expect(message(cue, 'fr')).not.toMatch(/zone|3150|freiner|remettant/);
    const valid = record.laps
      .filter(usableLap)
      .filter((l) => l.lapNumber <= 43);
    const report = cornerTrends(ref, valid);
    const personal = buildStintReport(record, personalLap(record), lap);
    expect(personal.corners.map((c) => c.place?.turn)).toEqual([
      1, 4, 6, 8, 10, 12,
    ]);
    expect(personal.corners.every((c) => c.endD - c.startD < 0.1)).toBe(true);
    expect(report.trends[0].hits).toBe(4);
    expect(report.trends[0].typical).toBeCloseTo(0.335, 2);
    expect(cornerTrends(ref, valid.slice(0, 2)).trends).toHaveLength(0);
    const view = render(
      <DriverTrends
        session={{ ...record, laps: valid }}
        target={ref}
        history={[]}
      />,
    );
    fireEvent.click(view.getByRole('button', { name: /Junção/ }));
    expect(view.getByRole('heading', { name: /Junção/ })).toBeTruthy();
    expect(view.getByText('9.8 m')).toBeTruthy();
    const stored = importTarget(
      JSON.stringify({ ...record, laps: [lap] }),
      { ...record, weather: 'dry' },
      'Interlagos',
    );
    expect(
      (await loadTarget(stored, { ...record, weather: 'dry' }))?.lapTimeMs,
    ).toBe(lap.lapTimeMs);
  },
);
it.skipIf(!directory)(
  'compares a real saved practice stint with a captured local AI',
  async () => {
    if (!directory) return;
    const records = readdirSync(directory)
      .filter((name) => name.endsWith('.json'))
      .map(
        (name) =>
          JSON.parse(
            readFileSync(join(directory, name), 'utf8'),
          ) as RecordedSession,
      );
    const dir = join(directory, 'ai');
    for (const path of readdirSync(dir)) {
      for (const name of readdirSync(join(dir, path)).filter((x) =>
        x.endsWith('.json'),
      )) {
        const ai = JSON.parse(readFileSync(join(dir, path, name), 'utf8'));
        const record = records.find(
          (r) =>
            r.laps?.some((l) => l.lapNumber === 22 && l.lapTimeMs > 6000000) &&
            fitsAi(ai, { ...r, weather: 'dry' }) &&
            personalLap(r)?.lapTimeMs > ai.lapTimeMs,
        );
        if (!record) continue;
        const original = {
          ...record,
          laps: record.laps.filter((l) => l.lapNumber <= 25),
        };
        expect(personalLap(original).lapNumber).toBe(25);
        expect(deriveBaselineFromSession(original)?.lapTimeSec).toBe(97.7);
        expect(deriveBaselineFromSession(record)?.lapTimeSec).toBeLessThan(105);
        expect(
          record.laps
            .filter((l) => l.lapTimeMs > 600000)
            .every((l) => !usableLap(l)),
        ).toBe(true);
        await selectTarget(record, ai);
        return;
      }
    }
    throw Error('No matching recorded pair');
  },
);
