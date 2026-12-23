/* ============================================================
   PITWALL homepage (`/`). The widgets shown here are the real
   library components from @pitwall/ui — with no
   <TelemetryProvider> mounted they run on the built-in
   simulator, so the page doubles as a live demo.
   ============================================================ */
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { DeltaWidget, EnergyWidget, Icon, InputsWidget, WIDGET_CATALOG } from '@pitwall/ui';
import { HOME_FAQS } from './seo';
import {
  AnalysisPreview,
  AppScreenshotsShowcase,
  DownloadCta,
  FaqSection,
  LIcon,
  RELEASES_URL,
  TrustBar,
} from './shared';

const TICKER = [
  'VE 78.4%',
  'SOC 64% · REGEN 145 KW',
  'THR 087%',
  'BRK 000%',
  'GEAR 5',
  'SPD 312 KPH',
  'DELTA -0.214',
  'FUEL 42.7 L',
  'TYRE FL 88°C · 94%',
  'TC 4 · ABS 5 · BB 56.0%',
  'F8 OVERLAY ON',
  'LMU NATIVE SHM',
  'IRACING SDK',
  'ACC SHM',
];

const SUPPORTED_SIMS = [
  {
    short: 'LMU',
    name: 'Le Mans Ultimate',
    to: '/lmu-overlay',
    cta: 'See the desktop app →',
    tag: 'PRIMARY',
    color: '#f5b700',
    bg: 'rgba(245,183,0,0.16)',
    note: (
      <>
        Reads native <code>LMU_Data</code> shared memory — Virtual Energy, Hybrid SoC/Regen,
        Track Limits &amp; LiCo, TC/ABS &amp; tyre wear. Zero third-party DLL plugins required.
      </>
    ),
  },
  {
    short: 'iR',
    name: 'iRacing',
    to: '/iracing-overlay',
    cta: 'Explore iRacing Overlay →',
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
    to: '/acc-overlay',
    cta: 'Explore ACC Overlay →',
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
        <b>Compare laps offline.</b> Keep your recordings on your PC, export a JSON file or
        choose a session to share.
      </>
    ),
  },
];

const MONZA_CLIP = '/media/monza-t1-en.mp4';

function MonzaDemo() {
  const [player, setPlayer] = useState<'poster' | 'video' | 'error'>('poster');

  return (
    <section id="monza" className="lp-section lp-monza" aria-labelledby="monza-title">
      <div className="lp-monza-player">
        {player === 'video' ? (
          <video
            ref={(video) => video?.focus({ preventScroll: true })}
            src={MONZA_CLIP}
            aria-label="PITWALL lap comparison at Monza Turn 1"
            autoPlay
            playsInline
            controls
            onError={() => setPlayer('error')}
          >
            <track kind="captions" src="/media/monza-t1-en.vtt" srcLang="en" label="English" />
          </video>
        ) : (
          <>
            <img
              src="/media/monza-t1-en.jpg"
              width="648"
              height="1152"
              alt=""
              loading="lazy"
              decoding="async"
            />
            {player === 'error' ? (
              <a className="lp-monza-play" href={MONZA_CLIP} download>
                <span>Download video (MP4)</span>
              </a>
            ) : (
              <button
                type="button"
                className="lp-monza-play"
                aria-label="Play the Monza lap comparison, 18 seconds"
                onClick={() => setPlayer('video')}
              >
                <span>
                  <Icon name="play" fill size={18} />
                  Watch demo · 0:18
                </span>
              </button>
            )}
          </>
        )}
      </div>
      <div>
        <div className="lp-kicker">LE MANS ULTIMATE / MONZA T1</div>
        <h2 className="lp-h2" id="monza-title">
          Where did <b>0.57s</b> go?
        </h2>
        <p className="lp-lead">
          At Monza’s first chicane, PITWALL compares your speed trace with the AI reference.
          Most of the gap opens before you reach the slowest point.
        </p>
        <dl className="lp-monza-split" aria-label="Time lost at Turn 1">
          <div>
            <dt>Before minimum speed</dt>
            <dd>0.52s</dd>
          </div>
          <div>
            <dt>After minimum speed</dt>
            <dd>0.05s</dd>
          </div>
        </dl>
        <p className="lp-lead">
          <b>Next lap</b> · Ease off the brake more gradually.
        </p>
        <div className="lp-hero-cta">
          <a className="btn primary lg" href={RELEASES_URL} target="_blank" rel="noreferrer">
            <LIcon name="download" />
            Download for Windows
          </a>
        </div>
      </div>
    </section>
  );
}

