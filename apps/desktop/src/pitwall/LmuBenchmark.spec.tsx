import { fireEvent, render } from '@testing-library/react';
import { generateDemoSession } from '@pitwall/analysis';
import { LmuBenchmark } from './LmuBenchmark';
const session = {
  ...generateDemoSession(),
  source: 'lmu' as const,
  trackName: 'Spa',
  carName: 'GT3',
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it('only queries on demand and calculates the PB gap locally', async () => {
  vi.stubEnv('VITE_LMU_BENCHMARKS', 'true');
  vi.stubEnv('VITE_COMMUNITY_TARGET', 'staging');
  const get = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(
      Response.json({
        contributors: 20,
        p10: 90000,
        p25: 91000,
        p50: 93000,
        p75: 95000,
      }),
    );
  vi.stubGlobal('fetch', get);
  const view = render(
    <LmuBenchmark session={session} demo={false} pbMs={92000} />,
  );
  expect(get).not.toHaveBeenCalled();
  fireEvent.click(view.getByText('Compare pace'));
  await view.findByText(/Waiting for 20/);
  expect(get.mock.calls[0][0]).toBe(
    'http://127.0.0.1:8789/v1/community/benchmark?track=Spa&car=GT3',
  );
  fireEvent.click(view.getByText('Compare pace'));
  expect(await view.findByText('-1.00 s')).toBeTruthy();
});
it('excludes demo and non-LMU records', () => {
  vi.stubEnv('VITE_LMU_BENCHMARKS', 'true');
  const view = render(<LmuBenchmark session={session} demo pbMs={null} />);
  expect(view.container.childElementCount).toBe(0);
  view.rerender(
    <LmuBenchmark
      session={{ ...session, source: 'acc' }}
      demo={false}
      pbMs={null}
    />,
  );
  expect(view.container.childElementCount).toBe(0);
});
