import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useT } from '@pitwall/ui';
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
  const { t } = useT();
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
          message: err instanceof Error ? err.message : t('web.shared.errorFallback'),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [id, shareConfig, t]);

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
            <div style={{ fontSize: 16, fontWeight: 700 }}>{t('web.shared.loading')}</div>
            <div className="mono" style={{ fontSize: 12, color: 'var(--tx-2)', marginTop: 6 }}>
              /s/{id}
            </div>
          </div>
        )}

        {state.status === 'unconfigured' && (
          <div className="card" style={{ padding: 28, maxWidth: 680, margin: '24px auto' }}>
            <div className="chip" style={{ marginBottom: 12 }}>
              {t('web.shared.unconfiguredBadge')}
            </div>
            <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>
              {t('web.shared.unconfiguredTitlePrefix')} <span className="mono">/s/{id}</span>{' '}
              {t('web.shared.unconfiguredTitleSuffix')}
            </h1>
            <p style={{ fontSize: 13.5, color: 'var(--tx-1)', lineHeight: 1.6, marginBottom: 18 }}>
              {t('web.shared.unconfiguredDescPrefix')} <code className="mono">.json</code>{' '}
              {t('web.shared.unconfiguredDescMid')} <code className="mono">.json.gz</code>{' '}
              {t('web.shared.unconfiguredDescSuffix')}
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Link to="/analyze" className="btn primary" style={{ textDecoration: 'none' }}>
                {t('web.shared.openAnalyzer')}
              </Link>
            </div>
          </div>
        )}

        {state.status === 'error' && (
          <div className="card" style={{ padding: 28, maxWidth: 640, margin: '24px auto' }}>
            <div className="chip" style={{ color: 'var(--bad)', marginBottom: 12 }}>
              {t('web.shared.errorBadge')}
            </div>
            <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>
              {t('web.shared.errorTitle')}
            </h1>
            <p style={{ fontSize: 13.5, color: 'var(--tx-1)', lineHeight: 1.6, marginBottom: 18 }}>
              {state.message}
            </p>
            <Link to="/analyze" className="btn primary" style={{ textDecoration: 'none' }}>
              {t('web.shared.goToAnalysis')}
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
                  {t('web.shared.downloadJson')}
                </button>
                <button
                  className="btn primary"
                  style={{ padding: '6px 12px', fontSize: 12 }}
                  onClick={() => void handleCopyUrl()}
                >
                  {copied ? t('web.shared.linkCopied') : t('web.shared.copyLink')}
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
                  {t('web.shared.bannerBadge')}
                </span>
                <span style={{ color: 'var(--tx-1)' }}>
                  {t('web.shared.bannerInspecting')}{' '}
                  <b style={{ color: 'var(--tx-0)' }}>
                    {t('web.shared.bannerLaps', { count: state.session.laps.length })}
                  </b>{' '}
                  {t('web.shared.bannerTail')}
                </span>
                <Link
                  to="/analyze"
                  className="btn ghost"
                  style={{ marginLeft: 'auto', padding: '4px 10px', fontSize: 12, textDecoration: 'none' }}
                >
                  {t('web.shared.compareOwn')}
                </Link>
              </div>
            }
          />
        )}
      </main>
    </div>
  );
}
