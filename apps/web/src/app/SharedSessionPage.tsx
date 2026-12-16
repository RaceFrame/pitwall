import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  downloadSessionJson,
  fetchSharedSession,
  getShareConfigFromEnv,
  SessionAnalysisView,
  type RecordedSession,
  type SharedSessionMetadata,
} from '@pitwall/analysis';
import { WebNav } from './WebNav';

type LoadState =
  | { status: 'loading' }
  | { status: 'unconfigured' }
  | { status: 'error'; message: string }
  | { status: 'ready'; session: RecordedSession; metadata: SharedSessionMetadata };

export function SharedSessionPage() {
  const { id = '' } = useParams<{ id: string }>();
  const shareConfig = useMemo(() => getShareConfigFromEnv(), []);
  const [state, setState] = useState<LoadState>(() =>
    shareConfig ? { status: 'loading' } : { status: 'unconfigured' },
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!shareConfig) {
      setState({ status: 'unconfigured' });
      return;
    }

    let cancelled = false;
    setState({ status: 'loading' });

    fetchSharedSession(id, shareConfig)
      .then((res) => {
        if (cancelled) return;
        setState({ status: 'ready', session: res.session, metadata: res.metadata });
        if (typeof document !== 'undefined') {
          document.title = `${res.session.carName} @ ${res.session.trackName} — PITWALL`;
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setState({
          status: 'error',
          message: err instanceof Error ? err.message : 'Unable to load shared session.',
        });
      });

    return () => {
      cancelled = true;
    };
  }, [id, shareConfig]);

  const handleCopyUrl = async () => {
    if (typeof window === 'undefined' || !navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="web-shell">
      <WebNav />

      <main style={{ maxWidth: 1400, margin: '0 auto', padding: '24px 24px 48px' }}>
        {state.status === 'loading' && (
          <div className="card" style={{ padding: 28, textAlign: 'center' }}>
            <div style={{ fontSize: 16, fontWeight: 700 }}>Loading shared stint…</div>
            <div className="mono" style={{ fontSize: 12, color: 'var(--tx-2)', marginTop: 6 }}>
              /s/{id}
            </div>
          </div>
        )}

        {state.status === 'unconfigured' && (
          <div className="card" style={{ padding: 28, maxWidth: 680, margin: '24px auto' }}>
            <div className="chip" style={{ marginBottom: 12 }}>
              CLOUD SHARING NOT CONFIGURED
            </div>
            <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>
              Shared link <span className="mono">/s/{id}</span> requires Supabase env vars
            </h1>
            <p style={{ fontSize: 13.5, color: 'var(--tx-1)', lineHeight: 1.6, marginBottom: 18 }}>
              Set <code className="mono">VITE_SUPABASE_URL</code> and{' '}
              <code className="mono">VITE_SUPABASE_ANON_KEY</code> in your deployment environment
              (and apply <code className="mono">supabase/migrations/0001_shared_sessions.sql</code>)
              to resolve persistent <code className="mono">/s/:id</code> links.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Link to="/analyze" className="btn primary" style={{ textDecoration: 'none' }}>
                Open Local Analyzer &amp; Demo
              </Link>
            </div>
          </div>
        )}

        {state.status === 'error' && (
          <div className="card" style={{ padding: 28, maxWidth: 640, margin: '24px auto' }}>
            <div className="chip" style={{ color: 'var(--bad)', marginBottom: 12 }}>
              SESSION UNAVAILABLE
            </div>
            <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>
              Could not load shared session
            </h1>
            <p style={{ fontSize: 13.5, color: 'var(--tx-1)', lineHeight: 1.6, marginBottom: 18 }}>
              {state.message}
            </p>
            <Link to="/analyze" className="btn primary" style={{ textDecoration: 'none' }}>
              Go to Lap Analysis
            </Link>
          </div>
        )}

        {state.status === 'ready' && (
          <SessionAnalysisView
            session={state.session}
            showSessionList={false}
            headerActions={
              <>
                <button
                  className="btn ghost"
                  style={{ padding: '6px 11px', fontSize: 12 }}
                  onClick={() => downloadSessionJson(state.session)}
                >
                  Download JSON
                </button>
                <button
                  className="btn primary"
                  style={{ padding: '6px 12px', fontSize: 12 }}
                  onClick={() => void handleCopyUrl()}
                >
                  {copied ? 'Link Copied' : 'Copy Link'}
                </button>
              </>
            }
            banner={
              <div
                className="card"
                style={{
                  padding: '10px 16px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  flexWrap: 'wrap',
                  fontSize: 12.5,
                  borderColor: 'rgba(0,229,255,0.28)',
                  background: 'rgba(0,229,255,0.05)',
                }}
              >
                <span className="chip" style={{ color: 'var(--accent)' }}>
                  SHARED STINT
                </span>
                <span style={{ color: 'var(--tx-1)' }}>
                  Inspecting <b style={{ color: 'var(--tx-0)' }}>{state.session.laps.length} laps</b>{' '}
                  recorded with PITWALL. Hover the Track Map or any trace to compare Reference (A) vs Compare (B).
                </span>
                <Link
                  to="/analyze"
                  className="btn ghost"
                  style={{ marginLeft: 'auto', padding: '4px 10px', fontSize: 12, textDecoration: 'none' }}
                >
                  Compare your own JSON →
                </Link>
              </div>
            }
          />
        )}
      </main>
    </div>
  );
}
