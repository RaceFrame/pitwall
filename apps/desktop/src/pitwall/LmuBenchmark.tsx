import { useEffect, useRef, useState } from 'react';
import { fmtTime } from '@pitwall/ui';
import type { RecordedSession } from '@pitwall/analysis';

type Bands = {
  contributors: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
};
type State = 'idle' | 'loading' | 'empty' | 'error' | Bands;
function valid(b: Bands) {
  return (
    Number.isInteger(b?.contributors) &&
    b.contributors >= 20 &&
    [b.p10, b.p25, b.p50, b.p75].every(
      (v, i, all) =>
        Number.isInteger(v) &&
        v >= 5000 &&
        v <= 3600000 &&
        (!i || v >= all[i - 1]),
    )
  );
}

export function LmuBenchmark({
  session,
  pbMs,
  demo,
}: {
  session: RecordedSession;
  pbMs: number | null;
  demo: boolean;
}) {
  const [state, setState] = useState<State>('idle');
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  const target = import.meta.env.VITE_COMMUNITY_TARGET || 'dev';
  const port = target === 'dev' ? 8788 : target === 'staging' ? 8789 : null;
  if (
    demo ||
    session.source !== 'lmu' ||
    !import.meta.env.DEV ||
    !port ||
    import.meta.env.VITE_LMU_BENCHMARKS !== 'true'
  )
    return null;
  async function compare() {
    const query = new URLSearchParams({
      track: session.trackName,
      car: session.carName,
    });
    const controller = new AbortController();
    current.current = controller;
    const timer = setTimeout(() => controller.abort(), 10000);
    setState('loading');
    try {
      const response = await fetch(
        'http://127.0.0.1:' + port + '/v1/community/benchmark?' + query,
        { signal: controller.signal, credentials: 'omit', cache: 'no-store' },
      );
      if (response.status === 204) {
        setState('empty');
        return;
      }
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!valid(data)) throw Error();
      setState(data);
    } catch {
      setState('error');
    } finally {
      clearTimeout(timer);
    }
  }
  return (
    <section className="card">
      <div className="dp-row">
        <h3>LMU community · Beta</h3>
        <button
          className="btn ghost"
          disabled={state === 'loading'}
          onClick={compare}
        >
          {state === 'loading' ? 'Checking…' : 'Compare pace'}
        </button>
      </div>
      <p>
        Only the track and car names are sent. Your lap stays on this device.
      </p>
      {state === 'empty' && (
        <p role="status">
          Waiting for 20 distinct installations on this combination.
        </p>
      )}
      {state === 'error' && (
        <p role="status">Community times unavailable. Try again later.</p>
      )}
      {typeof state === 'object' && (
        <>
          <p>
            {state.contributors} installations · one best lap each · mixed
            conditions
          </p>
          {(
            [
              ['Top 10%', state.p10],
              ['Top 25%', state.p25],
              ['Median', state.p50],
              ['75th percentile', state.p75],
            ] as const
          ).map(([label, ms]) => (
            <div key={label} className="dp-row dp-axis">
              <strong>{label}</strong>
              <span className="mono">{fmtTime(ms / 1000)}</span>
              {pbMs != null && (
                <b
                  className="mono"
                  style={{ color: pbMs <= ms ? 'var(--good)' : 'var(--tx-1)' }}
                >
                  {pbMs > ms ? '+' : ''}
                  {((pbMs - ms) / 1000).toFixed(2)} s
                </b>
              )}
            </div>
          ))}
          <p>
            Gaps compare your personal best with rounded community times.
            Negative means faster.
          </p>
        </>
      )}
    </section>
  );
}
