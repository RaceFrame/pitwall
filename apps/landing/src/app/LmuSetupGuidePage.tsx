import { Link } from 'react-router-dom';
import { LMU_GUIDE_FAQS, ROUTE_SEO } from './seo';
import { Breadcrumbs, DIRECT_DOWNLOAD_URL, DownloadCta, FaqSection, LIcon, RELEASES_URL, REPO_URL, TrustBar } from './shared';

const GUIDE_STEPS = [
  {
    id: 'step-1',
    num: '01',
    title: 'Download & install PITWALL on Windows 10/11',
    body: (
      <>
        <p>
          Download the latest{' '}
          <a href={DIRECT_DOWNLOAD_URL} className="lp-inline-link"><code>PITWALL-setup.exe</code></a>{' '}
          installer from{' '}
          <a href={RELEASES_URL} target="_blank" rel="noreferrer" className="lp-inline-link">
            GitHub Releases
          </a>
          . It installs per-user with no administrator prompt required and supports signed
          1-click in-app updates.
        </p>
        <p className="lp-guide-note">
          <b>Windows compatibility</b> — The installer and app lack a Windows code signature.
          SmartScreen may show a warning. On Windows 11, Smart App Control can block the
          installer or the app itself. Keep Windows protections enabled. You can{' '}
          <a href={`${REPO_URL}/blob/main/SECURITY.md#verifying-releases`} className="lp-inline-link">
            verify the download
          </a>{' '}
          or <Link to="/#widgets" className="lp-inline-link">preview the widgets in your browser</Link>.
        </p>
      </>
    ),
  },
  {
    id: 'step-2',
    num: '02',
    title: 'Enable native telemetry inside Le Mans Ultimate (no DLL plugins)',
    body: (
      <>
        <p>
          Launch <b>Le Mans Ultimate</b>, open <b>Settings → Gameplay</b>, and switch{' '}
          <b>Enable Plugins</b> to <b>ON</b>. Restart LMU once if you just changed this
          setting.
        </p>
        <p>
          Unlike older rFactor 2 overlays, PITWALL reads LMU&apos;s native{' '}
          <code>LMU_Data</code> shared memory directly from Rust. You do <b>not</b> need to
          download or copy <code>rFactor2SharedMemoryMapPlugin64.dll</code> or any third-party
          bridge into your game folder.
        </p>
      </>
    ),
  },
  {
    id: 'step-3',
    num: '03',
    title: 'Set LMU display mode to Borderless Windowed',
    body: (
      <>
        <p>
          Inside Le Mans Ultimate&apos;s graphics/display settings, set Display Mode to{' '}
          <b>Borderless</b> (or Windowed). Windows exclusive fullscreen blocks transparent
          desktop overlays from rendering on top of the game.
        </p>
        <p>
          Running a multi-monitor or triple-screen rig? In PITWALL <b>Settings</b>, select the
          exact target display where LMU renders so your HUD canvas aligns automatically.
        </p>
      </>
    ),
  },
  {
    id: 'step-4',
    num: '04',
    title: 'Pick an LMU preset, customize widgets & hit Go Live',
    body: (
      <>
        <p>
          In PITWALL&apos;s left sidebar, select <b>Le Mans Ultimate (LMU)</b> as your{' '}
          <b>Active Sim</b>. Load a 1-click preset — <b>LMU Sprint</b>, <b>LMU Endurance</b>{' '}
          (with Virtual Energy, Hybrid SoC, Track Limits &amp; LiCo), or <b>Quali / Hotlap</b>{' '}
          — or drag &amp; scale individual widgets in the <b>Layout Editor</b>.
        </p>
        <p>
          Click <b>Go Live</b> to spawn the transparent click-through overlay. While driving,
          press <code>F8</code> at any time to toggle the HUD on or off without alt-tabbing.
        </p>
      </>
    ),
  },
];

const TROUBLESHOOTING = [
  {
    title: 'Overlay does not appear over Le Mans Ultimate',
    fix: (
      <>
        Confirm LMU is running in <b>Borderless</b> or <b>Windowed</b> mode (not exclusive
        Fullscreen), verify <b>Go Live</b> is active in PITWALL, press <code>F8</code> once in
        case visibility was toggled off, and double-check the target monitor in PITWALL
        Settings.
      </>
    ),
  },
  {
    title: 'Widgets appear, but Virtual Energy / RPM / Delta stay frozen',
    fix: (
      <>
        Check that <b>Settings → Gameplay → Enable Plugins</b> is turned ON inside LMU and
        restart the sim after toggling it. Confirm <b>LMU</b> is selected as the Active Sim in
        PITWALL&apos;s sidebar, then drive out of the garage onto track.
      </>
    ),
  },
  {
    title: 'Widgets look too large or too small on 1440p / 4K / ultrawide',
    fix: (
      <>
        Open PITWALL&apos;s <b>Layout Editor</b> to drag widgets freely and adjust individual
        widget scale and opacity. Profiles save automatically per discipline.
      </>
    ),
  },
];

