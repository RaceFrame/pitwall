import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { invoke } from '@tauri-apps/api/core';
import {
  generateDemoSession,
  lapStints,
  parseRecordedSessionJson,
  SessionAnalysisView,
  summarizeSession,
  usableLap,
  buildCoaching,
  type RecordedSession,
} from '@pitwall/analysis';
import { comboHistory } from './driverMetrics';
import { Analysis } from './analysis';
import { filteredHistory } from './HistoryFilters';
import { RacePlan } from './RaceCenter';
import { calculateFuelStrategy, DEFAULT_FUEL_CONFIG } from './fuelStrategy';
import { loadOverlayPrefs, saveOverlayPrefs } from '../store/overlayPrefs';
import { LAYOUT_PRESETS } from './presets';
import { PreRaceCard } from './PreRaceCard';
import { emit } from '@tauri-apps/api/event';
import { SetupManager } from './SetupManager';

vi.mock('@tauri-apps/api/event', () => ({ emit: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
const demo = generateDemoSession();
const good = demo.laps.filter(usableLap);
const session: RecordedSession = {
  ...demo,
  id: 'one',
  gameVersion: 42,
  laps: good.map((l) => ({ ...l, weather: 'dry' })),
};
const row = summarizeSession(session);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  localStorage.clear();
});

it('offers a labelled demo and setup guidance with an empty, offline library', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  vi.mocked(invoke).mockResolvedValue([]);
  const view = render(<Analysis />);
  await view.findByText(/Select your simulator, enable local recording/);
  expect(view.queryByText(/Personal best/)).toBeNull();
  expect(
    view.queryByText(/NEW LOCAL PB|equivalent conditions cannot be confirmed/i),
  ).toBeNull();
  expect(invoke).toHaveBeenCalledTimes(1);
});

it('does not silently show a demo if local storage is unavailable', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.mocked(invoke).mockRejectedValue(new Error('offline'));
  const view = render(<Analysis />);
  await waitFor(() =>
    expect(view.container.querySelector('.card')).toBeTruthy(),
  );
  expect(view.queryByText(/Circuit de la Sarthe/)).toBeNull();
  vi.restoreAllMocks();
});

it('filters history and keeps other weather, session modes and builds out of the trend and PB', () => {
  const rows = [
    row,
    { ...row, id: 'wet', weather: 'wet' as const, referenceLapMs: 30000 },
    { ...row, id: 'old', gameVersion: 1 },
    { ...row, id: 'practice', sessionType: 'practice' as const },
    { ...row, id: 'other', carName: 'GT3' },
    { ...row, id: 'acc', source: 'acc' as const },
    { ...row, id: 'track', trackName: 'Spa' },
  ];
  expect(comboHistory(session, rows).times).toEqual([row]);
  expect(
    filteredHistory(rows, {
      source: 'lmu',
      trackName: row.trackName,
      carName: row.carName,
      gameVersion: '42',
      sessionType: 'race',
      weather: 'dry',
    }),
  ).toEqual([row]);
  expect(
    filteredHistory(rows, { trackName: 'Spa', weather: 'wet' }),
  ).toHaveLength(0);
  expect(parseRecordedSessionJson(session).gameVersion).toBe(42);
  expect(parseRecordedSessionJson(session).laps[0].weather).toBe('dry');
  expect(
    lapStints(
      [1, 2, 5, 6].map((lapNumber, i) => ({
        ...good[0],
        lapNumber,
        startedAtMs: i * good[0].lapTimeMs,
        samples: [],
      })),
    ),
  ).toEqual([1, 1, 2, 2]);
});

