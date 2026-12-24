import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Icon, WIDGET_CATALOG } from '@pitwall/ui';
import { DIRECT_DOWNLOAD_URL, RELEASES_URL, REPO_URL, type BreadcrumbItem, type FaqEntry } from './seo';

export { DIRECT_DOWNLOAD_URL, RELEASES_URL, REPO_URL };

/* Icons the shared set doesn't have (it's a cockpit set, not a marketing set). */
const EXTRA_ICONS: Record<string, { d: string; fill?: boolean }> = {
  download: { d: 'M12 3v12m0 0l-5-5m5 5l5-5M4 21h16' },
  expand: { d: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7' },
  shield: { d: 'M12 2l7 3v6c0 5-3.4 9.4-7 11-3.6-1.6-7-6-7-11V5l7-3zm-2.5 10.5l2 2 4-4.5' },
  arrowRight: { d: 'M5 12h14m-6-6l6 6-6 6' },
  github: {
    fill: true,
    d: 'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12',
  },
};

export function LIcon({ name, size = 16 }: { name: string; size?: number }) {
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
      aria-hidden="true"
    >
      <path d={extra.d} />
    </svg>
  );
}

const NAV_ITEMS = [
  { to: '/lmu-overlay', label: 'LMU Overlay' },
  { to: '/iracing-overlay', label: 'iRacing' },
  { to: '/acc-overlay', label: 'ACC' },
  { to: '/lap-analysis', label: 'Lap Analysis' },
  { to: '/guides/lmu-overlay-setup', label: 'LMU Setup' },
];

export function SiteLayout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : '/';

  return (
    <div className="lp density-regular">
      <div className="lp-bg" />

      <nav className="lp-nav" aria-label="Primary navigation">
        <Link className="lp-logo" to="/">
          PIT<b>WALL</b>
        </Link>
        <div className="lp-nav-links">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={normalized === item.to ? 'active' : undefined}
              aria-current={normalized === item.to ? 'page' : undefined}
            >
              {item.label}
            </Link>
          ))}
        </div>
        <div className="lp-nav-cta">
          <a className="btn ghost" href={REPO_URL} target="_blank" rel="noreferrer">
            <LIcon name="github" />
            GitHub
          </a>
          <a className="btn primary" href={DIRECT_DOWNLOAD_URL} aria-label="Download PITWALL for Windows for free">
            <LIcon name="download" />
            Download Free
          </a>
        </div>
      </nav>

      <main>{children}</main>

      <footer className="lp-footer">
        <div className="lp-footer-grid">
          <div>
            <Link className="lp-logo" to="/" style={{ fontSize: 15 }}>
              PIT<b>WALL</b>
            </Link>
            <p className="lp-footer-tagline">
              Free, open-source telemetry overlays &amp; local 2D Ghost Replay lap analysis for
              Le Mans Ultimate (LMU), iRacing, and Assetto Corsa Competizione.
            </p>
          </div>
          <div className="lp-footer-col">
            <div className="lp-footer-heading">Sim Overlays</div>
            <Link to="/lmu-overlay">Le Mans Ultimate (LMU) Overlay</Link>
            <Link to="/iracing-overlay">iRacing Overlay</Link>
            <Link to="/acc-overlay">ACC Overlay</Link>
            <Link to="/lap-analysis">Lap Analysis &amp; 2D Ghost Replay</Link>
          </div>
          <div className="lp-footer-col">
            <div className="lp-footer-heading">Guides &amp; Tools</div>
            <Link to="/guides/lmu-overlay-setup">LMU Overlay Setup Guide</Link>
            <a href="https://app.pitwalloverlay.com/analyze" target="_blank" rel="noreferrer">
              Web Telemetry Analyzer
            </a>
            <a href={RELEASES_URL} target="_blank" rel="noreferrer">
              Windows Releases
            </a>
          </div>
          <div className="lp-footer-col">
            <div className="lp-footer-heading">Open Source</div>
            <a href={REPO_URL} target="_blank" rel="noreferrer">
              GitHub Repository
            </a>
            <a href={`${REPO_URL}/issues`} target="_blank" rel="noreferrer">
              Report a Bug
            </a>
            <a href={`${REPO_URL}/blob/main/PRIVACY.md`} target="_blank" rel="noreferrer">
              Privacy Policy
            </a>
            <a href={`${REPO_URL}/blob/main/LICENSE`} target="_blank" rel="noreferrer">
              MIT License
            </a>
          </div>
        </div>
        <div className="lp-footer-bottom">
          <span className="mono">PITWALL — MIT Open Source · Windows 10/11</span>
          <span className="mono">not affiliated with iRacing.com, Kunos Simulazioni or Studio 397</span>
        </div>
      </footer>
    </div>
  );
}

