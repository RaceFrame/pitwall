import { act, fireEvent, render } from '@testing-library/react';
import { it, expect, vi, afterEach } from 'vitest';
import { generateDemoSession } from '@pitwall/analysis';
const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
afterEach(() => {
  vi.resetModules();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  localStorage.clear();
});
it('keeps staging consent separate and targets the local staging API', async () => {
  vi.stubEnv('VITE_COMMUNITY_ENABLED', 'true');
  vi.stubEnv('VITE_COMMUNITY_TARGET', 'staging');
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  vi.stubGlobal('confirm', () => true);
  const send = vi.fn().mockResolvedValue({ status: 204 });
  vi.stubGlobal('fetch', send);
  const { useCommunity } = await import('./CommunitySettings');
  function Settings() {
    return useCommunity(false);
  }
  const view = render(<Settings />);
  fireEvent.click(view.getByText('Enable automatic contributions'));
  expect(localStorage.getItem('pitwall.community.v1.staging')).toBeTruthy();
  expect(localStorage.getItem('pitwall.community.v1.dev')).toBeNull();
  await act(async () => {
    fireEvent.click(view.getByText('Delete contributions'));
  });
  expect(send.mock.calls[0][0]).toBe('http://127.0.0.1:8789/v1/community');
  view.unmount();
});
it('requires opt-in, waits until off track, skips duplicates and stops on withdrawal', async () => {
  vi.stubEnv('VITE_COMMUNITY_ENABLED', 'true');
  vi.stubGlobal('__TAURI_INTERNALS__', {});
  const send = vi.fn().mockResolvedValue({ status: 204 });
  vi.stubGlobal('fetch', send);
  vi.stubGlobal('confirm', () => true);
  const { useCommunity } = await import('./CommunitySettings');
  vi.useFakeTimers();
  function Settings({ idle }: { idle: boolean }) {
    return useCommunity(idle);
  }
  const view = render(<Settings idle />);
  const tick = () =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
  await tick();
  expect(invoke).not.toHaveBeenCalled();
  view.rerender(<Settings idle={false} />);
  fireEvent.click(view.getByText('Enable automatic contributions'));
  const demo = generateDemoSession();
  const session = {
    ...demo,
    source: 'lmu',
    startedAtMs: Date.now() - 120000,
    laps: [
      { ...demo.laps[0], valid: true, startedAtMs: Date.now() - 100000, lapTimeMs: 78000, samples:demo.laps[0].samples.map(s=>({...s,t:s.d*78})) },
      { ...demo.laps[0], valid: true, startedAtMs: Date.now() + 1, lapTimeMs: 81000, samples:demo.laps[0].samples.map(s=>({...s,t:s.d*81})) },
    ],
  };
  invoke.mockImplementation((name) =>
    Promise.resolve(
      name === 'list_sessions' ? [{ ...session, lapCount: session.laps.length }] : session,
    ),
  );
  await tick();
  expect(send).not.toHaveBeenCalled();
  view.rerender(<Settings idle />);
  await tick();
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0]).toBe('http://127.0.0.1:8788/v1/community');
  expect(localStorage.getItem('pitwall.community.v1')).toBeNull();
  expect(send.mock.calls[0][1].method).toBe('PUT');
  expect(JSON.parse(send.mock.calls[0][1].body).lapTimeMs).toBe(81000);
  view.rerender(<Settings idle={false} />);
  view.rerender(<Settings idle />);
  await tick();
  expect(send).toHaveBeenCalledTimes(1);
  fireEvent.click(view.getByText('Stop contributing'));
  invoke.mockClear();
  await tick();
  expect(invoke).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.click(view.getByText('Delete contributions'));
  });
  expect(send.mock.calls[1][1].method).toBe('DELETE');
  expect(view.getByText(/Contributions deleted/)).toBeTruthy();
});
