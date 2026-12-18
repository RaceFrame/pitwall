import { useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type {
  RecordedSession,
  RecordedSessionSummary,
} from '@pitwall/analysis';
import { bestContribution } from './community';

const target = import.meta.env.VITE_COMMUNITY_TARGET ||
  (import.meta.env.DEV ? 'dev' : 'production');
const endpoint = import.meta.env.DEV
  ? target === 'dev' ? 'http://127.0.0.1:8788/v1/community'
    : target === 'staging' ? 'http://127.0.0.1:8789/v1/community' : null
  : target === 'production' ? 'https://api.pitwalloverlay.com/v1/community' : null;
const key = target === 'production' ? 'pitwall.community.v1' : 'pitwall.community.v1.' + target;
type Choice = { token: string; since: number | null };
const available =
  endpoint !== null &&
  import.meta.env.VITE_COMMUNITY_ENABLED === 'true' &&
  '__TAURI_INTERNALS__' in window;
function read(): Choice | null {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    if (
      /^[a-f0-9]{64}$/.test(v?.token) &&
      (v.since === null || (Number.isSafeInteger(v.since) && v.since > 0))
    )
      return v;
  } catch {
    /* Missing or damaged settings never enable uploads. */
  }
  return null;
}

async function request(token: string, signal: AbortSignal, body?: string) {
  if (!endpoint) throw Error('Invalid community environment');
  const response = await fetch(endpoint, {
    method: body ? 'PUT' : 'DELETE',
    body,
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
    redirect: 'error',
    credentials: 'omit',
    headers: {
      Authorization: 'Contribution ' + token,
      'Content-Type': 'application/json',
    },
  });
  if (response.status !== 204) throw Error('Contribution unavailable');
}

export function useCommunity(idle: boolean) {
  const [choice, setChoice] = useState(read);
  const [notice, setNotice] = useState('');
  const [deleting, setDeleting] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!available || !choice?.since || !idle) return;
    const { since, token } = choice;
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    async function sync() {
      const cutoff = Math.max(since, Date.now() - 7 * 86400000);
      const rows = await invoke<RecordedSessionSummary[]>('list_sessions', {
        since: cutoff,
      });
      let failed = false;
      for (const row of rows) {
        if (signal.aborted) return;
        if (row.source !== 'lmu') continue;
        try {
          const id = key + '.' + since + '.' + row.id;
          const state = JSON.parse(localStorage.getItem(id) || 'null') || {
            uuid: crypto.randomUUID(),
          };
          if (state.count === row.lapCount) continue;
          localStorage.setItem(id, JSON.stringify(state));
          const session = await invoke<RecordedSession>('load_session', {
            id: row.id,
          });
          const data = bestContribution(session, cutoff, state.uuid);
          if (!data || signal.aborted) continue;
          const current = read();
          if (current?.since !== since || current.token !== token) return;
          if (!state.best || data.lapTimeMs < state.best) {
            await request(token, signal, JSON.stringify(data));
            state.best = data.lapTimeMs;
          }
          state.count = session.laps.length;
          localStorage.setItem(id, JSON.stringify(state));
        } catch {
          failed = true;
        }
      }
      if (!signal.aborted)
        setNotice(
          failed ? 'Some laps could not sync. Will retry next time.' : '',
        );
    }
    const timer = setTimeout(
      () =>
        void sync().catch(() => {
          if (!signal.aborted)
            setNotice('Sync unavailable. Will retry next time.');
        }),
      5000,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [choice, idle]);

  if (!available) return null;
  function change(next: Choice | null) {
    active.current?.abort();
    setNotice('');
    setChoice(next);
    if (next) localStorage.setItem(key, JSON.stringify(next));
    else localStorage.removeItem(key);
  }
  async function erase() {
    if (
      !choice ||
      !window.confirm(
        'Stop contributing and permanently delete uploaded laps from this installation?',
      )
    )
      return;
    change({ ...choice, since: null });
    setDeleting(true);
    try {
      await request(choice.token, AbortSignal.timeout(20000));
      change(null);
      setNotice('Contributions deleted. Local sessions kept.');
    } catch {
      setNotice('Deletion failed. Uploads stopped. Please retry deletion.');
    } finally {
      setDeleting(false);
    }
  }
  return (
    <section className="card" style={{ padding: 16, marginBottom: 22 }}>
      <strong>LMU community data {choice?.since ? 'ON' : 'OFF'}
        {import.meta.env.DEV && ' (' + target + ')'}
      </strong>
      <p style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--tx-2)' }}>
        Help build pace benchmarks and driving analysis. When you opt in,
        only laps that start after you enable contributions qualify, including
        in the current LMU session. While off track, PITWALL automatically sends
        the best qualifying lap per session to Supabase. Includes driving inputs,
        position, tyres, fuel, energy, car, circuit, session type, temperatures
        and a random installation identifier. No public link or account. Turn
        off to stop future uploads. Delete uploaded laps here before resetting
        the app.
      </p>
      <button
        className="btn"
        disabled={deleting}
        onClick={() => {
          const token =
            choice?.token ??
            Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
              b.toString(16).padStart(2, '0'),
            ).join('');
          change({ token, since: choice?.since ? null : Date.now() });
        }}
      >
        {choice?.since ? 'Stop contributing' : 'Enable automatic contributions'}
      </button>
      {choice && (
        <button className="btn" disabled={deleting} onClick={erase}>
          Delete contributions
        </button>
      )}
      <div role="status">{notice}</div>
    </section>
  );
}