export function LmuSetupGuidePage() {
  const seo = ROUTE_SEO['/guides/lmu-overlay-setup'];

  return (
    <>
      <header className="lp-section lp-subhero">
        {seo.breadcrumbs && <Breadcrumbs items={seo.breadcrumbs} />}
        <span className="lp-eyebrow">
          <span className="dot live" />
          SETUP GUIDE · 2 MINUTES · ZERO DLL PLUGINS
        </span>
        <h1 className="lp-title">
          How to Set Up a Free
          <span className="stroke">LMU Overlay in 2 Minutes.</span>
        </h1>
        <p className="lp-sub lp-sub-wide">
          Everything you need to install <b>PITWALL</b> for <b>Le Mans Ultimate (LMU)</b> on
          Windows 10/11, enable native <code>LMU_Data</code> telemetry without third-party
          plugins, configure borderless mode, and fix common HUD visibility issues.
        </p>
        <div className="lp-hero-cta">
          <a className="btn primary lg" href={DIRECT_DOWNLOAD_URL}>
            <LIcon name="download" />
            Download PITWALL Installer
          </a>
          <Link className="btn lg" to="/lmu-overlay">
            View All LMU Widgets
            <LIcon name="arrowRight" size={15} />
          </Link>
        </div>
      </header>

      <section className="lp-section" style={{ paddingTop: 64 }}>
        <div className="lp-kicker">STEP-BY-STEP INSTRUCTIONS</div>
        <h2 className="lp-h2">
          Four quick steps to <b>go live in LMU.</b>
        </h2>
        <div className="lp-guide-list">
          {GUIDE_STEPS.map((step) => (
            <article key={step.id} id={step.id} className="card lp-guide-step">
              <div className="lp-guide-num mono">{step.num}</div>
              <div className="lp-guide-content">
                <h3>{step.title}</h3>
                {step.body}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="troubleshooting" className="lp-section">
        <div className="lp-kicker">TROUBLESHOOTING</div>
        <h2 className="lp-h2">
          Quick fixes for <b>common LMU overlay issues.</b>
        </h2>
        <div className="lp-features">
          {TROUBLESHOOTING.map((t) => (
            <div key={t.title} className="card lp-feature">
              <h3>{t.title}</h3>
              <p>{t.fix}</p>
            </div>
          ))}
        </div>
        <p className="lp-lead" style={{ marginTop: 24 }}>
          Still stuck? Open an issue on{' '}
          <a href={`${REPO_URL}/issues`} target="_blank" rel="noreferrer" className="lp-inline-link">
            GitHub Issues →
          </a>
        </p>
        <TrustBar />
      </section>

      <FaqSection
        title={
          <>
            LMU Setup <b>FAQ.</b>
          </>
        }
        faqs={LMU_GUIDE_FAQS}
      />

      <section className="lp-section">
        <div className="lp-kicker">NEXT STEPS</div>
        <h2 className="lp-h2">
          Get more out of <b>Le Mans Ultimate.</b>
        </h2>
        <div className="lp-related-grid">
          <Link to="/lmu-overlay" className="card lp-related-card">
            <h3>Le Mans Ultimate (LMU) Overlay</h3>
            <p>Preview all 10 live LMU widgets including Virtual Energy, Hybrid SoC &amp; Track Limits.</p>
            <span className="lp-sim-cta">Explore LMU Overlay →</span>
          </Link>
          <Link to="/lap-analysis" className="card lp-related-card">
            <h3>LMU Lap Analysis &amp; 2D Ghost Replay</h3>
            <p>Review your recorded stints offline with Track Delta Heatmaps and corner breakdowns.</p>
            <span className="lp-sim-cta">See Lap Analysis →</span>
          </Link>
          <Link to="/" className="card lp-related-card">
            <h3>PITWALL Overview</h3>
            <p>See all 13 HUD widgets and native connectors for LMU, iRacing, and ACC.</p>
            <span className="lp-sim-cta">Back to Home →</span>
          </Link>
        </div>
      </section>

      <DownloadCta
        heading={
          <>
            Ready to hit the track in <b>Le Mans Ultimate?</b>
          </>
        }
        sub="Free, open-source LMU telemetry overlay with zero DLL plugins."
      />
    </>
  );
}
