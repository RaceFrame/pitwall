import { render, fireEvent } from '@testing-library/react';
import { invoke } from '@tauri-apps/api/core';
import {
  generateDemoSession,
  SessionAnalysisView,
  summarizeSession,
} from '@pitwall/analysis';
import { personalLap } from './driverMetrics';
import { Analysis } from './analysis';
import { useTelemetryStore } from '../store/telemetry';
import { act } from '@testing-library/react';
import { CoachCard } from './CoachCard';
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const demo = generateDemoSession();
const fast = personalLap(demo)!;
const laps = Array.from({ length: 5 }, (_, i) => ({
  ...fast,
  lapNumber: i + 1,
}));
const current = { ...demo, id: 'current', laps };
const previous = {
  ...current,
  id: 'old',
  startedAtMs: current.startedAtMs - 60000,
  laps: laps.map((l, i) =>
    i === 0
      ? l
      : {
          ...l,
          lapTimeMs: l.lapTimeMs * 1.03,
          samples: l.samples.map((s) => ({ ...s, t: s.t * 1.03 })),
        },
  ),
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
it('measures the last matching goal only, ignoring newer recordings and other cars', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  vi.mocked(invoke).mockResolvedValue(previous);
  const row = summarizeSession(previous);
  const history = [
    row,
    { ...row, id: 'future', startedAtMs: current.startedAtMs + 1 },
    {
      ...row,
      id: 'other',
      carName: 'Other',
      startedAtMs: current.startedAtMs - 1,
    },
    { ...row, id: 'earlier', startedAtMs: row.startedAtMs - 1 },
  ];
  const view = render(<CoachCard session={current} history={history} />);
  expect(await view.findByText(/Goal reached · T/)).toBeTruthy();
  expect(view.getByText(/Best run 5 \/ 5/)).toBeTruthy();
  expect(invoke).toHaveBeenCalledWith('load_session', { id: 'old' });
  expect(invoke).toHaveBeenCalledTimes(1);
});
it('refreshes the saved recording after returning to the garage', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  const initial = useTelemetryStore.getState();
  useTelemetryStore.setState({ source: 'lmu', status: 'driving' });
  let saved = current;
  vi.mocked(invoke).mockImplementation(async (cmd) =>
    cmd === 'list_sessions' ? [summarizeSession(saved)] : saved,
  );
  try {
    const view = render(<Analysis />);
    await view.findByText(/Next session · 3 consecutive/);
    saved = { ...previous, id: current.id, startedAtMs: current.startedAtMs };
    act(() => useTelemetryStore.setState({ status: 'garage' }));
    await view.findByText(/Next session · 5 consecutive/);
  } finally {
    useTelemetryStore.setState(initial);
  }
});
it('opens the representative lap against the session best, even with a historical PB', () => {
  const view = render(
    <SessionAnalysisView
      session={previous}
      historicalLap={{ ...fast, lapNumber: 42 }}
      renderCoach={(replay) => (
        <CoachCard session={previous} demo history={[]} replay={replay} />
      )}
    />,
  );
  fireEvent.click(view.getByText(/Replay T[0-9]/));
  expect(view.getByText(/Heading Up/i)).toBeTruthy();
  expect(view.getByText(/REF · LAP 1$/)).toBeTruthy();
  expect(view.queryByText(/PB · LAP 42/)).toBeNull();
  expect(invoke).not.toHaveBeenCalled();
});
