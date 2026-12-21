import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon, WIDGET_CATALOG } from '@pitwall/ui';
import { ACC_FAQS, IRACING_FAQS, LMU_FAQS, ROUTE_SEO, type FaqEntry } from './seo';
import { Breadcrumbs, DownloadCta, FaqSection, LIcon, RELEASES_URL, REPO_URL, TrustBar } from './shared';

export type SimSlug = 'lmu' | 'iracing' | 'acc';

interface SimHighlight {
  icon: string;
  title: string;
  body: ReactNode;
}

interface SimPageConfig {
  routePath: string;
  eyebrow: string;
  badge: string;
  badgeColor: string;
  badgeBg: string;
  h1Line1: string;
  h1Stroke: string;
  intro: ReactNode;
  secondaryCta: { to: string; label: string };
  highlightsKicker: string;
  highlightsTitle: ReactNode;
  highlights: SimHighlight[];
  widgetIds: string[];
  widgetsLead: string;
  setupSteps: { title: string; body: ReactNode }[];
  setupFooterLink?: { to: string; label: string };
  faqs: FaqEntry[];
  related: { to: string; label: string; desc: string }[];
}

const SIM_CONFIGS: Record<SimSlug, SimPageConfig> = {
  lmu: {
    routePath: '/lmu-overlay',
    eyebrow: 'LE MANS ULTIMATE · ZERO DLL PLUGINS · FREE & OPEN SOURCE',
    badge: 'LMU NATIVE SHM',
    badgeColor: '#f5b700',
    badgeBg: 'rgba(245,183,0,0.16)',
    h1Line1: 'Free Le Mans Ultimate',
    h1Stroke: '(LMU) Telemetry Overlay.',
    intro: (
      <>
        A dedicated, free open-source <b>LMU overlay</b> built in Rust + Tauri 2. PITWALL reads
        Le Mans Ultimate&apos;s native <code>LMU_Data</code> shared memory directly — displaying
        live <b>Virtual Energy</b>, <b>Hybrid SoC &amp; Regen</b>, <b>Track Limits &amp; LiCo</b>,{' '}
        <b>360° Radar</b>, and <b>Multiclass Relative</b> with zero third-party DLL plugins.
      </>
    ),
    secondaryCta: { to: '/guides/lmu-overlay-setup', label: '2-Minute LMU Setup Guide' },
    highlightsKicker: 'BUILT FOR ENDURANCE & WEC',
    highlightsTitle: (
      <>
        Everything an <b>LMU driver</b> needs on track.
      </>
    ),
    highlights: [
      {
        icon: 'bolt',
        title: 'Virtual Energy, Hybrid SoC & Regen kW',
        body: (
          <>
            Track live <b>Hypercar &amp; LMGT3 Virtual Energy %</b>, battery state of charge,
            electric motor deploy/regen kW, fuel tank level, and motor map in real time — plus
            Pre-Race Fuel &amp; VE calibration straight from your recorded LMU stints.
          </>
        ),
      },
      {
        icon: 'flag',
        title: 'LMU Track Limits & Lift-and-Coast HUD',
        body: (
          <>
            Watch your live <b>track-limit penalty points</b> counter before you earn a
            drive-through, paired with a real-time <b>Lift-and-Coast (LiCo)</b> meter, pit
            limiter status, and overheat warnings.
          </>
        ),
      },
      {
        icon: 'live',
        title: 'Native LMU_Data shared memory (zero DLLs)',
        body: (
          <>
            No rFactor 2 plugin DLLs to copy or update after every patch. Simply turn on{' '}
            <b>Settings → Gameplay → Enable Plugins</b> in LMU and PITWALL connects natively
            with witness-read coherence checks.
          </>
        ),
      },
      {
        icon: 'layout',
        title: '1-click LMU Sprint, Endurance & Hotlap presets',
        body: (
          <>
            Skip hours of widget alignment. Load <b>LMU Sprint</b>, <b>LMU Endurance</b>, or{' '}
            <b>Quali / Hotlap</b> in one click, scale each widget, pick your display on
            multi-monitor rigs, and toggle in-sim with <code>F8</code>.
          </>
        ),
      },
      {
        icon: 'grid',
        title: 'Multiclass Relative, Standings & 360° Radar',
        body: (
          <>
            Survive <b>HYP / LMP2 / GT3</b> traffic cleanly with class-colored live standings,
            cars ahead &amp; behind on track, pit indicators, and dynamic left/right blind-spot
            danger arcs.
          </>
        ),
      },
      {
        icon: 'inputs',
        title: 'Built-in LMU Lap Analysis & 2D Ghost Replay',
        body: (
          <>
            Every completed LMU lap saves locally in the background. Review braking zones,
            Track Delta Heatmaps, Virtual Energy burn, and a top-down <b>2D Ghost Replay</b>{' '}
            immediately after your stint.
          </>
        ),
      },
    ],
    widgetIds: [
      'energy',
      'lmu_hud',
      'inputs',
      'delta',
      'radar',
      'relative',
      'tires',
      'weather',
      'fuel',
      'electronics',
    ],
    widgetsLead:
      'Live interactive preview of the LMU HUD widgets included free in PITWALL — running on the built-in telemetry simulator right here in your browser.',
    setupSteps: [
      {
        title: 'Enable native telemetry in LMU',
        body: (
          <>
            Open Le Mans Ultimate → <b>Settings → Gameplay</b> and switch{' '}
            <b>Enable Plugins</b> to ON. No external DLL files needed.
          </>
        ),
      },
      {
        title: 'Set Borderless display mode',
        body: (
          <>
            In LMU video settings, pick <b>Borderless</b> (or Windowed) so PITWALL&apos;s
            transparent click-through HUD floats cleanly over the track.
          </>
        ),
      },
      {
        title: 'Pick an LMU preset & Go Live',
        body: (
          <>
            Launch PITWALL, select <b>Le Mans Ultimate</b>, pick <b>LMU Sprint</b> or{' '}
            <b>LMU Endurance</b>, and hit <b>Go Live</b>. Press <code>F8</code> anytime to hide
            or show the HUD.
          </>
        ),
      },
    ],
    setupFooterLink: {
      to: '/guides/lmu-overlay-setup',
      label: 'Read the full LMU Overlay Setup & Troubleshooting Guide →',
    },
    faqs: LMU_FAQS,
    related: [
      {
        to: '/guides/lmu-overlay-setup',
        label: 'LMU Overlay Setup Guide',
        desc: 'Step-by-step instructions & fixes for borderless mode, multi-monitor, and Enable Plugins.',
      },
      {
        to: '/lap-analysis',
        label: 'LMU Lap Analysis & 2D Ghost Replay',
        desc: 'Compare two LMU laps side by side offline with Track Delta Heatmaps and corner breakdowns.',
      },
      {
        to: '/iracing-overlay',
        label: 'Free iRacing Overlay',
        desc: 'Use the exact same PITWALL HUD widgets and offline lap analysis in iRacing.',
      },
    ],
  },

  iracing: {
    routePath: '/iracing-overlay',
    eyebrow: 'IRACING SDK · FREE & OPEN SOURCE · NO SUBSCRIPTION',
    badge: 'IRACING NATIVE SDK',
    badgeColor: '#1f74d6',
    badgeBg: 'rgba(31,116,214,0.18)',
    h1Line1: 'Free Open-Source',
    h1Stroke: 'iRacing Telemetry Overlay.',
    intro: (
      <>
        A lightweight, 100% free <b>iRacing overlay</b> for Windows 10 &amp; 11 with zero
        monthly subscription and no account required. PITWALL connects natively to the{' '}
        <b>iRacing SDK</b> from Rust at 60 Hz and automatically links the moment you climb into
        the car.
      </>
    ),
    secondaryCta: { to: '/lap-analysis', label: 'See Offline Lap Analysis' },
    highlightsKicker: 'ZERO PAYWALLS, PURE RACECRAFT',
    highlightsTitle: (
      <>
        Pro-grade <b>iRacing HUDs</b> without a subscription.
      </>
    ),
    highlights: [
      {
        icon: 'inputs',
        title: '60 fps Pro Inputs & Brake Coach',
        body: (
          <>
            Smooth canvas pedal traces (throttle, brake, clutch, ABS/TC flashes), shift lights,
            steering wheel indicator, and a <b>Brake Coach</b> widget comparing live brake
            points and pressure against your reference lap.
          </>
        ),
      },
      {
        icon: 'live',
        title: '360° Proximity Radar & Multiclass Relative',
        body: (
          <>
            Race door-to-door in IMSA, GT3, or Prototype series with dynamic left/right radar
            danger arcs, cars immediately ahead &amp; behind, class badges, and live pit status.
          </>
        ),
      },
      {
        icon: 'fuel',
        title: 'Fuel Calculator & Delta Bar',
        body: (
          <>
            Live fuel tank level, per-lap consumption, laps remaining, plus an esports-grade
            bidirectional <b>Delta Bar</b> with predicted lap time and off-track alert.
          </>
        ),
      },
      {
        icon: 'speed',
        title: 'Automatic iRacing SDK reconnection',
        body: (
          <>
            Start PITWALL before or after the iRacing UI. Our Rust telemetry connector detects
            active sessions automatically and streams over a dedicated 60 Hz IPC channel.
          </>
        ),
      },
      {
        icon: 'layout',
        title: 'Click-through HUD & multi-monitor pinning',
        body: (
          <>
            Frameless, always-on-top, click-through overlay that never steals focus. Arrange
            widgets in the Layout Editor, pick your target monitor, and toggle with{' '}
            <code>F8</code>.
          </>
        ),
      },
      {
        icon: 'shield',
        title: 'Offline lap recording & 2D Ghost Replay',
        body: (
          <>
            Automatically saves completed iRacing laps locally so you can compare lines,
            braking points, and corner deltas in the <b>2D Ghost Replay</b> — no third-party
            cloud upload required.
          </>
        ),
      },
    ],
    widgetIds: [
      'inputs',
      'brake',
      'radar',
      'delta',
      'relative',
      'standings',
      'map',
      'tires',
      'fuel',
    ],
    widgetsLead:
      'Live interactive preview of the core iRacing widgets — every widget runs natively at up to 60 fps and can be scaled or positioned per discipline.',
    setupSteps: [
      {
        title: 'Install PITWALL on Windows',
        body: (
          <>
            Download <code>PITWALL-setup.exe</code> from GitHub Releases and run the per-user
            installer (no admin prompt required).
          </>
        ),
      },
      {
        title: 'Select iRacing & run borderless',
        body: (
          <>
            Choose <b>iRacing</b> in PITWALL&apos;s sidebar and ensure iRacing is running in{' '}
            <b>Windowed / Borderless</b> mode in Graphics settings.
          </>
        ),
      },
      {
        title: 'Customize layout & Go Live',
        body: (
          <>
            Position your pedal trace, relative, radar, and fuel widgets in the Layout Editor,
            hit <b>Go Live</b>, and toggle anytime on track with <code>F8</code>.
          </>
        ),
      },
    ],
    faqs: IRACING_FAQS,
    related: [
      {
        to: '/lap-analysis',
        label: 'Offline Lap Analysis & 2D Ghost Replay',
        desc: 'Inspect synchronized speed, brake, throttle & delta traces after every iRacing stint.',
      },
      {
        to: '/lmu-overlay',
        label: 'Free Le Mans Ultimate (LMU) Overlay',
        desc: 'Native LMU_Data telemetry with Virtual Energy, Hybrid SoC, and Track Limits.',
      },
      {
        to: '/acc-overlay',
        label: 'Free ACC Overlay',
        desc: 'Direct Assetto Corsa Competizione shared-memory HUD for GT3 & GT4 racing.',
      },
    ],
  },

  acc: {
    routePath: '/acc-overlay',
    eyebrow: 'ASSETTO CORSA COMPETIZIONE · DIRECT SHARED MEMORY · FREE',
    badge: 'ACC SHARED MEMORY',
    badgeColor: '#d8323d',
    badgeBg: 'rgba(216,50,61,0.18)',
    h1Line1: 'Free ACC Telemetry',
    h1Stroke: '& HUD Overlay.',
    intro: (
      <>
        A fast, open-source <b>Assetto Corsa Competizione (ACC) overlay</b> built in Rust.
        PITWALL reads ACC&apos;s native Physics, Graphics, and Static shared-memory pages
        directly — giving you live tyre temps &amp; pressures, brake disc heat, 60 fps pedal
        traces, fuel strategy, electronics, and offline 2D Ghost Replay.
      </>
    ),
    secondaryCta: { to: '/lap-analysis', label: 'Explore Lap Analysis' },
    highlightsKicker: 'BUILT FOR GT3 & GT4 STINTS',
    highlightsTitle: (
      <>
        Live <b>ACC telemetry</b> right over your windshield.
      </>
    ),
    highlights: [
      {
        icon: 'tire',
        title: 'Tyre Temps, Pressures, Brake Heat & Damage',
        body: (
          <>
            Keep your Pirelli slicks in the optimal PSI and temperature window with live surface
            &amp; carcass temps, pressures, brake disc heat, wear percentages, and 8-zone damage
            status.
          </>
        ),
      },
      {
        icon: 'chip',
        title: 'Live TC, TC2, ABS, Brake Bias & Motor Map',
        body: (
          <>
            Monitor every electronics change from your wheel in real time with visual{' '}
            <b>ABS</b> and <b>TC intervention</b> flashes while pushing over kerbs.
          </>
        ),
      },
      {
        icon: 'inputs',
        title: '60 fps Pedal Traces & Brake Coach',
        body: (
          <>
            Dial in trail-braking and throttle modulation with a silky 60 fps pedal trace,
            RPM shift lights, and reference brake-point countdown.
          </>
        ),
      },
      {
        icon: 'fuel',
        title: 'Fuel Strategy, Delta & 360° Proximity Radar',
        body: (
          <>
            Track live fuel burn per lap, remaining stint margin, bidirectional lap delta,
            multiclass relative/standings, and side-by-side radar arcs in close GT3 packs.
          </>
        ),
      },
      {
        icon: 'speed',
        title: 'Zero broadcast config or extra plugins',
        body: (
          <>
            Direct Rust reader for ACC&apos;s native shared-memory pages with automatic
            reconnection between practice, qualifying, and race sessions.
          </>
        ),
      },
      {
        icon: 'shield',
        title: 'Local ACC lap comparison & 2D Ghost Replay',
        body: (
          <>
            Completed laps save automatically on your PC so you can inspect corner-by-corner
            deltas, braking traces, and a top-down 2D Ghost Replay right after your session.
          </>
        ),
      },
    ],
    widgetIds: [
      'tires',
      'electronics',
      'inputs',
      'brake',
      'delta',
      'radar',
      'fuel',
      'relative',
      'weather',
    ],
    widgetsLead:
      'Live preview of the ACC HUD widgets available free inside PITWALL — customizable in the drag-and-drop Layout Editor.',
    setupSteps: [
      {
        title: 'Install PITWALL for Windows',
        body: (
          <>
            Grab the free Windows installer from GitHub Releases — per-user install, no account
            required, MIT open source.
          </>
        ),
      },
      {
        title: 'Disable Fullscreen in ACC Video settings',
        body: (
          <>
            Set ACC to <b>Borderless / Windowed</b> mode so Windows renders the click-through
            HUD above the sim cleanly.
          </>
        ),
      },
      {
        title: 'Select ACC & Go Live',
        body: (
          <>
            Pick <b>Assetto Corsa Competizione</b> in PITWALL, arrange your tyre, electronics,
            radar, and input widgets, and click <b>Go Live</b> (<code>F8</code> to toggle).
          </>
        ),
      },
    ],
    faqs: ACC_FAQS,
    related: [
      {
        to: '/lap-analysis',
        label: 'ACC Lap Analysis & 2D Ghost Replay',
        desc: 'Compare braking points and Track Delta Heatmaps offline after your ACC stints.',
      },
      {
        to: '/lmu-overlay',
        label: 'Free Le Mans Ultimate (LMU) Overlay',
        desc: 'Native LMU_Data support with Virtual Energy, Hybrid SoC & Track Limits.',
      },
      {
        to: '/iracing-overlay',
        label: 'Free iRacing Overlay',
        desc: 'Open-source iRacing SDK overlay with zero subscription.',
      },
    ],
  },
};

