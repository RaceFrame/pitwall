/* ============================================================
   PITWALL landing page. The widgets shown here are the real
   library components from @pitwall/ui — with no
   <TelemetryProvider> mounted they run on the built-in
   simulator, so the page doubles as a live demo.
   ============================================================ */
import type { ReactNode } from 'react';
import { DeltaWidget, FuelWidget, Icon, InputsWidget, WIDGET_CATALOG } from '@pitwall/ui';

/* Icons the shared set doesn't have (it's a cockpit set, not a marketing set). */
const EXTRA_ICONS: Record<string, { d: string; fill?: boolean }> = {
  download: { d: 'M12 3v12m0 0l-5-5m5 5l5-5M4 21h16' },
  bolt: { d: 'M13 2L4 14h6l-1 8 9-12h-6l1-8z' },
  github: {
    fill: true,
    d: 'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12',
  },
};

function LIcon({ name, size = 16 }: { name: string; size?: number }) {
  const extra = EXTRA_ICONS[name];
  if (!extra) return <Icon name={name} size={size} />;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={extra.fill ? 'currentColor' : 'none'}
      stroke={extra.fill ? 'none' : 'currentColor'}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={extra.d} />
    </svg>
  );
}

/* Stable alias uploaded by the release workflow — always serves the newest
   published release, so this URL never needs updating. */
const DOWNLOAD_URL = 'https://github.com/RaceFrame/pitwall/releases/latest/download/PITWALL-setup.exe';
const REPO_URL = 'https://github.com/RaceFrame/pitwall';
const RELEASES_URL = `${REPO_URL}/releases/latest`;

const TICKER = [
  'THR 087%', 'BRK 000%', 'GEAR 4', 'SPD 212 KPH', 'DELTA -0.214',
  'FUEL 42.7 L', 'LAP 12/24', 'TYRE FL 84°C', 'S2 +0.06', 'P3 → P2',
  'F8 OVERLAY ON', 'LMU CONNECTED', 'IRACING CONNECTED', '60 FPS', 'ACC CONNECTED',
];

const FEATURES: { icon: string; title: string; body: ReactNode }[] = [
  {
    icon: 'live',
    title: 'True overlay window',
    body: (
      <>
        Go Live opens a transparent, borderless, always-on-top window that floats over your
        game — fully <b>click-through</b>, so it never steals your mouse mid-corner.
      </>
    ),
  },
  {
    icon: 'bolt',
    title: 'F8, anywhere',
    body: (
      <>
        A global <code>F8</code> shortcut toggles the overlay even while the sim has focus.
        Qualifying screen clean, race screen loaded.
      </>
    ),
  },
  {
    icon: 'layout',
    title: 'Layout editor & profiles',
    body: (
      <>
        Drag, scale and arrange widgets on a virtual canvas. Save per-discipline profiles —
        endurance fuel page, sprint delta page — and switch instantly.
      </>
    ),
  },
  {
    icon: 'speed',
    title: 'Native performance',
    body: (
      <>
        Rust core + Tauri shell. Telemetry streams over a dedicated IPC channel at race
        rate without touching your frame times.
      </>
    ),
  },
  {
    icon: 'flag',
    title: 'iRacing, ACC & LMU',
    body: (
      <>
        Native shared-memory connectors for iRacing, Assetto Corsa Competizione and Le Mans
        Ultimate on Windows — no third-party DLL plugins required.
      </>
    ),
  },
  {
    icon: 'github',
    title: 'Open-source & verifiable',
    body: (
      <>
        No subscription, no account, no admin prompt. Every Windows installer is built on
        GitHub Actions with published SHA-256 checksums and build provenance attestations.
      </>
    ),
  },
];

