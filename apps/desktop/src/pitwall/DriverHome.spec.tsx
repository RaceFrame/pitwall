import { fireEvent, render } from '@testing-library/react';
import { generateDemoSession, summarizeSession } from '@pitwall/analysis';
import { DriverHome } from './DriverHome';
import { Analysis } from './analysis';
import { invoke } from '@tauri-apps/api/core';
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const session = {
  ...generateDemoSession(),
  id: 'lmu-saved',
  trackName: 'Le Mans',
};
const latest = summarizeSession(session);
const earlier = {
  ...latest,
  id: 'earlier',
  startedAtMs: latest.startedAtMs - 86400000,
};
const unrelated = {
  ...latest,
  id: 'other',
  carName: 'Other car',
  referenceLapMs: 55000,
};
const actions = { onAnalysis: vi.fn(), onProfile: vi.fn(), onRace: vi.fn() };
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it('separates the demo from personal records and opens the sample report', () => {
  const view = render(<DriverHome recording={null} {...actions} />);
  expect(view.getByText(/Demo session/i)).toBeTruthy();
  expect(view.queryByText('Personal best')).toBeNull();
  fireEvent.click(view.getByText('Explore demo report'));
  expect(actions.onAnalysis).toHaveBeenCalledWith(generateDemoSession().id);
});
it('filters progression and ties every action to the displayed recording', () => {
  const view = render(
    <DriverHome
      recording={{ session, history: [unrelated, latest, earlier] }}
      {...actions}
    />,
  );
  expect(view.getByText(/Session bests/)).toBeTruthy();
  expect(view.getByText('2')).toBeTruthy();
  expect(view.getByLabelText('Recorded racing line')).toBeTruthy();
  fireEvent.click(view.getByRole('button', { name: 'Laps' }));
  expect(view.getByText(/Valid laps ·/)).toBeTruthy();
  for (const label of ['Review stint', 'Plan a race', 'Driver Profile'])
    fireEvent.click(view.getByText(label));
  for (const action of Object.values(actions))
    expect(action).toHaveBeenCalledWith(session.id);
});
it('leaves unavailable data blank when a recording has no valid laps', () => {
  const empty = { ...session, laps: [] };
  const view = render(
    <DriverHome
      recording={{ session: empty, history: [summarizeSession(empty)] }}
      {...actions}
    />,
  );
  expect(view.getByText(/Complete two valid laps/)).toBeTruthy();
  expect(view.queryByLabelText('Recorded racing line')).toBeNull();
  expect(view.container.textContent).not.toMatch(/NaN|Infinity/);
});
it('opens the requested LMU stint when another simulator was used more recently', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  vi.mocked(invoke).mockImplementation(async (cmd) =>
    cmd === 'list_sessions'
      ? [{ ...unrelated, source: 'acc' }, latest]
      : session,
  );
  const view = render(<Analysis profile initialSessionId={session.id} />);
  const current = await view.findByRole('status', { name: 'Currently viewing' });
  expect(current.textContent).toContain(session.trackName);
  expect(invoke).toHaveBeenCalledWith('load_session', { id: session.id });
});