export function SimOverlayPage({ sim }: { sim: SimSlug }) {
  const cfg = SIM_CONFIGS[sim];
  const seo = ROUTE_SEO[cfg.routePath];
  const widgets = cfg.widgetIds
    .map((id) => WIDGET_CATALOG.find((w) => w.id === id))
    .filter((w): w is (typeof WIDGET_CATALOG)[number] => Boolean(w));

  return (
    <>
      <header className="lp-section lp-subhero">
        {seo?.breadcrumbs && <Breadcrumbs items={seo.breadcrumbs} />}
        <span className="lp-eyebrow">
          <span className="dot live" />
          {cfg.eyebrow}
        </span>
        <h1 className="lp-title">
          {cfg.h1Line1}
          <span className="stroke">{cfg.h1Stroke}</span>
        </h1>
        <p className="lp-sub lp-sub-wide">{cfg.intro}</p>
        <div className="lp-hero-cta">
          <a className="btn primary lg" href={RELEASES_URL} target="_blank" rel="noreferrer">
            <LIcon name="download" />
            Download Free for Windows
          </a>
          <Link className="btn lg" to={cfg.secondaryCta.to}>
            {cfg.secondaryCta.label}
            <LIcon name="arrowRight" size={15} />
          </Link>
          <a className="btn ghost lg" href={REPO_URL} target="_blank" rel="noreferrer">
            <LIcon name="github" />
            Source on GitHub
          </a>
        </div>
        <div className="lp-meta">
          <span
            className="chip"
            style={{ color: cfg.badgeColor, borderColor: cfg.badgeBg, background: cfg.badgeBg, marginRight: 10 }}
          >
            {cfg.badge}
          </span>
          Windows 10/11 · 60 Hz Rust IPC · Press <span className="k">F8</span> to toggle overlay
        </div>
      </header>

      <section className="lp-section" style={{ paddingTop: 72 }}>
        <div className="lp-kicker">{cfg.highlightsKicker}</div>
        <h2 className="lp-h2">{cfg.highlightsTitle}</h2>
        <div className="lp-features">
          {cfg.highlights.map((f) => (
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

      <section id="widgets" className="lp-section">
        <div className="lp-kicker">LIVE WIDGET PREVIEW</div>
        <h2 className="lp-h2">
          {widgets.length} ready-to-race <b>HUD widgets.</b>
        </h2>
        <p className="lp-lead">{cfg.widgetsLead}</p>
        <div className="lp-widgets stagger">
          {widgets.map(({ id, name, icon, cat, desc, Comp, w }) => (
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

      <section id="setup" className="lp-section">
        <div className="lp-kicker">QUICK START</div>
        <h2 className="lp-h2">
          On track in <b>three steps.</b>
        </h2>
        {cfg.setupFooterLink && (
          <p className="lp-lead">
            <Link to={cfg.setupFooterLink.to} className="lp-inline-link">
              {cfg.setupFooterLink.label}
            </Link>
          </p>
        )}
        <div className="lp-steps">
          {cfg.setupSteps.map((step) => (
            <div key={step.title} className="card lp-step">
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </div>
          ))}
        </div>
        <TrustBar />
      </section>

      <FaqSection
        title={
          <>
            {sim.toUpperCase()} Overlay <b>FAQ.</b>
          </>
        }
        faqs={cfg.faqs}
      />

      <section className="lp-section">
        <div className="lp-kicker">EXPLORE MORE</div>
        <h2 className="lp-h2">
          More from <b>PITWALL.</b>
        </h2>
        <div className="lp-related-grid">
          {cfg.related.map((rel) => (
            <Link key={rel.to} to={rel.to} className="card lp-related-card">
              <h3>{rel.label}</h3>
              <p>{rel.desc}</p>
              <span className="lp-sim-cta">Open page →</span>
            </Link>
          ))}
        </div>
      </section>

      <DownloadCta
        heading={
          <>
            Start racing with <b>PITWALL</b> today.
          </>
        }
        sub="Free, open-source, offline-first telemetry overlay & lap analysis for Windows 10/11."
      />
    </>
  );
}
