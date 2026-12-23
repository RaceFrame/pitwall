import { readFileSync } from 'node:fs';
import {
  act,
  cleanup,
  render,
  renderHook,
  waitFor,
} from '@testing-library/react';
import { invoke } from '@tauri-apps/api/core';
import {
  generateDemoSession,
  buildStintReport,
  summarizeSession,
  SessionAnalysisView,
  type RecordedSession,
} from '@pitwall/analysis';
import { setLocale } from '@pitwall/core';
import { emptyFrame, type StandingsCar } from '@pitwall/telemetry';
import {
  DeltaWidget,
  HudStyleProvider,
  ReferenceLapProvider,
  TelemetryProvider,
  TrackMapWidget,
  TrackOutlineProvider,
} from '@pitwall/ui';
import { useTelemetryStore } from '../store/telemetry';
import { toSimState } from '../store/useStoreSimState';
import { deriveBaselineFromSession, loadFuelBaseline } from './fuelStrategy';
import { collectOutline, useTrackOutline } from './useTrackOutline';
import { OverlayWindow } from './OverlayWindow';

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async () => () => undefined),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
afterEach(() => {
  cleanup();
  useTelemetryStore.getState().setStatus('offline');
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  setLocale('en');
});

it('does not present a rejected lap as a record, a comparison or an off-track event', () => {
  const record = generateDemoSession();
  const view = render(
    <SessionAnalysisView
      session={{
        ...record,
        laps: record.laps.map((l) => ({ ...l, valid: false })),
      }}
    />,
  );
  expect(view.getByText(/No confirmed full laps/)).toBeTruthy();
  expect(view.queryByText('PB')).toBeNull();
  expect(view.queryByText('0.0')).toBeNull();
  expect(view.queryByText(/Near your stint limit/)).toBeNull();
  expect(
    view.container.querySelector('[aria-pressed="true"][aria-label]'),
  ).toBeNull();
});

it('reuses a saved layout in a different session without providing a ghost', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  const session = {
    ...generateDemoSession(),
    source: 'lmu' as const,
    gameVersion: 15000,
    totalLaps: null,
  };
  const store = useTelemetryStore.getState();
  store.setSession(session);
  const pts = Array.from({ length: 60 }, (_, i) => [
    Math.cos(i / 10),
    Math.sin(i / 10),
  ]);
  const outline = { points: pts, startsAtLine: true };
  vi.mocked(invoke).mockResolvedValueOnce(outline);
  const hook = renderHook(() => useTrackOutline(true));
  await waitFor(() => expect(hook.result.current).toEqual(outline));
  const view = render(
    <TelemetryProvider value={toSimState(emptyFrame('lmu'), session)}>
      <ReferenceLapProvider value={null}>
        <TrackOutlineProvider value={hook.result.current}>
          <TrackMapWidget />
        </TrackOutlineProvider>
      </ReferenceLapProvider>
    </TelemetryProvider>,
  );
  expect(view.container.querySelector('path')?.getAttribute('d')).toMatch(
    / Z$/,
  );
  expect(invoke).toHaveBeenCalledWith('lmu_track_outline', {
    track: session.trackName,
    version: 15000,
  });
});

it('draws the WebUI centreline before driving, without inventing a start line', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  const session = {
    ...generateDemoSession(),
    source: 'lmu' as const,
    gameVersion: 15000,
    totalLaps: null,
  };
  const store = useTelemetryStore.getState();
  store.setSession(session);
  const outline = {
    points: Array.from({ length: 64 }, (_, i) => [
      200 * Math.cos(i / 10),
      200 * Math.sin(i / 10),
    ]),
    startsAtLine: false,
  };
  vi.mocked(invoke).mockResolvedValueOnce(outline);
  const hook = renderHook(() => useTrackOutline(true));
  await waitFor(() => expect(hook.result.current).toEqual(outline));
  const view = render(
    <TelemetryProvider value={toSimState(emptyFrame('lmu'), session)}>
      <ReferenceLapProvider value={null}>
        <TrackOutlineProvider value={hook.result.current}>
          <TrackMapWidget />
        </TrackOutlineProvider>
      </ReferenceLapProvider>
    </TelemetryProvider>,
  );
  expect(view.container.querySelector('path')?.getAttribute('d')).toMatch(
    / Z$/,
  );
  expect(view.container.querySelector('svg > circle')).toBeNull();
  act(() => store.setStatus('menu'));
  expect(hook.result.current).toBeUndefined();
  act(() => store.setSession(session));
  expect(hook.result.current).toEqual(outline);
  expect(invoke).toHaveBeenCalledOnce();
});

it('shows live remaining time at the garage and in a frameless timing widget', () => {
  const session = {
    ...generateDemoSession(),
    source: 'lmu' as const,
    totalLaps: null,
    sessionDurationSec: 3630,
  };
  const frame = { ...emptyFrame('lmu'), sessionRemainingSec: 2290 };
  const store = useTelemetryStore.getState();
  store.setSession(session);
  store.setFrame(frame);
  setLocale('fr');
  const garage = render(<OverlayWindow />);
  expect(garage.getByText('Temps restant')).toBeTruthy();
  expect(garage.getByText('38:10')).toBeTruthy();
  expect(garage.queryByText(/61m/)).toBeNull();
  act(() => store.setFrame({ ...frame, sessionRemainingSec: 2289 }));
  expect(garage.getByText('38:09')).toBeTruthy();
  garage.unmount();
  setLocale('en');
  const race = render(
    <TelemetryProvider value={toSimState(frame, session)}>
      <HudStyleProvider value={{ frameless: true, opacity: 0.84 }}>
        <DeltaWidget />
      </HudStyleProvider>
    </TelemetryProvider>,
  );
  expect(race.getByText('Time left')).toBeTruthy();
  expect(race.getByText('38:10')).toBeTruthy();
});