export function Breadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav className="lp-breadcrumbs" aria-label="Breadcrumb">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <span key={item.path} className="lp-breadcrumb-item">
            {idx > 0 && <span className="lp-breadcrumb-sep" aria-hidden="true">/</span>}
            {isLast ? (
              <span aria-current="page">{item.name}</span>
            ) : (
              <Link to={item.path}>{item.name}</Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}

export function FaqSection({
  id = 'faq',
  kicker = 'FREQUENTLY ASKED QUESTIONS',
  title = (
    <>
      Common <b>questions.</b>
    </>
  ),
  faqs,
}: {
  id?: string;
  kicker?: string;
  title?: ReactNode;
  faqs: FaqEntry[];
}) {
  return (
    <section id={id} className="lp-section">
      <div className="lp-kicker">{kicker}</div>
      <h2 className="lp-h2">{title}</h2>
      <div className="lp-faq-list">
        {faqs.map((item, idx) => (
          <details key={item.question} className="card lp-faq-item" open={idx === 0}>
            <summary className="lp-faq-q">
              <span>{item.question}</span>
              <span className="lp-faq-plus" aria-hidden="true">+</span>
            </summary>
            <div className="lp-faq-a">{item.answer}</div>
          </details>
        ))}
      </div>
    </section>
  );
}

export function TrustBar() {
  return (
    <>
      <div
        className="card"
        style={{
          marginTop: 28,
          padding: '20px 24px',
          display: 'flex',
          alignItems: 'center',
          gap: 18,
          flexWrap: 'wrap',
          borderColor: 'rgba(46,230,160,0.32)',
          background: 'linear-gradient(135deg, rgba(46,230,160,0.06), rgba(0,229,255,0.04))',
        }}
      >
        <div
          style={{
            width: 42,
            height: 42,
            borderRadius: 10,
            background: 'rgba(46,230,160,0.14)',
            color: 'var(--good)',
            display: 'grid',
            placeItems: 'center',
            flex: '0 0 42px',
          }}
        >
          <LIcon name="shield" size={22} />
        </div>
        <div style={{ flex: 1, minWidth: 260 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--tx-0)' }}>
            You decide what leaves your PC.
          </div>
          <div style={{ fontSize: 13.5, color: 'var(--tx-1)', marginTop: 4, lineHeight: 1.55 }}>
            Recording and analysis work offline. Exporting a file saves it locally. If you share a link, anyone with the link can view that session. Optional data contributions are off by default.
          </div>
        </div>
        <a
          className="btn ghost"
          href={`${REPO_URL}/blob/main/PRIVACY.md`}
          target="_blank"
          rel="noreferrer"
          style={{ fontSize: 12.5 }}
        >
          Privacy policy →
        </a>
      </div>

      <div className="lp-trust">
        <div className="lp-trust-item">
          <LIcon name="shield" size={18} />
          <div>
            <b>No account needed</b>
            <span>Start driving without signing up.</span>
          </div>
        </div>
        <div className="lp-trust-item">
          <LIcon name="github" size={18} />
          <div>
            <b>MIT Open Source</b>
            <span>Inspect the desktop app on GitHub.</span>
          </div>
        </div>
        <div className="lp-trust-item">
          <LIcon name="check" size={18} />
          <div>
            <b>Verifiable CI builds</b>
            <span>Compiled on GitHub Actions with SHA-256 &amp; SLSA provenance.</span>
          </div>
        </div>
        <div className="lp-trust-item">
          <LIcon name="bolt" size={18} />
          <div>
            <b>No admin &amp; signed updates</b>
            <span>Per-user installer + Ed25519-verified 1-click updates.</span>
          </div>
        </div>
      </div>
    </>
  );
}

export function DownloadCta({
  kicker = 'READY WHEN YOU ARE',
  heading = (
    <>
      Lights out in <b>one download.</b>
    </>
  ),
  sub,
}: {
  kicker?: string;
  heading?: ReactNode;
  sub?: string;
}) {
  return (
    <section className="lp-section" style={{ paddingTop: 0 }}>
      <div className="lp-cta">
        <div className="lp-kicker">{kicker}</div>
        <h2 className="lp-h2">{heading}</h2>
        {sub && <p className="lp-cta-sub">{sub}</p>}
        <div className="lp-hero-cta">
          <a className="btn primary lg" href={DIRECT_DOWNLOAD_URL}>
            <LIcon name="download" />
            Download PITWALL for Windows
          </a>
          <a className="btn lg" href={REPO_URL} target="_blank" rel="noreferrer">
            <LIcon name="github" />
            Browse source code
          </a>
        </div>
        <div className="lp-meta">
          Windows 10/11 · Free · MIT Open Source ·{' '}
          <a href={RELEASES_URL} className="lp-inline-link" target="_blank" rel="noreferrer">
            Release notes &amp; checksums
          </a>
        </div>
      </div>
    </section>
  );
}

export interface AppScreenItem {
  id: string;
  tag: string;
  label: string;
  title: string;
  caption: string;
  src: string;
  width: number;
  height: number;
  highlights: string[];
}

export const APP_SCREENS: AppScreenItem[] = [
  {
    id: 'replay',
    tag: '2D GHOST REPLAY',
    label: '2D Ghost Replay',
    title: 'Top-Down 2D Ghost Replay & Corner Breakdown',
    caption:
      'Porsche 911 RSR-19 at Autódromo José Carlos Pace (LMU) — compare Reference (A) vs Compare (B) cars side by side with Heading-Up camera, live throttle/brake/RPM pills, and automatic corner-by-corner deltas.',
    src: '/screens/ghost-replay-2d.png',
    width: 1911,
    height: 1099,
    highlights: ['Time & Distance sync', 'Auto corner zones (T1–T6)', '0.25× – 2× scrubbable timeline'],
  },
  {
    id: 'analysis',
    tag: 'LAP TELEMETRY',
    label: 'Session Analysis',
    title: 'Track Delta Heatmap & Synchronized Traces',
    caption:
      'Completed laps are saved locally in the background. Inspect the green/red circuit delta heatmap alongside synchronized cumulative time delta, speed, pedal traces, steering angle and Virtual Energy.',
    src: '/screens/session-analysis.png',
    width: 2176,
    height: 1108,
    highlights: ['Circuit delta heatmap', 'Synced multi-channel hover', '1-click local JSON export'],
  },
  {
    id: 'dashboard',
    tag: 'STINT OVERVIEW',
    label: 'Dashboard',
    title: 'Pick up where you left off',
    caption:
      'See your latest car and circuit, compare your stint best with your personal best and check how your pace has changed across sessions.',
    src: '/screens/dashboard.webp',
    width: 1480,
    height: 940,
    highlights: ['Latest stint', 'Pace trend', 'Personal best'],
  },
  {
    id: 'race',
    tag: 'LMU PLANNING',
    label: 'Race Center',
    title: 'Plan your next LMU race',
    caption:
      'Browse daily races, select a car and track, then use your recorded pace to estimate race distance and fuel. Confirm the start time in RaceControl.',
    src: '/screens/race.webp',
    width: 1480,
    height: 940,
    highlights: ['Daily schedule', 'Pace target', 'Fuel estimate'],
  },
  {
    id: 'setups',
    tag: 'LMU GARAGE',
    label: 'Car Setups',
    title: 'Inspect your setup before you drive',
    caption:
      'Open a local LMU setup, review its settings and preview changes before saving a separate copy. Here the Mercedes-AMG GT3 is set up for Interlagos.',
    src: '/screens/setups.webp',
    width: 1480,
    height: 940,
    highlights: ['Local .svm files', 'Change preview', 'Save a copy'],
  },
  {
    id: 'coach',
    tag: 'DEBRIEF',
    label: 'Stint Coach',
    title: 'Turn a lost tenth into a practice target',
    caption:
      'Review your stint score and corner breakdown. The coach picks a corner and gives you a target time to aim for on the next run.',
    src: '/screens/coach.webp',
    width: 1480,
    height: 940,
    highlights: ['Corner targets', 'Consistency', 'Stint score'],
  },
  {
    id: 'profile',
    tag: 'PROGRESS',
    label: 'Driver Profile',
    title: 'See how your driving changes',
    caption:
      'Follow braking, cornering and throttle control across your local recordings. Use the lap history and personal bests to choose your next practice goal.',
    src: '/screens/profile.webp',
    width: 1480,
    height: 940,
    highlights: ['Driving skills', 'Lap history', 'Practice goals'],
  },
  {
    id: 'sprint',
    tag: 'HUD LAYOUT',
    label: 'Layout Editor',
    title: 'Build your race HUD',
    caption:
      'Start with an LMU preset, position the widgets on your display and switch the overlay on when you are ready to drive.',
    src: '/screens/sprint.webp',
    width: 1480,
    height: 940,
    highlights: ['Sprint', 'Endurance', 'Hotlap'],
  },
  {
    id: 'library',
    tag: 'DESKTOP CONTROL',
    label: 'Widget Library',
    title: `${WIDGET_CATALOG.length} customizable HUD widgets`,
    caption:
      'Pick only the overlays you want on track: Inputs & Ghost look-ahead, Brake Coach, 360° Proximity Radar, Multiclass Relative & Standings, Live Track Map, Weather & Flags, LMU Track Limits & LiCo, Hybrid Energy and Electronics.',
    src: '/screens/library.webp',
    width: 1480,
    height: 940,
    highlights: ['Frameless HUD mode', 'Global F8 toggle in-sim', 'Per-discipline saved profiles'],
  },
];

export function AppScreenshotsShowcase({ initialIndex = 0 }: { initialIndex?: number }) {
  const [activeIdx, setActiveIdx] = useState(initialIndex);
  const [zoomOpen, setZoomOpen] = useState(false);
  const current = APP_SCREENS[activeIdx] ?? APP_SCREENS[0];

  useEffect(() => {
    if (!zoomOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomOpen(false);
      else if (e.key === 'ArrowRight') setActiveIdx((i) => (i + 1) % APP_SCREENS.length);
      else if (e.key === 'ArrowLeft') setActiveIdx((i) => (i - 1 + APP_SCREENS.length) % APP_SCREENS.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomOpen]);

  return (
    <div className="lp-showcase">
      <div className="lp-showcase-tabs" role="tablist" aria-label="PITWALL desktop screenshots">
        {APP_SCREENS.map((item, idx) => {
          const active = idx === activeIdx;
          return (
            <button
              key={item.id}
              id={`tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              onKeyDown={(event) => {
                const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
                if (!step) return;
                event.preventDefault();
                const next = (idx + step + APP_SCREENS.length) % APP_SCREENS.length;
                setActiveIdx(next);
                document.getElementById('tab-' + APP_SCREENS[next].id)?.focus();
              }}
              aria-controls={`panel-${item.id}`}
              className={`lp-showcase-tab${active ? ' active' : ''}`}
              onClick={() => setActiveIdx(idx)}
            >
              <span className="lp-showcase-tab-tag" aria-hidden="true">0{idx + 1}</span>
              <b>{item.label}</b>
            </button>
          );
        })}
      </div>

      <div className="lp-showcase-stage">
        <div
          className="lp-showcase-frame"
          onClick={() => setZoomOpen(true)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setZoomOpen(true);
            }
          }}
          aria-label={`Zoom screenshot: ${current.title}`}
        >
          <div className="lp-showcase-bar">
            <span className="lp-win-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="mono lp-showcase-win-title">PITWALL DESKTOP — {current.tag}</span>
            <span className="lp-showcase-zoom-hint">
              <LIcon name="expand" size={13} />
              Click to zoom
            </span>
          </div>
          <img
            key={current.id}
            src={current.src}
            alt={current.title}
            width={current.width}
            height={current.height}
            loading="lazy"
            className="lp-showcase-img"
          />
        </div>

        {/* Render all tabpanel captions in the DOM so search crawlers index every feature description. */}
        {APP_SCREENS.map((item, idx) => {
          const active = idx === activeIdx;
          return (
            <div
              key={item.id}
              id={`panel-${item.id}`}
              role="tabpanel"
              aria-labelledby={`tab-${item.id}`}
              hidden={!active}
              className="lp-showcase-caption"
            >
              <div>
                <h3>{item.title}</h3>
                <p>{item.caption}</p>
              </div>
              <div className="lp-showcase-chips">
                {item.highlights.map((h) => (
                  <span key={h} className="chip">
                    {h}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {zoomOpen && (
        <div
          className="lp-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={current.title}
          onClick={() => setZoomOpen(false)}
        >
          <div className="lp-lightbox-inner" onClick={(e) => e.stopPropagation()}>
            <div className="lp-lightbox-head">
              <div>
                <span className="chip" style={{ color: 'var(--accent)', marginRight: 10 }}>
                  {current.tag}
                </span>
                <b>{current.title}</b>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setActiveIdx((i) => (i - 1 + APP_SCREENS.length) % APP_SCREENS.length)}
                >
                  ← Prev
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setActiveIdx((i) => (i + 1) % APP_SCREENS.length)}
                >
                  Next →
                </button>
                <button type="button" className="btn primary" onClick={() => setZoomOpen(false)}>
                  Close (Esc)
                </button>
              </div>
            </div>
            <img
              src={current.src}
              alt={current.title}
              width={current.width}
              height={current.height}
              className="lp-lightbox-img"
            />
          </div>
        </div>
      )}
    </div>
  );
}

/* Synthetic Le Mans telemetry pair for the interactive landing analysis preview. */
interface PreviewPoint {
  d: number;
  spdA: number;
  spdB: number;
  thrA: number;
  brkA: number;
  brkB: number;
  deltaS: number;
}

function buildAnalysisPreview(): PreviewPoint[] {
  const corners: [number, number, number][] = [
    [0.09, 0.032, 126],
    [0.24, 0.028, 108],
    [0.44, 0.025, 86],
    [0.64, 0.027, 74],
    [0.82, 0.036, 168],
    [0.94, 0.022, 78],
  ];
  const N = 140;
  const pts: PreviewPoint[] = [];
  let tA = 0;
  let tB = 0;
  const segLenM = 13_626 / N;

  const evalSpd = (d: number, shift: number, pace: number) => {
    let s = 326 / pace;
    for (const [c, w, apex] of corners) {
      const dist = d - (c + shift);
      const g = Math.exp(-(dist * dist) / (2 * w * w));
      s = Math.min(s, 326 / pace - (326 - apex) * g);
    }
    return s;
  };

  for (let i = 0; i <= N; i++) {
    const d = i / N;
    const spdA = evalSpd(d, 0.002, 0.996);
    const spdB = evalSpd(d, -0.004, 1.008);
    const dvA = evalSpd(Math.min(1, d + 0.014), 0.002, 0.996) - spdA;
    const dvB = evalSpd(Math.min(1, d + 0.014), -0.004, 1.008) - spdB;
    const brkA = dvA < -7 ? Math.min(1, (-dvA - 7) / 62) : 0;
    const brkB = dvB < -7 ? Math.min(1, (-dvB - 7) / 62) : 0;
    const thrA = brkA > 0.05 ? 0 : Math.min(1, Math.max(0.3, 0.78 + dvA / 55));

    if (i > 0) {
      tA += segLenM / Math.max(18, spdA / 3.6);
      tB += segLenM / Math.max(18, spdB / 3.6);
    }
    pts.push({ d, spdA, spdB, thrA, brkA, brkB, deltaS: tB - tA });
  }
  return pts;
}

export function AnalysisPreview() {
  const pts = useMemo(() => buildAnalysisPreview(), []);
  const [hoverIdx, setHoverIdx] = useState<number | null>(58);

  const W = 900;
  const xOf = (d: number) => d * W;
  const pathOf = (fn: (p: PreviewPoint) => number) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.d).toFixed(1)},${fn(p).toFixed(1)}`).join(' ');

  const maxDelta = Math.max(0.5, ...pts.map((p) => Math.abs(p.deltaS)));
  const cur = hoverIdx !== null ? pts[hoverIdx] : null;

  const onMove = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverIdx(Math.round(ratio * (pts.length - 1)));
  };

  return (
    <div className="lp-analysis">
      <div className="lp-analysis-head">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 17, fontWeight: 700 }}>Ferrari 499P · Circuit de la Sarthe</span>
            <span
              className="chip"
              style={{ color: '#f5b700', borderColor: 'rgba(245,183,0,0.3)', background: 'rgba(245,183,0,0.12)' }}
            >
              LMU
            </span>
            <span className="chip">INTERACTIVE PREVIEW</span>
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--tx-2)', marginTop: 3 }}>
            Move your cursor across any trace to inspect synchronized corner-by-corner data.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 18 }} className="mono">
          <div>
            <div style={{ fontSize: 10, color: 'var(--accent)', fontWeight: 700, letterSpacing: '0.12em' }}>REF · LAP 3</div>
            <div style={{ fontSize: 16, fontWeight: 800 }}>3:25.104</div>
          </div>
          <div>
            <div style={{ fontSize: 10, color: '#f5b700', fontWeight: 700, letterSpacing: '0.12em' }}>CMP · LAP 1</div>
            <div style={{ fontSize: 16, fontWeight: 800 }}>
              3:26.821 <span style={{ fontSize: 12, color: 'var(--bad)' }}>+1.717s</span>
            </div>
          </div>
        </div>
      </div>

      <div className="lp-analysis-readout">
        {cur ? (
          <>
            <span>
              DIST <b style={{ color: 'var(--tx-0)' }}>{(cur.d * 100).toFixed(1)}%</b>
            </span>
            <span>
              DELTA{' '}
              <b style={{ color: cur.deltaS < 0 ? 'var(--good)' : 'var(--bad)' }}>
                {cur.deltaS < 0 ? '−' : '+'}
                {Math.abs(cur.deltaS).toFixed(3)}s
              </b>
            </span>
            <span>
              SPEED <b style={{ color: 'var(--accent)' }}>{Math.round(cur.spdA)}</b> /{' '}
              <b style={{ color: '#f5b700' }}>{Math.round(cur.spdB)}</b> km/h
            </span>
            <span>
              THR <b style={{ color: 'var(--good)' }}>{Math.round(cur.thrA * 100)}%</b>
            </span>
            <span>
              BRK <b style={{ color: 'var(--bad)' }}>{Math.round(cur.brkA * 100)}%</b> / {Math.round(cur.brkB * 100)}%
            </span>
          </>
        ) : (
          <span>Hover charts below to inspect Lap 3 vs Lap 1.</span>
        )}
      </div>

      <div className="lp-analysis-charts">
        <div className="lp-chart-box">
          <div className="lp-chart-label">
            <span>Speed (km/h)</span>
            <span>Cyan = Lap 3 · Gold dashed = Lap 1</span>
          </div>
          <svg
            viewBox={`0 0 ${W} 96`}
            width="100%"
            height={96}
            preserveAspectRatio="none"
            onMouseMove={onMove}
            style={{ display: 'block', cursor: 'crosshair' }}
          >
            {[24, 48, 72].map((y) => (
              <line key={y} x1={0} x2={W} y1={y} y2={y} stroke="rgba(255,255,255,0.05)" strokeWidth={1} />
            ))}
            <path d={pathOf((p) => 92 - (p.spdA / 340) * 86)} fill="none" stroke="#00e5ff" strokeWidth={2} />
            <path d={pathOf((p) => 92 - (p.spdB / 340) * 86)} fill="none" stroke="#f5b700" strokeWidth={1.7} strokeDasharray="5 3" />
            {cur && <line x1={xOf(cur.d)} x2={xOf(cur.d)} y1={0} y2={96} stroke="rgba(255,255,255,0.55)" strokeDasharray="3 3" />}
          </svg>
        </div>

        <div className="lp-chart-box">
          <div className="lp-chart-label">
            <span>Cumulative Time Delta (Lap 1 vs Lap 3)</span>
            <span>±{maxDelta.toFixed(2)}s</span>
          </div>
          <svg
            viewBox={`0 0 ${W} 66`}
            width="100%"
            height={66}
            preserveAspectRatio="none"
            onMouseMove={onMove}
            style={{ display: 'block', cursor: 'crosshair' }}
          >
            <line x1={0} x2={W} y1={33} y2={33} stroke="rgba(255,255,255,0.22)" strokeWidth={1} />
            <path d={pathOf((p) => 33 + (p.deltaS / maxDelta) * 28)} fill="none" stroke="#f5b700" strokeWidth={2} />
            {cur && <line x1={xOf(cur.d)} x2={xOf(cur.d)} y1={0} y2={66} stroke="rgba(255,255,255,0.55)" strokeDasharray="3 3" />}
          </svg>
        </div>

        <div className="lp-chart-box">
          <div className="lp-chart-label">
            <span>Pedal Inputs — Throttle &amp; Brake (%)</span>
            <span>Green = THR · Red = BRK</span>
          </div>
          <svg
            viewBox={`0 0 ${W} 68`}
            width="100%"
            height={68}
            preserveAspectRatio="none"
            onMouseMove={onMove}
            style={{ display: 'block', cursor: 'crosshair' }}
          >
            <path d={pathOf((p) => 64 - p.thrA * 58)} fill="none" stroke="#2ee6a0" strokeWidth={1.8} />
            <path d={pathOf((p) => 64 - p.brkA * 58)} fill="none" stroke="#ff3b46" strokeWidth={1.8} />
            <path d={pathOf((p) => 64 - p.brkB * 58)} fill="none" stroke="#ff3b46" strokeOpacity={0.55} strokeWidth={1.4} strokeDasharray="4 3" />
            {cur && <line x1={xOf(cur.d)} x2={xOf(cur.d)} y1={0} y2={68} stroke="rgba(255,255,255,0.55)" strokeDasharray="3 3" />}
          </svg>
        </div>
      </div>
    </div>
  );
}