describe('recorded session navigation', () => {
  const wet: RecordedSession = {
    ...session,
    id: 'wet',
    trackName: 'Spa',
    carName: 'Škoda',
    startedAtMs: session.startedAtMs - 3600000,
    laps: good.map((l) => ({ ...l, weather: 'wet' })),
  };

  beforeAll(() => {
    // jsdom does not implement native modal dialogs.
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function () {
        this.open = true;
      };
      HTMLDialogElement.prototype.close = function () {
        this.open = false;
      };
    }
  });
  beforeEach(() => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    vi.mocked(invoke).mockImplementation(async (cmd, args) => {
      if (cmd === 'list_sessions') return [row, summarizeSession(wet)];
      if (cmd === 'load_session')
        return (args as { id: string }).id === 'wet' ? wet : session;
      return [];
    });
  });

  it('filters and searches without switching until a recording is chosen', async () => {
    const view = render(<Analysis />);
    const change = await view.findByRole('button', { name: 'Change session' });
    const current = view.getByRole('status', { name: 'Currently viewing' });
    fireEvent.click(change);
    fireEvent.click(view.getByText(/Filter history/));
    fireEvent.change(view.getByLabelText('Conditions'), {
      target: { value: 'wet' },
    });
    expect(view.container.querySelectorAll('.pair-record')).toHaveLength(1);
    expect(current.textContent).toContain(session.trackName);
    fireEvent.change(view.getByLabelText('Track'), {
      target: { value: session.trackName },
    });
    expect(view.getByText('No matching sessions.')).toBeTruthy();
    fireEvent.click(view.getAllByText('Clear filters')[0]);
    expect(view.container.querySelectorAll('.pair-record')).toHaveLength(2);
    fireEvent.change(view.getByRole('searchbox'), {
      target: { value: 'skoda SPA Le Mans Ultimate' },
    });
    expect(view.container.querySelectorAll('.pair-record')).toHaveLength(1);
    expect(invoke).not.toHaveBeenCalledWith('load_session', { id: wet.id });
    fireEvent.keyDown(view.getByRole('searchbox'), { key: 'Enter' });
    await waitFor(() => expect(current.textContent).toContain(wet.trackName));
    expect(view.queryByRole('dialog')).toBeNull();
    expect(
      view
        .getByRole('button', { name: 'Older session' })
        .hasAttribute('disabled'),
    ).toBe(true);
    fireEvent.click(view.getByRole('button', { name: 'Newer session' }));
    await waitFor(() =>
      expect(current.textContent).toContain(session.trackName),
    );
  });

  it('opens the HUD reference only on demand and keeps the selected report laps', async () => {
    const view = render(<Analysis />);
    const compare = await view.findByRole('button', {
      name: 'Choose laps A and B',
    });
    fireEvent.click(compare);
    fireEvent.click(
      view.getByRole('button', { name: 'A · Lap ' + good[1].lapNumber }),
    );
    fireEvent.click(view.getByText('Done'));
    const pair = compare.textContent;
    expect(pair).toContain('Lap ' + good[1].lapNumber);
    expect(invoke).not.toHaveBeenCalledWith('list_ai_laps', expect.anything());
    fireEvent.click(view.getByRole('button', { name: 'HUD reference' }));
    expect(view.getByRole('dialog', { name: 'HUD reference' })).toBeTruthy();
    expect(invoke).toHaveBeenCalledWith('list_ai_laps', {
      track: session.trackName,
    });
    fireEvent.click(view.getByRole('button', { name: 'Dismiss' }));
    expect(compare.textContent).toBe(pair);
  });

  it('offers export and sharing for the selected recording without starting either action', async () => {
    const view = render(<Analysis initialSessionId={wet.id} />);
    fireEvent.click(
      await view.findByRole('button', { name: 'Export or share' }),
    );
    const dialog = view.getByRole('dialog');
    expect(dialog.textContent).toContain(wet.trackName);
    expect(view.getByRole('button', { name: 'Export JSON' })).toBeTruthy();
    expect(view.getByRole('button', { name: 'Share Link' })).toBeTruthy();
    fireEvent.click(view.getByRole('button', { name: 'Dismiss' }));
    expect(view.queryByRole('dialog')).toBeNull();
  });

  it('asks before deleting and opens the remaining session after confirmation', async () => {
    const confirm = vi
      .fn()
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    vi.stubGlobal('confirm', confirm);
    const view = render(<Analysis initialSessionId={wet.id} />);
    fireEvent.click(
      await view.findByRole('button', { name: 'Change session' }),
    );
    const remove = view.getByRole('button', { name: /Delete session · Spa/ });
    fireEvent.click(remove);
    expect(invoke).not.toHaveBeenCalledWith(
      'delete_session',
      expect.anything(),
    );
    vi.mocked(invoke)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce([row]);
    fireEvent.click(remove);
    expect(invoke).toHaveBeenCalledWith('delete_session', { id: wet.id });
    await waitFor(() =>
      expect(
        view.getByRole('status', { name: 'Currently viewing' }).textContent,
      ).toContain(session.trackName),
    );
    expect(view.queryByRole('button', { name: 'Older session' })).toBeNull();
  });

  it('does not present a demo as a failed local recording and allows recovery', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      vi.mocked(invoke)
        .mockResolvedValueOnce([row, summarizeSession(wet)])
        .mockRejectedValueOnce(new Error('unreadable'));
      const view = render(<Analysis />);
      await view.findByText('Could not open this recording.');
      expect(view.queryByText(/STINT DEBRIEF/i)).toBeNull();
      expect(
        view.queryByRole('button', { name: 'Export or share' }),
      ).toBeNull();
      fireEvent.click(view.getByRole('button', { name: 'Change session' }));
      fireEvent.click(
        view.getByRole('button', { name: /^Spa/, pressed: false }),
      );
      await view.findByText(/STINT DEBRIEF/i);
      expect(
        view.getByRole('status', { name: 'Currently viewing' }).textContent,
      ).toContain('Spa');
    } finally {
      vi.restoreAllMocks();
    }
  });
});

