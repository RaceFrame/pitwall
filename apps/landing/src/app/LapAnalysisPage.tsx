import { Link } from 'react-router-dom';
import { ANALYSIS_FAQS, ROUTE_SEO } from './seo';
import {
  AnalysisPreview,
  AppScreenshotsShowcase,
  Breadcrumbs,
  DownloadCta,
  FaqSection,
  LIcon,
  RELEASES_URL,
  TrustBar,
} from './shared';

const ANALYSIS_CAPABILITIES = [
  {
    icon: 'inputs',
    title: 'Top-Down 2D Ghost Replay',
    body: 'Watch your Reference (A) and Compare (B) laps side by side with a Heading-Up camera, live throttle/brake/RPM readouts, Time or Distance sync, and a scrubbable 0.25×–2× timeline.',
  },
  {
    icon: 'map',
    title: 'Track Delta Heatmap',
    body: 'Spot every tenth gained or lost at a glance on a green/red circuit delta map linked directly to your telemetry graphs.',
  },
  {
    icon: 'delta',
    title: 'Automatic Corner Segmentation',
    body: 'PITWALL automatically detects corner zones (T1–Tn) and summarizes entry speed, apex minimum speed, braking point, and exit delta per turn.',
  },
  {
    icon: 'bolt',
    title: 'LMU Virtual Energy & Stint Channels',
    body: 'Inspect cumulative time delta, speed, throttle, brake, clutch, steering angle, gear, RPM, and Le Mans Ultimate Virtual Energy consumption on synchronized charts.',
  },
  {
    icon: 'speed',
    title: 'Non-blocking background recording',
    body: 'Completed laps record automatically in the native Rust backend without affecting sim FPS or your 60 Hz live HUD overlay.',
  },
  {
    icon: 'shield',
    title: 'Offline-first + optional web viewer',
    body: 'All telemetry stays local by default. Export any session as JSON to keep forever, drop it onto app.pitwalloverlay.com/analyze, or opt in to share a link with teammates.',
  },
];

export function LapAnalysisPage() {
  const seo = ROUTE_SEO['/lap-analysis'];

  return (
    <>
      <header className="lp-section lp-subhero">
        {seo.breadcrumbs && <Breadcrumbs items={seo.breadcrumbs} />}
        <span className="lp-eyebrow">
          <span className="dot live" />
          OFFLINE TELEMETRY ANALYSIS · LMU · IRACING · ACC
        </span>
        <h1 className="lp-title">
          Free Lap Analysis
          <span className="stroke">&amp; 2D Ghost Replay.</span>
        </h1>
        <p className="lp-sub lp-sub-wide">
          Stop guessing where the tenths went. PITWALL automatically records every completed
          lap locally on your PC across <b>Le Mans Ultimate (LMU)</b>, <b>iRacing</b>, and{' '}
          <b>ACC</b> — giving you synchronized traces, Track Delta Heatmaps, and a top-down{' '}
          <b>2D Ghost Replay</b> with zero subscription or cloud account.
        </p>
        <div className="lp-hero-cta">
          <a className="btn primary lg" href={RELEASES_URL} target="_blank" rel="noreferrer">
            <LIcon name="download" />
            Download PITWALL for Windows
          </a>
          <a
            className="btn lg"
            href="https://app.pitwalloverlay.com/analyze"
            target="_blank"
            rel="noreferrer"
          >
            Open Web Analyzer
            <LIcon name="arrowRight" size={15} />
          </a>
        </div>
        <div className="lp-meta">
          100% Free · Offline Local Storage · 1-Click JSON Export · Shareable Session Links
        </div>
      </header>

      <section className="lp-section" style={{ paddingTop: 64 }}>
        <div className="lp-kicker">INTERACTIVE DEMO</div>
        <h2 className="lp-h2">
          Synchronized <b>multi-channel telemetry.</b>
        </h2>
        <p className="lp-lead">
          Move your cursor across the Ferrari 499P Circuit de la Sarthe preview below to see
          how speed, cumulative delta, and pedal traces lock together corner by corner.
        </p>
        <AnalysisPreview />
      </section>

      <section className="lp-section">
        <div className="lp-kicker">REAL DESKTOP CAPTURES</div>
        <h2 className="lp-h2">
          Inside the <b>Analysis &amp; Ghost Replay</b> views.
        </h2>
        <p className="lp-lead">
          Real Windows desktop captures showing Porsche 911 RSR-19 LMU laps at Interlagos with
          corner-by-corner breakdowns and the Track Delta Heatmap.
        </p>
        <AppScreenshotsShowcase initialIndex={0} />
      </section>

      <section className="lp-section">
        <div className="lp-kicker">CAPABILITIES</div>
        <h2 className="lp-h2">
          Built to find <b>your next tenths.</b>
        </h2>
        <div className="lp-features">
          {ANALYSIS_CAPABILITIES.map((c) => (
            <div key={c.title} className="card lp-feature">
              <div className="ic">
                <LIcon name={c.icon} size={18} />
              </div>
              <h3>{c.title}</h3>
              <p>{c.body}</p>
            </div>
          ))}
        </div>
        <TrustBar />
      </section>

      <FaqSection
        title={
          <>
            Lap Analysis &amp; Ghost Replay <b>FAQ.</b>
          </>
        }
        faqs={ANALYSIS_FAQS}
      />

      <section className="lp-section">
        <div className="lp-kicker">LIVE IN-SIM OVERLAYS</div>
        <h2 className="lp-h2">
          Pair analysis with <b>live HUDs.</b>
        </h2>
        <div className="lp-related-grid">
          <Link to="/lmu-overlay" className="card lp-related-card">
            <h3>Le Mans Ultimate (LMU) Overlay</h3>
            <p>Native LMU_Data shared memory with Virtual Energy, Hybrid SoC, and Track Limits.</p>
            <span className="lp-sim-cta">Explore LMU Overlay →</span>
          </Link>
          <Link to="/iracing-overlay" className="card lp-related-card">
            <h3>Free iRacing Overlay</h3>
            <p>60 fps Pro Inputs, Brake Coach, 360° Radar, Relative, and Fuel Calc.</p>
            <span className="lp-sim-cta">Explore iRacing Overlay →</span>
          </Link>
          <Link to="/acc-overlay" className="card lp-related-card">
            <h3>Free ACC Overlay</h3>
            <p>Tyre surface &amp; carcass temps, pressures, brake heat, and live TC/ABS HUD.</p>
            <span className="lp-sim-cta">Explore ACC Overlay →</span>
          </Link>
        </div>
      </section>

      <DownloadCta
        heading={
          <>
            Compare your next stint in <b>2D Ghost Replay.</b>
          </>
        }
        sub="Free, offline-first telemetry overlays and lap analysis for LMU, iRacing & ACC."
      />
    </>
  );
}
