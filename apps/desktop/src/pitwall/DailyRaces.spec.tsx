import { fireEvent, render, waitFor } from '@testing-library/react';
import { generateDemoSession, summarizeSession } from '@pitwall/analysis';
import { invoke } from '@tauri-apps/api/core';
import { Analysis } from './analysis';
import { DailyRaces } from './DailyRaces';
import {
  bundled,
  starts,
  validSchedule,
  readCustom,
  cacheKey,
  matches,
} from './dailySchedule';
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
// Freeze the test rotation independently from the regularly refreshed calendar.
vi.mock('../../../landing/public/lmu-daily.json?raw', () => ({
  default: JSON.stringify({
    from: '2026-12-21',
    until: '2026-12-22',
    races: [
      {
        name: 'LMGT3 Fixed',
        track: 'Spa',
        layout: 'WEC',
        cars: 'GT3',
        minutes: 20,
        offset: 36,
        interval: 48,
      },
      {
        name: 'ELMS Super 60',
        track: 'Indianapolis',
        layout: 'RC',
        cars: 'LMP2',
        minutes: 60,
        offset: 40,
        interval: 80,
      },
    ],
  }),
}));
const now = Date.parse('2026-12-21T09:10:00Z');
const demo = generateDemoSession();
const spa = {
  ...demo,
  id: 'spa',
  trackName: 'Circuit de Spa-Francorchamps',
  carName: 'LMGT3',
};
beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(now);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('calculates upcoming UTC sessions within the published window only', () => {
  expect(validSchedule(bundled)).toBe(true);
  const list = starts(bundled, now);
  expect(list.find((s) => s.track === 'Spa')?.at).toBe(
    Date.parse('2026-12-21T09:24Z'),
  );
  expect(list.find((s) => s.track === 'Indianapolis')?.at).toBe(
    Date.parse('2026-12-21T10:00Z'),
  );
  expect(starts(bundled, Date.parse('2026-12-22T00:00Z'))).toEqual([]);
  expect(
    validSchedule({
      ...bundled,
      races: [{ ...bundled.races[0], interval: 0 }],
    }),
  ).toBe(false);
  expect(validSchedule(null as never)).toBe(false);
  const race = list.find((s) => s.track === 'Spa')!;
  expect(matches(summarizeSession(spa), race)).toBe(true);
  expect(
    matches({ ...summarizeSession(spa), trackName: 'Spa (Historic)' }, race),
  ).toBe(false);
  expect(matches({ ...summarizeSession(spa), source: 'acc' }, race)).toBe(
    false,
  );
});
it('keeps offline selections and accepts valid calendar updates only', async () => {
  const get = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ ...bundled, until: '2026-11-01' }))
    .mockResolvedValueOnce(Response.json(bundled));
  vi.stubGlobal('fetch', get);
  const view = render(<DailyRaces rows={[]} plan={null} onPlan={vi.fn()} />);
  expect(get).not.toHaveBeenCalled();
  fireEvent.click(view.getByText('Check for updates'));
  await view.findByText(/No verified update/);
  expect(localStorage.getItem(cacheKey)).toBeNull();
  fireEvent.click(view.getByText('Check for updates'));
  await view.findByText('Calendar checked.');
  expect(JSON.parse(localStorage.getItem(cacheKey)!)).toEqual(bundled);
});
it('saves a personal start in local time and removes it', () => {
  const view = render(<DailyRaces rows={[]} plan={null} onPlan={vi.fn()} />);
  for (const [label, value] of [
    ['Series', 'Personal sprint'],
    ['Track', 'Spa'],
    ['Layout', 'WEC'],
    ['Classes', 'GT3'],
    ['Race minutes', '25'],
    ['Session start · local time', '2026-12-24T11:15'],
  ]) {
    fireEvent.change(view.getByLabelText(label), { target: { value } });
  }
  fireEvent.click(view.getByText('Save locally'));
  expect(readCustom()[0].at).toBe(new Date('2026-12-24T11:15').getTime());
  fireEvent.click(view.getByText('Remove saved race'));
  expect(readCustom()).toEqual([]);
});
it('prepares the selected track and duration using local telemetry', async () => {
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  const latest = { ...demo, id: 'latest', trackName: 'Monza' };
  vi.mocked(invoke).mockImplementation(async (cmd, args) => {
    if (cmd === 'list_sessions')
      return [summarizeSession(latest), summarizeSession(spa)];
    return (args as { id: string }).id === 'spa' ? spa : latest;
  });
  const view = render(<Analysis race />);
  const current = await view.findByRole('status', { name: 'Currently viewing' });
  expect(current.textContent).toContain(latest.trackName);
  const select = view.getByLabelText('Daily race') as HTMLSelectElement;
  const option = Array.from(select.options).find((o) =>
    o.text.includes('LMGT3 Fixed'),
  )!;
  fireEvent.change(select, { target: { value: option.value } });
  fireEvent.click(view.getByText('Prepare 20 min race'));
  await waitFor(() =>
    expect(
      (view.getByLabelText('Duration (min)') as HTMLInputElement).value,
    ).toBe('20'),
  );
  expect(current.textContent).toContain(spa.trackName);
  fireEvent.click(view.getByText('Clear plan'));
  expect(
    (view.getByLabelText('Duration (min)') as HTMLInputElement).value,
  ).toBe('30');
});
