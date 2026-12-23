import { fireEvent, render } from '@testing-library/react';
import { generateDemoSession, summarizeSession } from '@pitwall/analysis';
import { invoke } from '@tauri-apps/api/core';
import { Analysis } from './analysis';
import { RaceCenter } from './RaceCenter';
import { personalLap } from './driverMetrics';
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const demo = generateDemoSession();
const lap = personalLap(demo)!;
const session = {
  ...demo,
  id: 'saved',
  laps: [1, 2, 3, 4, 5].map((lapNumber) => ({
    ...lap,
    lapNumber,
    lapTimeMs: 100000,
    samples: lap.samples.map(s=>({...s,t:s.d*100})),
    valid: lapNumber !== 2,
    fuelUsedL: 2,
  })),
};

it('uses valid laps, breaks streaks and recalculates estimates without editing the garage setup', () => {
  const view = render(
    <RaceCenter session={session} pbMs={98000} demo={false} />,
  );
  expect(view.getByText('3 consecutive laps')).toBeTruthy();
  expect(view.getByText('38.0 L')).toBeTruthy();
  fireEvent.click(view.getByText('101%'));
  expect(view.getByText('0 consecutive laps')).toBeTruthy();
  fireEvent.change(view.getByLabelText('Duration (min)'), {
    target: { value: '60' },
  });
  expect(view.getByText('74.0 L')).toBeTruthy();
  expect(view.queryByText('Estimated stops')).toBeNull();
  fireEvent.change(view.getByLabelText('Tank (L)'), {
    target: { value: '60' },
  });
  expect(view.getByText('Estimated stops')).toBeTruthy();
  expect(localStorage.getItem('pitwall.prerace.v1')).toBeNull();
});
it('does not use invalid laps to calculate a plan', () => {
  const view = render(
    <RaceCenter
      session={{ ...session, laps: [session.laps[1]] }}
      pbMs={null}
      demo={false}
    />,
  );
  expect(view.getByText(/Record a complete/)).toBeTruthy();
  expect(view.queryByText('Start fuel')).toBeNull();
});
it('opens an LMU recording even if the latest drive used ACC', async () => {
  const acc = {
    ...session,
    id: 'acc',
    source: 'acc' as const,
    carName: 'ACC car',
  };
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  try {
    vi.mocked(invoke).mockImplementation(async (cmd, args) => {
      if (cmd === 'list_sessions')
        return [summarizeSession(acc), summarizeSession(session)];
      return (args as { id: string }).id === 'acc' ? acc : session;
    });
    const view = render(<Analysis race />);
    await view.findByText('3 consecutive laps');
    expect(view.queryByText(/ACC car/)).toBeNull();
    view.rerender(<Analysis />);
    expect(view.getByText(/STINT DEBRIEF/i)).toBeTruthy();
  } finally {
    vi.unstubAllGlobals();
  }
});
