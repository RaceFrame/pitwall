import { Link, useLocation } from 'react-router-dom';
import { LanguageSwitcher, useT } from '@pitwall/ui';

export function WebNav() {
  const { t } = useT();
  const { pathname } = useLocation();
  const isAnalyze = pathname.startsWith('/analyze') || pathname.startsWith('/s/');
  const isDashboard = pathname.startsWith('/dashboard');

  return (
    <header
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 30,
        borderBottom: '1px solid var(--line)',
        background: 'rgba(7, 8, 11, 0.86)',
        backdropFilter: 'blur(10px)',
      }}
    >
      <div
        style={{
          maxWidth: 1400,
          margin: '0 auto',
          padding: '12px 24px',
          display: 'flex',
          alignItems: 'center',
          gap: 18,
          flexWrap: 'wrap',
        }}
      >
        <Link
          to="/analyze"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            textDecoration: 'none',
            color: 'var(--tx-0)',
          }}
        >
          <span
            style={{
              width: 24,
              height: 24,
              borderRadius: 6,
              background: 'linear-gradient(135deg, var(--accent), var(--accent-dim))',
              boxShadow: '0 0 14px var(--accent-glow)',
              display: 'inline-block',
            }}
          />
          <span style={{ fontWeight: 800, letterSpacing: '0.2em', fontSize: 13.5 }}>
            PIT<b style={{ color: 'var(--accent)' }}>WALL</b>
          </span>
          <span className="chip" style={{ fontSize: 10.5, padding: '2px 8px' }}>
            WEB
          </span>
        </Link>

        <nav style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Link
            to="/analyze"
            className="btn ghost"
            style={{
              padding: '6px 12px',
              fontSize: 13,
              textDecoration: 'none',
              background: isAnalyze ? 'var(--bg-3)' : 'transparent',
              color: isAnalyze ? 'var(--tx-0)' : 'var(--tx-1)',
              borderColor: isAnalyze ? 'var(--line-2)' : 'transparent',
            }}
          >
            {t('web.nav.lapAnalysis')}
          </Link>
          <Link
            to="/dashboard"
            className="btn ghost"
            style={{
              padding: '6px 12px',
              fontSize: 13,
              textDecoration: 'none',
              background: isDashboard ? 'var(--bg-3)' : 'transparent',
              color: isDashboard ? 'var(--tx-0)' : 'var(--tx-1)',
              borderColor: isDashboard ? 'var(--line-2)' : 'transparent',
            }}
          >
            {t('web.nav.liveHudDemo')}
          </Link>
        </nav>

        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}>
          <LanguageSwitcher variant="compact" />
          <a
            href="https://pitwalloverlay.com"
            target="_blank"
            rel="noreferrer"
            className="btn"
            style={{ padding: '6px 12px', fontSize: 12.5, textDecoration: 'none' }}
          >
            {t('web.nav.downloadDesktop')}
          </a>
        </div>
      </div>
    </header>
  );
}
