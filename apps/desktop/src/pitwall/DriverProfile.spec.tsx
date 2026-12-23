import { fireEvent, render, waitFor } from '@testing-library/react';
import { Analysis } from './analysis';
import { invoke } from '@tauri-apps/api/core';
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
import {
  generateDemoSession,
  summarizeSession,
  SessionAnalysisView,
  buildStintReport,
} from '@pitwall/analysis';
import { comboHistory, driverMetrics, personalLap } from './driverMetrics';

describe('local driver development', () => {
  const session = generateDemoSession();
  const lap = personalLap(session)!;
  const row = summarizeSession(session);
  const older = {
    ...row,
    id: 'old',
    startedAtMs: row.startedAtMs - 10000,
    referenceLapMs: lap.lapTimeMs - 1000,
  };
  it('keeps only matching simulator, track and car in chronological order', () => {
    const { pb, times } = comboHistory(session, [
      row,
      older,
      { ...older, source: 'mock' },
      { ...older, trackName: 'elsewhere' },
      { ...older, carName: 'other' },
      { ...older, referenceLapMs: null },
    ]);
    expect(times).toEqual([older, row]);
    expect(pb).toBe(older);
  });
  it('never promotes an invalid lap or partial recording and skips missing axes', () => {
    const partial = {
      ...session,
      laps: [
        { ...lap, valid: false },
        { ...lap, samples: lap.samples.slice(0, 10) },
      ],
    };
    expect(summarizeSession(partial).referenceLapMs).toBeNull();
    expect(personalLap(partial)).toBeUndefined();
    expect(driverMetrics(partial, null).axes.map((a) => a.score)).toEqual([
      null,
      null,
      null,
      null,
      0,
    ]);
    expect(
      driverMetrics({ ...session, laps: [lap] }, lap.lapTimeMs).axes.map(
        (a) => a.score,
      ),
    ).toEqual([100, null, null, null, 100]);
  });
  it('shows trends and opens the selected analysis', async () => {
    const open = vi.fn();
    const select = vi.fn();
    const recent = { ...session, id: 'recent' };
    const prior = { ...session, id: 'old', startedAtMs: older.startedAtMs };
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    try {
      vi.mocked(invoke).mockImplementation(async (cmd, args) => {
        if (cmd === 'list_sessions')
          return [summarizeSession(recent), summarizeSession(prior)];
        return (args as { id: string }).id === 'old' ? prior : recent;
      });
      const view = render(
        <Analysis profile onAnalyze={open} onSelected={select} />,
      );
      expect(await view.findByRole('img')).toBeTruthy();
      fireEvent.click(view.getByRole('button', { name: 'Older session' }));
      await waitFor(() => expect(select).toHaveBeenLastCalledWith('old'));
      fireEvent.click(view.getByText(/Analyze session/));
      expect(open).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('loads the matching local PB and carries it into the replay', async () => {
    const saved = { ...session, id: 'current' };
    const ghost = {
      ...session,
      id: 'old',
      startedAtMs: older.startedAtMs,
      laps: [
        {
          ...lap,
          lapTimeMs: older.referenceLapMs,
          samples: lap.samples.map((s) => ({ ...s, t: s.t * 0.99 })),
        },
      ],
    };
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    try {
      vi.mocked(invoke).mockImplementation(async (cmd, args) => {
        if (cmd === 'list_sessions')
          return [summarizeSession(saved), summarizeSession(ghost)];
        return (args as { id: string }).id === 'old' ? ghost : saved;
      });
      const view = render(<Analysis profile />);
      await view.findByRole('button', { name: 'Change session' });
      view.rerender(<Analysis />);
      await view.findByText(/vs PB Lap/);
      fireEvent.click(view.getAllByText('2D')[0]);
      expect(view.getByText(/Heading Up/i)).toBeTruthy();
      expect(view.getByText(/PB · LAP/)).toBeTruthy();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('compares identical lap numbers from separate sessions, including traces', () => {
    const ghost = {
      ...lap,
      lapTimeMs: older.referenceLapMs,
      samples: lap.samples.map((s) => ({ ...s, t: s.t * 0.99 })),
    };
    const report = buildStintReport(session, ghost, lap);
    expect(report.topLosses.length).toBeGreaterThan(0);
    expect(report.theoreticalBestMs).toBe(
      buildStintReport(session, lap, undefined).theoreticalBestMs,
    );
    const view = render(
      <SessionAnalysisView session={session} historicalLap={ghost} />,
    );
    expect(view.getByText(/vs PB Lap/)).toBeTruthy();
    fireEvent.click(view.getAllByText('Traces')[0]);
    expect(view.getByText(/PB · LAP/)).toBeTruthy();
  });
});
