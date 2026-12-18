/* ============================================================
   PITWALL landing page. The widgets shown here are the real
   library components from @pitwall/ui — with no
   <TelemetryProvider> mounted they run on the built-in
   simulator, so the page doubles as a live demo.
   ============================================================ */
import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { DeltaWidget, EnergyWidget, Icon, InputsWidget, WIDGET_CATALOG } from '@pitwall/ui';

/* Icons the shared set doesn't have (it's a cockpit set, not a marketing set). */
const EXTRA_ICONS: Record<string, { d: string; fill?: boolean }> = {
  download: { d: 'M12 3v12m0 0l-5-5m5 5l5-5M4 21h16' },
  expand: { d: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7' },
  shield: { d: 'M12 2l7 3v6c0 5-3.4 9.4-7 11-3.6-1.6-7-6-7-11V5l7-3zm-2.5 10.5l2 2 4-4.5' },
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

/* Link visitors to GitHub Releases while Windows code signing (SignPath
   Foundation) is pending, so nobody hits an unexpected SmartScreen prompt
   without seeing the open-source context & SHA-256 checksums first. */
const REPO_URL = 'https://github.com/RaceFrame/pitwall';
const RELEASES_URL = `${REPO_URL}/releases/latest`;

const TICKER = [
  'VE 78.4%', 'SOC 64% · REGEN 145 KW', 'THR 087%', 'BRK 000%', 'GEAR 5',
  'SPD 312 KPH', 'DELTA -0.214', 'FUEL 42.7 L', 'TYRE FL 88°C · 94%',
  'TC 4 · ABS 5 · BB 56.0%', 'F8 OVERLAY ON', 'LMU NATIVE SHM', 'IRACING SDK', 'ACC SHM',
];

const SUPPORTED_SIMS = [
  {
    short: 'LMU',
    name: 'Le Mans Ultimate',
    tag: 'PRIMARY',
    color: '#f5b700',
    bg: 'rgba(245,183,0,0.16)',
    note: (
      <>
        Reads native <code>LMU_Data</code> shared memory — Virtual Energy, Hybrid SoC/Regen,
        TC/ABS &amp; tyre wear. Zero third-party DLL plugins required.
      </>
    ),
  },
  {
    short: 'iR',
    name: 'iRacing',
    color: '#1f74d6',
    bg: 'rgba(31,116,214,0.16)',
    note: (
      <>
        Native iRacing SDK reader with automatic reconnection — launch PITWALL before or after
        the sim and widgets link as soon as you enter the car.
      </>
    ),
  },
  {
    short: 'ACC',
    name: 'Assetto Corsa Competizione',
    color: '#d8323d',
    bg: 'rgba(216,50,61,0.16)',
    note: (
      <>
        Direct shared-memory pages (Physics, Graphics, Static) for pedals, tyre core temps,
        pressures, fuel strategy and lap delta.
      </>
    ),
  },
];

const FEATURES: { icon: string; title: string; body: ReactNode }[] = [
  {
    icon: 'live',
    title: 'True click-through overlay',
    body: (
      <>
        Go Live opens a transparent, borderless, always-on-top window that floats over your
        sim — fully <b>click-through</b>, so it never steals your mouse mid-corner.
      </>
    ),
  },
  {
    icon: 'inputs',
    title: '2D Ghost Replay & lap analysis',
    body: (
      <>
        Every completed lap is recorded locally in the background. Compare any two laps with
        synchronized traces, a circuit delta heatmap, and a top-down <b>2D Ghost Replay</b>.
      </>
    ),
  },
  {
    icon: 'bolt',
    title: 'Built for endurance & LMU',
    body: (
      <>
        Dedicated <b>Energy &amp; Hybrid</b>, <b>Track Limits &amp; LiCo</b>, and{' '}
        <b>Pre-Race Fuel</b> widgets read LMU Virtual Energy, battery SoC/regen kW, TC/ABS
        maps, and tyre wear natively.
      </>
    ),
  },
  {
    icon: 'layout',
    title: '1-click presets & multi-monitor',
    body: (
      <>
        Start instantly with <b>LMU Sprint</b>, <b>Endurance</b>, or <b>Hotlap</b> presets,
        pick your target display on multi-monitor rigs, and toggle anytime with{' '}
        <code>F8</code>.
      </>
    ),
  },
  {
    icon: 'speed',
    title: 'Native Rust performance',
    body: (
      <>
        Rust backend + Tauri 2 shell. Telemetry streams over a dedicated 60 Hz IPC channel
        with automatic reconnection when your sim restarts.
      </>
    ),
  },
  {
    icon: 'shield',
    title: 'Local recording by default',
    body: (
      <>
        <b>Compare laps offline.</b> Keep your recordings on your PC, export a JSON file or choose a session to share.
      </>
    ),
  },
];

interface AppScreenItem {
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

const APP_SCREENS: AppScreenItem[] = [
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
    id: 'library',
    tag: 'DESKTOP CONTROL',
    label: 'Widget Library',
    title: `${WIDGET_CATALOG.length} customizable HUD widgets`,
    caption:
      'Pick only the overlays you want on track: Inputs & Ghost look-ahead, Brake Coach, 360° Proximity Radar, Multiclass Relative & Standings, Live Track Map, Weather & Flags, LMU Track Limits & LiCo, Hybrid Energy and Electronics.',
    src: '/screens/widget-library.png',
    width: 2174,
    height: 1381,
    highlights: ['Frameless HUD mode', 'Global F8 toggle in-sim', 'Per-discipline saved profiles'],
  },
];

function AppScreenshotsShowcase() {
  const [activeIdx, setActiveIdx] = useState(0);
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
              type="button"
              role="tab"
              aria-selected={active}
              className={`lp-showcase-tab${active ? ' active' : ''}`}
              onClick={() => setActiveIdx(idx)}
            >
              <img
                src={item.src}
                alt={item.title}
                width={item.width}
                height={item.height}
                loading="lazy"
                className="lp-showcase-thumb"
              />
              <div className="lp-showcase-tab-meta">
                <span className="lp-showcase-tab-tag">0{idx + 1} · {item.tag}</span>
                <b>{item.label}</b>
              </div>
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
            className="lp-showcase-img"
          />
        </div>

        <div className="lp-showcase-caption">
          <div>
            <h3>{current.title}</h3>
            <p>{current.caption}</p>
          </div>
          <div className="lp-showcase-chips">
            {current.highlights.map((h) => (
              <span key={h} className="chip">
                {h}
              </span>
            ))}
          </div>
        </div>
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
    const spdA = evalSpd(d, 0.002, 0.996); // faster ref lap
    const spdB = evalSpd(d, -0.004, 1.008); // slightly slower compare lap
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

function AnalysisPreview() {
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <span style={{ fontSize: 17, fontWeight: 700 }}>Ferrari 499P · Circuit de la Sarthe</span>
            <span className="chip" style={{ color: '#f5b700', borderColor: 'rgba(245,183,0,0.3)', background: 'rgba(245,183,0,0.12)' }}>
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
          <a href="#app">Inside the App</a>
          <a href="#widgets">Widgets</a>
          <a href="#analysis">Analysis</a>
          <a href="#features">Features</a>
          <a href="#how">Setup</a>
        </div>
        <div className="lp-nav-cta">
          <a className="btn ghost" href={REPO_URL} target="_blank" rel="noreferrer">
            <LIcon name="github" />
            GitHub
          </a>
          <a className="btn primary" href={RELEASES_URL} target="_blank" rel="noreferrer">
            <LIcon name="download" />
            Early Access
          </a>
        </div>
      </nav>

      {/* ---------------- hero ---------------- */}
      <header className="lp-section lp-hero">
        <div className="page-anim">
          <span className="lp-eyebrow">
            <span className="dot live" />
            FREE · WINDOWS 10/11 · NO ACCOUNT REQUIRED
          </span>
          <h1 className="lp-title">
            Your pit wall.
            <span className="stroke">On your screen.</span>
          </h1>
          <p className="lp-sub">
            Built for <b>Le Mans Ultimate</b> — with native support for iRacing and ACC.
            Track fuel, Virtual Energy, tyres and gaps live on screen, then replay two laps
            side by side in 2D to find your next tenths.
          </p>
          <div className="lp-hero-cta">
            <a className="btn primary lg" href={RELEASES_URL} target="_blank" rel="noreferrer">
              <LIcon name="download" />
              Download for Windows
            </a>
            <a className="btn lg" href={REPO_URL} target="_blank" rel="noreferrer">
              <LIcon name="github" />
              View source on GitHub
            </a>
          </div>
          <div className="lp-meta">
            Opens GitHub Releases · Press <span className="k">F8</span> to toggle your overlay
          </div>
        </div>

        <div className="lp-cluster" aria-hidden="true">
          <span className="lp-demo-tag">
            <span className="dot live" />
            LIVE DEMO — REAL WIDGETS
          </span>
          <div className="lp-float f1" style={{ width: 290 }}>
            <InputsWidget compact />
          </div>
          <div className="lp-float f2" style={{ width: 280 }}>
            <DeltaWidget />
          </div>
          <div className="lp-float f3" style={{ width: 256 }}>
            <EnergyWidget />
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

      {/* ---------------- supported sims ---------------- */}
      <section className="lp-section" style={{ paddingTop: 64 }}>
        <div className="lp-kicker">NATIVE CONNECTORS</div>
        <h2 className="lp-h2">
          Built for LMU. <b>Ready for iRacing &amp; ACC.</b>
        </h2>
        <div className="lp-sims">
          {SUPPORTED_SIMS.map((s) => (
            <div key={s.short} className="card lp-sim-card">
              <div className="lp-sim-pill" style={{ background: s.bg, color: s.color }}>
                {s.short}
              </div>
              <div>
                <div className="lp-sim-name">
                  {s.name}
                  {s.tag && (
                    <span className="chip" style={{ color: s.color, borderColor: s.bg, background: s.bg }}>
                      {s.tag}
                    </span>
                  )}
                </div>
                <div className="lp-sim-note">{s.note}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ---------------- inside the desktop app (real screenshots) ---------------- */}
      <section id="app" className="lp-section">
        <div className="lp-kicker">INSIDE THE DESKTOP APP</div>
        <h2 className="lp-h2">
          Real stints. <b>Real rig captures.</b>
        </h2>
        <p className="lp-lead">
          From the HUD editor to automatic local lap recording, Track Delta
          Heatmaps, and top-down <b>2D Ghost Replay</b> — captured straight from PITWALL on Windows.
        </p>
        <AppScreenshotsShowcase />
      </section>

      {/* ---------------- widgets ---------------- */}
      <section id="widgets" className="lp-section">
        <div className="lp-kicker">IN-RACE OVERLAYS</div>
        <h2 className="lp-h2">
          {WIDGET_CATALOG.length} live widgets. <b>Zero clutter.</b>
        </h2>
        <p className="lp-lead">
          These aren&apos;t screenshots — every widget below is the real PITWALL component
          running live on the built-in simulator, exactly as it floats over your game.
        </p>
        <div className="lp-widgets stagger">
          {WIDGET_CATALOG.map(({ id, name, icon, cat, desc, Comp, w }) => (
            <div key={id} className="lp-widget-cell">
              <div className="lp-widget-live" style={{ width: Math.min(w, 340), maxWidth: '100%' }}>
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

      {/* ---------------- post-session analysis ---------------- */}
      <section id="analysis" className="lp-section">
        <div className="lp-kicker">POST-SESSION ANALYSIS</div>
        <h2 className="lp-h2">
          Review every stint. <b>Find the tenths.</b>
        </h2>
        <p className="lp-lead">
          PITWALL automatically saves completed laps locally in the background without touching
          your 60 Hz overlay loop. Open the <b>Analysis</b> tab after your stint to compare
          braking points, apex speeds, cumulative delta and LMU energy usage.
        </p>
        <AnalysisPreview />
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
            <h3>Install &amp; pick your sim</h3>
            <p>
              Run the per-user Windows installer (no admin prompt) and pick LMU, iRacing or
              ACC in the sidebar. For LMU, make sure <b>Settings → Gameplay → Enable Plugins</b>{' '}
              is turned on.
            </p>
          </div>
          <div className="card lp-step">
            <h3>Pick a preset or customize</h3>
            <p>
              Start in one click with <b>LMU Sprint</b>, <b>LMU Endurance</b> or{' '}
              <b>Quali / Hotlap</b> presets, drag and scale widgets in the Layout Editor, and
              choose your target display in Settings.
            </p>
          </div>
          <div className="card lp-step">
            <h3>Go Live &amp; review</h3>
            <p>
              Run your sim in borderless/windowed mode and hit <b>Go Live</b>. Press{' '}
              <span className="mono">F8</span> anytime to show or hide the overlay, then compare
              your laps in <b>Analysis</b>.
            </p>
          </div>
        </div>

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
      </section>

      {/* ---------------- final CTA ---------------- */}
      <section className="lp-section" style={{ paddingTop: 0 }}>
        <div className="lp-cta">
          <div className="lp-kicker">READY WHEN YOU ARE</div>
          <h2 className="lp-h2">
            Lights out in <b>one download.</b>
          </h2>
          <div className="lp-hero-cta">
            <a className="btn primary lg" href={RELEASES_URL} target="_blank" rel="noreferrer">
              <LIcon name="download" />
              Get Early Access on GitHub
            </a>
            <a className="btn lg" href={REPO_URL} target="_blank" rel="noreferrer">
              <LIcon name="github" />
              Browse source code
            </a>
          </div>
          <div className="lp-meta">Windows 10/11 · MIT · GitHub Releases</div>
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
        <a href={`${REPO_URL}/releases`} target="_blank" rel="noreferrer">
          Releases
        </a>
        <a href={`${REPO_URL}/issues`} target="_blank" rel="noreferrer">
          Report a bug
        </a>
        <a href={`${REPO_URL}/blob/main/PRIVACY.md`} target="_blank" rel="noreferrer">
          Privacy
        </a>
        <a href={`${REPO_URL}/blob/main/LICENSE`} target="_blank" rel="noreferrer">
          MIT License
        </a>
        <span className="spacer" />
        <span className="mono">not affiliated with iRacing.com, Kunos Simulazioni or Studio 397</span>
      </footer>
    </div>
  );
}