export function Landing() {
  const ticker = [...TICKER, ...TICKER];
  return (
    <div className="lp density-regular">
      <div className="lp-bg" />

      {/* ---------------- nav ---------------- */}
      <nav className="lp-nav">
        <div className="lp-logo">
          PIT<b>WALL</b>
        </div>
        <div className="lp-nav-links">
          <a href="#widgets">Widgets</a>
          <a href="#features">Features</a>
          <a href="#how">How it works</a>
        </div>
        <div className="lp-nav-cta">
          <a className="btn ghost" href={REPO_URL} target="_blank" rel="noreferrer">
            <LIcon name="github" />
            GitHub
          </a>
          <a className="btn primary" href={DOWNLOAD_URL}>
            <LIcon name="download" />
            Download
          </a>
        </div>
      </nav>

      {/* ---------------- hero ---------------- */}
      <header className="lp-section lp-hero">
        <div className="page-anim">
          <span className="lp-eyebrow">
            <span className="dot live" />
            FREE · IRACING · ACC · LMU
          </span>
          <h1 className="lp-title">
            Your pit wall.
            <span className="stroke">On your screen.</span>
          </h1>
          <p className="lp-sub">
            PITWALL floats <b>live telemetry widgets</b> over your sim — pedal traces, tyre
            temps, fuel strategy, lap delta and more. Arrange them once, hit <b>Go Live</b>,
            and race with your engineer's screen in front of you.
          </p>
          <div className="lp-hero-cta">
            <a className="btn primary lg" href={DOWNLOAD_URL}>
              <LIcon name="download" />
              Download for Windows
            </a>
            <a className="btn lg" href={REPO_URL} target="_blank" rel="noreferrer">
              <LIcon name="github" />
              View on GitHub
            </a>
          </div>
          <div className="lp-meta">
            Windows 10/11 · no admin required · built on GitHub Actions ·{' '}
            <span className="k">F8</span> toggles the overlay ·{' '}
            <a
              href={RELEASES_URL}
              target="_blank"
              rel="noreferrer"
              style={{ color: 'var(--accent)', textDecoration: 'none' }}
            >
              releases &amp; SHA-256
            </a>
          </div>
        </div>

        <div className="lp-cluster" aria-hidden="true">
          <span className="lp-demo-tag">
            <span className="dot live" />
            LIVE DEMO — SYNTHETIC FEED
          </span>
          <div className="lp-float f1" style={{ width: 248 }}>
            <InputsWidget />
          </div>
          <div className="lp-float f2" style={{ width: 248 }}>
            <DeltaWidget />
          </div>
          <div className="lp-float f3" style={{ width: 248 }}>
            <FuelWidget />
          </div>
        </div>
      </header>

      {/* ---------------- ticker ---------------- */}
      <div className="lp-ticker" aria-hidden="true">
        <div className="lp-ticker-track">
          {ticker.map((t, i) => (
            <span key={i}>
              {t}
              <span className="sep">//</span>
            </span>
          ))}
        </div>
      </div>

      {/* ---------------- widgets ---------------- */}
      <section id="widgets" className="lp-section">
        <div className="lp-kicker">WIDGET LIBRARY</div>
        <h2 className="lp-h2">
          {WIDGET_CATALOG.length} widgets. <b>All live.</b>
        </h2>
        <p className="lp-lead">
          These aren't screenshots — every widget below is the real component running on the
          built-in simulator, exactly as it renders over your game.
        </p>
        <div className="lp-widgets stagger">
          {WIDGET_CATALOG.map(({ id, name, icon, cat, desc, Comp, w }) => (
            <div key={id} className="lp-widget-cell">
              <div className="lp-widget-live" style={{ width: w }}>
                <Comp />
              </div>
              <div>
                <div className="lp-widget-name">
                  <Icon name={icon} size={15} />
                  {name}
                  <span className="cat">{cat}</span>
                </div>
                <div className="lp-widget-desc">{desc}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ---------------- features ---------------- */}
      <section id="features" className="lp-section">
        <div className="lp-kicker">WHY PITWALL</div>
        <h2 className="lp-h2">
          Built like a <b>race tool</b>, not a web page.
        </h2>
        <div className="lp-features">
          {FEATURES.map((f) => (
            <div key={f.title} className="card lp-feature">
              <div className="ic">
                <LIcon name={f.icon} size={18} />
              </div>
              <h3>{f.title}</h3>
              <p>{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---------------- how it works ---------------- */}
      <section id="how" className="lp-section">
        <div className="lp-kicker">SETUP</div>
        <h2 className="lp-h2">
          On track in <b>three steps.</b>
        </h2>
        <div className="lp-steps">
          <div className="card lp-step">
            <h3>Download & launch</h3>
            <p>
              Run the lightweight per-user installer (no admin prompt) and pick your sim in
              the sidebar. PITWALL connects natively to iRacing, ACC and Le Mans Ultimate.
            </p>
          </div>
          <div className="card lp-step">
            <h3>Arrange your layout</h3>
            <p>
              Open the Layout Editor, drop in widgets from the library and place them where
              your eyes already look. Save it as a profile.
            </p>
          </div>
          <div className="card lp-step">
            <h3>Go Live</h3>
            <p>
              Set your sim to borderless/windowed, hit Go Live, and the overlay floats over
              the game. <span className="mono">F8</span> shows or hides it any time.
            </p>
          </div>
        </div>
      </section>

      {/* ---------------- final CTA ---------------- */}
      <section className="lp-section" style={{ paddingTop: 0 }}>
        <div className="lp-cta">
          <div className="lp-kicker">READY WHEN YOU ARE</div>
          <h2 className="lp-h2">
            Lights out in <b>one download.</b>
          </h2>
          <div className="lp-hero-cta">
            <a className="btn primary lg" href={DOWNLOAD_URL}>
              <LIcon name="download" />
              Download PITWALL for Windows
            </a>
          </div>
          <div className="lp-meta">Windows 10/11 · free · no admin prompt · no account required</div>
        </div>
      </section>

      {/* ---------------- footer ---------------- */}
      <footer className="lp-footer">
        <div className="lp-logo" style={{ fontSize: 14 }}>
          PIT<b>WALL</b>
        </div>
        <a href={REPO_URL} target="_blank" rel="noreferrer">
          GitHub
        </a>
        <a href={`${REPO_URL}/issues`} target="_blank" rel="noreferrer">
          Report a bug
        </a>
        <a href={`${REPO_URL}/blob/main/PRIVACY.md`} target="_blank" rel="noreferrer">
          Privacy
        </a>
        <span className="spacer" />
        <span className="mono">not affiliated with iRacing.com, Kunos Simulazioni or Studio 397</span>
      </footer>
    </div>
  );
}
