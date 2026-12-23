import { expect, it } from 'vitest';
import { generateDemoSession } from '@pitwall/analysis';
import { bestContribution } from './community';
const demo = generateDemoSession();
const timed=(seconds:number)=>({ ...demo.laps[0], valid: true, lapTimeMs: seconds*1000, samples:demo.laps[0].samples.map(s=>({...s,t:s.d*seconds})) });
const lap=timed(90);
const session = {
  ...demo,
  source: 'lmu' as const,
  startedAtMs: 100,
  laps: [lap],
};
it('never sends pre-consent, invalid, partial or non-LMU laps', () => {
  expect(bestContribution(session, 100, 'test')).toBeNull();
  expect(
    bestContribution({ ...session, source: 'mock' }, 0, 'test'),
  ).toBeNull();
  for (const bad of [{ valid: false }, { samples: lap.samples.slice(0, 20) }]) {
    expect(
      bestContribution({ ...session, laps: [{ ...lap, ...bad }] }, 0, 'test'),
    ).toBeNull();
  }
});
it('only sends the best valid lap and omits local identifiers', () => {
  const data = bestContribution(
    {
      ...session,
      laps: [
        lap,
        { ...lap, ...timed(80) },
        { ...lap, ...timed(70), valid: false },
      ],
    },
    1,
    'test',
  );
  expect(data?.lapTimeMs).toBe(80000);
  expect(data).not.toHaveProperty('startedAtMs');
  expect(data).not.toHaveProperty('id');
});

it('selects only laps started after consent in a session already underway', () => {
  const laps = [
    { ...lap, ...timed(76) }, // Legacy recording in an older session.
    { ...lap, startedAtMs: 150, ...timed(77) },
    { ...lap, startedAtMs: 200, ...timed(78) },
    { ...lap, startedAtMs: 250, ...timed(82) },
    { ...lap, startedAtMs: 300, ...timed(81) },
  ];
  const data = bestContribution({ ...session, laps }, 200, 'test');
  expect(data?.lapTimeMs).toBe(81000);
  expect(data).not.toHaveProperty('startedAtMs');
  expect(bestContribution({ ...session, laps }, 300, 'test')).toBeNull();
});