it('links a measured A/B loss to the same map, traces and replay position', () => {
  const a = good[0];
  const b = {
    ...a,
    lapNumber: a.lapNumber + 1,
    lapTimeMs: a.lapTimeMs * 1.04,
    samples: a.samples.map((s) => ({ ...s, spd: s.spd * 0.94, t: s.t * 1.04 })),
  };
  const test = { ...session, laps: [a, b] };
  b.samples = b.samples.map((s) => ({ ...s, fuel: s.fuel - 5 }));
  const view = render(<SessionAnalysisView session={test} />);
  fireEvent.click(view.getByRole('button', { name: 'A · Lap ' + b.lapNumber }));
  fireEvent.click(view.getByRole('button', { name: 'B · Lap ' + b.lapNumber }));
  expect(view.getByText('A = lap before B').hasAttribute('disabled')).toBe(
    false,
  );
  fireEvent.click(view.getByText('A = lap before B'));
  expect(view.getByText(/B lost .* s vs A/)).toBeTruthy();
  fireEvent.click(view.getByRole('button', { name: /Inspect T/ }));
  const pos = view.getByLabelText('Lap distance (%)') as HTMLInputElement;
  expect(Number(pos.value)).toBeGreaterThan(0);
  expect(view.getByText(/Peak brake/)).toBeTruthy();
  expect(view.getByText(/Throttle at exit/)).toBeTruthy();
  fireEvent.change(pos, { target: { value: '4500' } });
  expect(view.container.querySelector('svg circle[r="4.4"]')).toBeTruthy();
  expect(
    view.container.querySelectorAll('svg line[stroke-dasharray="3 3"]').length,
  ).toBeGreaterThanOrEqual(3);
  fireEvent.click(view.getByRole('button', { name: /Replay/ }));
  expect(view.getByLabelText('Lap distance (%)').getAttribute('value')).toBe(
    '4500',
  );
  expect(view.container.querySelector('canvas')).toBeTruthy();
});

it('does not give a pair recommendation for missing traces or incompatible conditions', () => {
  const bad = {
    ...session,
    laps: [session.laps[0], { ...session.laps[1], weather: 'wet' as const }],
  };
  const view = render(<SessionAnalysisView session={bad} />);
  expect(view.getByText(/Incompatible laps/)).toBeTruthy();
  expect(view.queryByText(/B lost .* s vs A/)).toBeNull();
  expect(
    buildCoaching({ ...session, laps: [...bad.laps, ...session.laps] })
      .exercise,
  ).toBeNull();
  view.rerender(
    <SessionAnalysisView
      session={{ ...session, laps: [good[0], { ...good[1], valid: false }] }}
    />,
  );
  expect(view.getByText(/Select two distinct/)).toBeTruthy();
  view.rerender(<SessionAnalysisView session={{ ...session, laps: [] }} />);
  expect(view.container.textContent).not.toMatch(
    /NaN|Infinity|B lost|Driver Scorecard/,
  );
});

it('keeps saved HUD profiles, active widgets and placements through store reload', async () => {
  const preset = LAYOUT_PRESETS[0];
  const { useProfilesStore } = await import('../store/profiles');
  const profile = useProfilesStore.getState().save({
    name: 'Sprint',
    source: 'lmu',
    layout: preset.layout,
    active: preset.active,
  });
  saveOverlayPrefs({ ...preset, monitorId: 'display' });
  vi.resetModules();
  const next = await import('../store/profiles');
  expect(next.useProfilesStore.getState().profiles[0]).toEqual(profile);
  expect(loadOverlayPrefs()).toMatchObject({
    layout: preset.layout,
    active: preset.active,
    monitorId: 'display',
  });
});