export function Landing() {
  const ticker = [...TICKER, ...TICKER];
  return (
    <>
      {/* ---------------- hero ---------------- */}
      <header className="lp-section lp-hero">
        <div className="page-anim">
          <span className="lp-eyebrow">
            <span className="dot live" />
            FREE · OPEN SOURCE · WINDOWS 10/11 · NO ACCOUNT
          </span>
          <h1 className="lp-title">
            Free LMU Overlay
            <span className="stroke"> &amp; Lap Analysis</span>
          </h1>
          <p className="lp-sub">
            Plan your stint in <b>Le Mans Ultimate</b>, track fuel and Virtual Energy on the
            HUD, then compare two laps in 2D to see where you lost time. Record and
            review your laps locally without an account.
          </p>
          <div className="lp-hero-cta">
            <a className="btn primary lg" href={RELEASES_URL} target="_blank" rel="noreferrer">
              <LIcon name="download" />
              Download for Windows
            </a>
            <a className="btn lg" href="#app">
              Explore LMU Overlay
              <LIcon name="arrowRight" size={15} />
            </a>
          </div>
          <div className="lp-meta">
            Opens GitHub Releases · Zero DLL plugins for LMU · Press <span className="k">F8</span> to toggle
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
            <Link key={s.short} to={s.to} className="card lp-sim-card lp-sim-link">
              <div className="lp-sim-pill" style={{ background: s.bg, color: s.color }}>
                {s.short}
              </div>
              <div className="lp-sim-body">
                <div className="lp-sim-name">
                  {s.name}
                  {s.tag && (
                    <span className="chip" style={{ color: s.color, borderColor: s.bg, background: s.bg }}>
                      {s.tag}
                    </span>
                  )}
                </div>
                <div className="lp-sim-note">{s.note}</div>
                <div className="lp-sim-cta">{s.cta}</div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <MonzaDemo />

      {/* ---------------- inside the desktop app (real screenshots) ---------------- */}
      <section id="app" className="lp-section">
        <div className="lp-kicker">PITWALL 1.5 / DESKTOP PREVIEW</div>
        <h2 className="lp-h2">
          Plan the race. <b>Review the stint.</b>
        </h2>
        <p className="lp-lead">
          Explore the LMU race schedule, inspect a saved setup and follow the coach from a
          stint summary to the corners worth practising. These app captures include demo data.
        </p>
        <AppScreenshotsShowcase initialIndex={2} />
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
          braking points, apex speeds, cumulative delta and LMU energy usage.{' '}
          <Link to="/lap-analysis" className="lp-inline-link">
            See full Lap Analysis &amp; 2D Ghost Replay features →
          </Link>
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
        <p className="lp-lead">
          Need detailed instructions for Le Mans Ultimate? Read the{' '}
          <Link to="/guides/lmu-overlay-setup" className="lp-inline-link">
            step-by-step LMU overlay setup &amp; troubleshooting guide →
          </Link>
        </p>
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

        <TrustBar />
      </section>

      {/* ---------------- FAQ ---------------- */}
      <FaqSection
        title={
          <>
            PITWALL Overlay <b>FAQ.</b>
          </>
        }
        faqs={HOME_FAQS}
      />

      {/* ---------------- final CTA ---------------- */}
      <DownloadCta
        sub="Free, open-source LMU, iRacing & ACC telemetry overlay with built-in offline lap analysis."
      />
    </>
  );
}