it('requires a full loop and ignores garage cars when learning from the field', () => {
  const bins = new Map<number, [number, number]>();
  const cars = Array.from(
    { length: 320 },
    (_, i) =>
      ({
        lapDistPct: (i + 0.5) / 320,
        inPits: i === 3,
        worldPos: [
          200 * Math.cos((i * Math.PI) / 160),
          200 * Math.sin((i * Math.PI) / 160),
        ],
      }) as StandingsCar,
  );
  expect(collectOutline(bins, cars)).toBeUndefined();
  expect(collectOutline(bins, [{ ...cars[3], inPits: false }])).toHaveLength(
    320,
  );
});

it('shows live burn at the garage even if there is no timed record', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  vi.mocked(invoke).mockResolvedValue([]);
  const store = useTelemetryStore.getState();
  store.setSession({
    ...generateDemoSession(),
    source: 'lmu',
    sessionType: 'practice',
    totalLaps: null,
  });
  store.setFrame({ ...emptyFrame('lmu'), fuelPerLapL: 3.71, fuelLiters: 30 });
  const view = render(<OverlayWindow />);
  expect(await view.findByText(/3.71 L\/lap/)).toBeTruthy();
  expect(view.queryByText(/Fuel data needs/)).toBeNull();
});

it('looks behind a newer empty race session for measured practice fuel', async () => {
  const s = {
    ...generateDemoSession(),
    source: 'lmu' as const,
    sessionType: 'practice' as const,
  };
  const row = summarizeSession(s);
  const empty = {
    ...row,
    id: 'empty',
    sessionType: 'race' as const,
    bestLapMs: null,
    referenceLapMs: null,
  };
  const load = vi.fn(async () => s);
  const result = await loadFuelBaseline(
    [empty, row],
    { ...s, totalLaps: null, sessionType: 'race' },
    load,
    () => false,
  );
  expect(result.base?.fuelPerLapL).toBeGreaterThan(0);
  expect(load).toHaveBeenCalledOnce();
  expect(load).toHaveBeenCalledWith(s.id);
});

const spa = process.env.PITWALL_SPA;
const results = process.env.PITWALL_SPA_XML;
it.skipIf(!spa || !results)(
  'replays the recorded Spa telemetry against the server classification',
  async () => {
    if (!spa || !results) return;
    // Independently cross-check the native test with the simulator's XML.
    const s: RecordedSession = JSON.parse(readFileSync(spa, 'utf8'));
    const xml = new DOMParser().parseFromString(
      readFileSync(results, 'utf8'),
      'application/xml',
    );
    expect(xml.querySelector('TrackCourse')?.textContent).toBe(s.trackName);
    const drivers = Array.from(xml.querySelectorAll('Driver')).filter(
      (d) => d.querySelector('CarType')?.textContent === s.carName,
    );
    expect(drivers).toHaveLength(1);
    for (const lap of s.laps) {
      const time = drivers[0].querySelector(
        'Lap[num="' + lap.lapNumber + '"]',
      )?.textContent;
      lap.valid =
        !!time && Math.abs(Number(time) * 1000 - lap.lapTimeMs) < 0.15;
    }
    expect(s.laps.filter((l) => l.valid).map((l) => l.lapNumber)).toEqual([
      5, 9, 10,
    ]);
    const report = buildStintReport(s, s.laps[6], s.laps[5]);
    expect(report.validCompleteCount).toBe(3);
    expect(report.paceLapCount).toBe(2);
    expect(report.avgFuelPerLapL).toBe(4.15);
    expect(deriveBaselineFromSession(s)?.fuelPerLapL).toBe(4.15);
    expect(report.corners.length).toBeGreaterThan(0);
    setLocale('fr');
    const view = render(<SessionAnalysisView session={s} />);
    expect(view.getAllByText('2:25.594').length).toBeGreaterThan(0);
    expect(view.getByText('3/7 tours propres')).toBeTruthy();
    expect(
      view
        .getByRole('button', { name: 'A · Tour 10' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      view
        .getByRole('button', { name: 'B · Tour 9' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(view.queryByText(/Choisissez deux tours distincts/)).toBeNull();
    cleanup();
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    vi.mocked(invoke).mockImplementation(async (cmd) =>
      cmd === 'list_sessions' ? [summarizeSession(s)] : s,
    );
    const store = useTelemetryStore.getState();
    store.setSession({ ...s, totalLaps: null, sessionDurationSec: 3630 });
    store.setFrame({ ...emptyFrame('lmu'), fuelLiters: 28.8 });
    const garage = render(<OverlayWindow />);
    expect(await garage.findByText(/4.15 L\/tour/)).toBeTruthy();
  },
);