it('explains setup units, group, vehicle, track and source revision', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  const item = { track: 'Spa', file: 'base.svm', vehicle: 'Car' };
  vi.mocked(invoke).mockImplementation(async (cmd) =>
    cmd === 'setup_list'
      ? { items: [item], tracks: ['Spa'] }
      : {
          vehicle: 'Car',
          revision: 'abc12345def',
          symmetric: false,
          settings: {
            'REARWING.RWSetting': { label: 'P3', index: 2, editable: true },
          },
        },
  );
  const view = render(<SetupManager />);
  expect(await view.findByText('Rear wing')).toBeTruthy();
  expect(view.getByText('Aerodynamics')).toBeTruthy();
  expect(view.getByText(/Original preserved.*abc12345/)).toBeTruthy();
});

it('calculates by laps and refuses empty fuel, impossible tank sizes or excessive virtual energy', () => {
  const view = render(
    <RacePlan
      baseline={{
        label: 'stint',
        lapTimeSec: 100,
        fuelPerLapL: 2,
        vePerLapPct: 10,
      }}
    />,
  );
  fireEvent.click(view.getByRole('button', { name: /Switch to laps/i }));
  expect(view.getByText('42.0 L')).toBeTruthy();
  for (const [label, value] of [
    ['Tank (L)', '0'],
    ['Tank (L)', '251'],
  ]) {
    fireEvent.change(view.getByLabelText(label), { target: { value } });
    expect(view.queryByText('42.0 L')).toBeNull();
  }
  fireEvent.change(view.getByLabelText('Tank (L)'), {
    target: { value: '60' },
  });
  expect(view.getByText('21.0 L')).toBeTruthy();
  fireEvent.change(view.getByLabelText(/FUEL .*LAP/i), {
    target: { value: '' },
  });
  expect(view.queryByText('42.0 L')).toBeNull();
});

it('does not request a lap time when planning a fixed distance without recordings', () => {
  const view = render(<RacePlan />);
  fireEvent.click(view.getByRole('button', { name: /Switch to laps/i }));
  fireEvent.change(view.getByLabelText(/FUEL .*LAP/i), {
    target: { value: '2.5' },
  });
  expect(view.getByText('52.5 L')).toBeTruthy();
  expect(view.queryByText('Estimated stops')).toBeNull();
});

it('handles fractional reserves, exact fuel limits and invalid numeric inputs', () => {
  const cfg = {
    ...DEFAULT_FUEL_CONFIG,
    mode: 'laps' as const,
    raceLaps: 20,
    marginLaps: 0,
    tankCapacityL: 58,
    fuelPerLapL: 2.9,
  };
  expect(calculateFuelStrategy(cfg)?.pitStops).toBe(0);
  expect(
    calculateFuelStrategy({ ...cfg, lapTimeSec: undefined })?.pitStops,
  ).toBe(0);
  expect(
    calculateFuelStrategy({ ...cfg, tankCapacityL: 60, marginLaps: 0.5 })
      ?.pitStops,
  ).toBe(0);
  expect(calculateFuelStrategy({ ...cfg, vePerLapPct: 100 })?.pitStops).toBe(
    19,
  );
  for (const patch of [
    { raceLaps: 0 },
    { raceLaps: 1.5 },
    { marginLaps: -1 },
    { marginLaps: 6 },
    { vePerLapPct: 101 },
    { fuelPerLapL: 0 },
    { mode: 'timed' as const, lapTimeSec: NaN },
    { tankCapacityL: Infinity },
    { tankCapacityL: 5, fuelPerLapL: 6 },
    { mode: 'timed' as const, raceMinutes: 0 },
  ]) {
    expect(calculateFuelStrategy({ ...cfg, ...patch })).toBeNull();
  }
});

it('clears the garage prediction while editing without persisting an invalid fuel value', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  vi.mocked(invoke).mockResolvedValue([]);
  vi.mocked(emit).mockResolvedValue(undefined);
  const view = render(<PreRaceCard />);
  const field = view.getByLabelText(/FUEL .*LAP/i);
  const saved = localStorage.getItem('pitwall.prerace.v1');
  expect(saved).toBeTruthy();
  fireEvent.change(field, { target: { value: '' } });
  expect(view.getByRole('alert')).toBeTruthy();
  expect(emit).toHaveBeenLastCalledWith('overlay:prerace', null);
  expect(localStorage.getItem('pitwall.prerace.v1')).toBe(saved);
  fireEvent.change(field, { target: { value: '2.8' } });
  await waitFor(() => expect(view.queryByRole('alert')).toBeNull());
  expect(emit).toHaveBeenLastCalledWith(
    'overlay:prerace',
    expect.objectContaining({ result: expect.any(Object) }),
  );
});
