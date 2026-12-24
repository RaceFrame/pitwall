export interface FaqEntry {
  question: string;
  answer: string;
}

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export interface RouteSeo {
  /** Normalized route path, e.g. '/' or '/lmu-overlay'. */
  path: string;
  /** Output HTML path relative to dist/apps/landing. */
  outputFile: string;
  title: string;
  description: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  noindex?: boolean;
  breadcrumbs?: BreadcrumbItem[];
  faqs?: FaqEntry[];
  jsonLd: Record<string, unknown>[];
}

export const SITE_URL = 'https://pitwalloverlay.com';
export const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.png`;
export const REPO_URL = 'https://github.com/RaceFrame/pitwall';
export const RELEASES_URL = `${REPO_URL}/releases/latest`;
export const DIRECT_DOWNLOAD_URL = `${REPO_URL}/releases/latest/download/PITWALL-setup.exe`;

export function canonicalUrl(path: string): string {
  if (path === '/') return `${SITE_URL}/`;
  return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

function buildSoftwareAppSchema(overrides?: Partial<Record<string, unknown>>): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'PITWALL',
    alternateName: 'PITWALL Overlay',
    applicationCategory: 'GameApplication',
    operatingSystem: 'Windows 10, Windows 11',
    url: `${SITE_URL}/`,
    image: DEFAULT_OG_IMAGE,
    logo: `${SITE_URL}/favicon-192x192.png`,
    screenshot: [
      `${SITE_URL}/screens/ghost-replay-2d.png`,
      `${SITE_URL}/screens/session-analysis.png`,
      `${SITE_URL}/screens/dashboard.webp`,
      `${SITE_URL}/screens/race.webp`,
      `${SITE_URL}/screens/setups.webp`,
      `${SITE_URL}/screens/coach.webp`,
      `${SITE_URL}/screens/profile.webp`,
      `${SITE_URL}/screens/sprint.webp`,
      `${SITE_URL}/screens/library.webp`,
    ],
    downloadUrl: DIRECT_DOWNLOAD_URL,
    softwareRequirements: 'Windows 10 or Windows 11; Le Mans Ultimate, iRacing, or Assetto Corsa Competizione',
    license: `${REPO_URL}/blob/main/LICENSE`,
    sameAs: [REPO_URL],
    featureList: [
      'Click-through transparent telemetry HUD overlay for Le Mans Ultimate (LMU), iRacing, and ACC',
      'Native LMU_Data shared-memory reader with zero third-party DLL plugins',
      'LMU Virtual Energy, Hybrid SoC, regen kW, Track Limits & Lift-and-Coast HUD widgets',
      '60 fps Pro Inputs pedal trace, Brake Coach, 360-degree Proximity Radar, Multiclass Relative & Live Standings',
      '1-click LMU Sprint, LMU Endurance & Hotlap presets with multi-monitor support',
      'Offline background lap recorder, Track Delta Heatmap & top-down 2D Ghost Replay',
    ],
    description:
      'Free open-source telemetry overlay and local lap analysis tool for Le Mans Ultimate (LMU), iRacing, and Assetto Corsa Competizione.',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    ...overrides,
  };
}

function buildBreadcrumbSchema(items: BreadcrumbItem[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: canonicalUrl(item.path),
    })),
  };
}

function buildFaqSchema(faqs: FaqEntry[]): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: f.answer,
      },
    })),
  };
}

export const HOME_FAQS: FaqEntry[] = [
  {
    question: 'Is PITWALL really free, or is there a paid subscription like other sim racing overlays?',
    answer:
      'PITWALL is 100% free and MIT open-source with no account required and no paywalled widgets. All 13 HUD widgets, multi-monitor layouts, presets, local lap recording, and 2D Ghost Replay are included free on Windows 10 and 11.',
  },
  {
    question: 'Does PITWALL work with Le Mans Ultimate (LMU) without installing DLL plugins?',
    answer:
      'Yes. PITWALL reads Le Mans Ultimate’s native LMU_Data shared memory directly from Rust with witness-read coherence checks. Just enable Settings → Gameplay → Enable Plugins inside LMU—no third-party DLL files need to be dropped into your game directory.',
  },
  {
    question: 'Which simulators does PITWALL support?',
    answer:
      'PITWALL is built primarily for Le Mans Ultimate (LMU) and also natively supports iRacing (via the iRacing SDK) and Assetto Corsa Competizione (ACC shared memory). It reconnects automatically whenever you start or restart your sim.',
  },
  {
    question: 'Does the overlay work in fullscreen mode or does it need borderless windowed?',
    answer:
      'Like all Windows desktop HUD overlays, run LMU, iRacing, or ACC in Borderless or Windowed mode so PITWALL’s transparent, always-on-top, click-through window can float cleanly over the sim without stealing mouse focus. You can toggle visibility anytime with F8.',
  },
  {
    question: 'Does PITWALL affect sim FPS or require uploading my telemetry?',
    answer:
      'PITWALL uses a native Rust backend and Tauri 2 shell streaming over a dedicated 60 Hz IPC channel, while lap recording runs offline in the background on your PC. Nothing leaves your computer unless you choose to export a JSON file or explicitly share a session link.',
  },
  {
    question: 'Why might Windows warn about PITWALL or block it from starting?',
    answer:
      'The installer and app do not yet have a Windows code signature. SmartScreen may warn about the download, and Smart App Control on Windows 11 can block installation or launch. Keep Windows protections enabled. GitHub provides checksums and build attestations to verify each release.',
  },
];

export const LMU_FAQS: FaqEntry[] = [
  {
    question: 'How do I show Virtual Energy and Hybrid SoC in Le Mans Ultimate?',
    answer:
      'Install PITWALL, turn on Settings → Gameplay → Enable Plugins inside Le Mans Ultimate, select LMU as your active sim, and load the 1-click LMU Endurance or LMU Sprint preset. The Energy & Hybrid widget immediately displays live Virtual Energy %, battery SoC, regen kW, fuel, and motor map.',
  },
  {
    question: 'Do I need rFactor 2 or third-party DLL plugins for LMU telemetry?',
    answer:
      'No. PITWALL connects directly to Le Mans Ultimate’s native LMU_Data shared memory. You do not need to copy any third-party DLL plugins or configure SimHub bridges.',
  },
  {
    question: 'Does PITWALL include LMU Track Limits and Lift-and-Coast indicators?',
    answer:
      'Yes. The dedicated LMU Track Limits & LiCo widget tracks your penalty points step counter, live lift-and-coast percentage, pit limiter status, and overheat alerts during sprint and endurance races.',
  },
  {
    question: 'Can I calculate fuel and Virtual Energy before an LMU race?',
    answer:
      'Yes. PITWALL’s Pre-Race Fuel & Virtual Energy briefing in the pit garage calibrates lap time, fuel per lap, and Virtual Energy per lap from your locally recorded LMU stints so you load the right energy and fuel for race duration.',
  },
  {
    question: 'How does PITWALL compare to TinyPedal, Racelab, or SimHub for LMU?',
    answer:
      'PITWALL is completely free and open-source like TinyPedal, with a modern Rust + Tauri 2 desktop UI, zero-DLL native LMU_Data support, 1-click LMU Sprint/Endurance presets, and built-in offline lap telemetry analysis with a top-down 2D Ghost Replay.',
  },
];

export const IRACING_FAQS: FaqEntry[] = [
  {
    question: 'How does PITWALL connect to iRacing?',
    answer:
      'PITWALL includes a native Rust iRacing SDK reader with automatic reconnection. You can launch PITWALL before or after opening iRacing—as soon as you get in the car, your overlays go live at 60 Hz.',
  },
  {
    question: 'Are iRacing overlays like Pedal Trace, Radar, and Relative really free?',
    answer:
      'Yes. Every widget—including 60 fps Pro Inputs & RPM, Brake Coach, 360° Proximity Radar, Multiclass Relative, Live Standings, Track Map, Delta Bar, Tyres, and Fuel Calc—is free and open-source with no monthly subscription.',
  },
  {
    question: 'Will the overlay interfere with my mouse or triple-screen setup in iRacing?',
    answer:
      'No. Go Live spawns a frameless, always-on-top, click-through window that never grabs mouse focus. In Settings you can pick the exact target monitor on multi-monitor or triple-screen rigs and toggle the HUD anytime with F8.',
  },
  {
    question: 'Can I compare iRacing laps offline without an external telemetry account?',
    answer:
      'Yes. PITWALL records completed laps locally in the background so you can compare braking points, pedal traces, Track Delta Heatmaps, and 2D Ghost Replays right inside the Analysis tab with no account needed.',
  },
];

export const ACC_FAQS: FaqEntry[] = [
  {
    question: 'How does PITWALL read telemetry from Assetto Corsa Competizione?',
    answer:
      'PITWALL reads ACC’s native Windows shared-memory pages (Physics, Graphics, and Static) directly from Rust with automatic reconnection, requiring zero external plugins or broadcast config files.',
  },
  {
    question: 'Which ACC data is available on the HUD widgets?',
    answer:
      'You get live 60 fps throttle/brake/clutch traces, Brake Coach, tyre surface and inner carcass temperatures, pressures (psi), brake disc temperatures, wear, 8-zone damage, fuel burn & laps remaining, lap delta, 360° radar, multiclass relative, and live TC / TC2 / ABS / Brake Bias / Motor Map.',
  },
  {
    question: 'Does PITWALL work with ACC in fullscreen mode?',
    answer:
      'Switch ACC Video settings to Fullscreen disabled (Borderless / Windowed) so Windows allows transparent always-on-top overlays above the game window. Press F8 anytime to show or hide the overlay on track.',
  },
  {
    question: 'Is ACC lap telemetry saved for post-session comparison?',
    answer:
      'Yes. Every completed lap is recorded locally in the background so you can inspect speed, pedal inputs, steering, Track Delta Heatmaps, and a top-down 2D Ghost Replay after your stint.',
  },
];

export const ANALYSIS_FAQS: FaqEntry[] = [
  {
    question: 'How does PITWALL’s 2D Ghost Replay work?',
    answer:
      'PITWALL records your laps locally in the background and plots your Reference (A) and Compare (B) cars side by side on a top-down Heading-Up track view. You can sync by time or distance, scrub at 0.25×–2× speed, and jump directly to auto-detected corners (T1–Tn) to see where you gained or lost tenths.',
  },
  {
    question: 'Does local lap recording slow down the game or my 60 Hz overlay?',
    answer:
      'No. Recording runs off the render path in the native Rust backend without blocking your 60 Hz HUD overlay loop.',
  },
  {
    question: 'Do I need an account or cloud upload to analyze telemetry?',
    answer:
      'No. All recordings stay on your PC by default. You can inspect everything offline inside the desktop app, export sessions as JSON files, drag-and-drop JSON onto app.pitwalloverlay.com/analyze, or opt in to generate a shareable link.',
  },
  {
    question: 'Which telemetry channels can I compare between two laps?',
    answer:
      'You can inspect synchronized cumulative time delta, a green/red Track Delta Heatmap, speed traces, throttle/brake/clutch pedal inputs, steering angle, gear, RPM, and LMU Virtual Energy usage with automatic corner-by-corner breakdowns.',
  },
];

export const LMU_GUIDE_FAQS: FaqEntry[] = [
  {
    question: 'My LMU overlay is running in PITWALL, but it is not visible on top of the game. Why?',
    answer:
      'Make sure Le Mans Ultimate is set to Borderless or Windowed display mode—Windows exclusive fullscreen hides all desktop overlay windows. On multi-monitor rigs, also verify your target display in PITWALL Settings and check you have pressed Go Live (or F8 to toggle visibility).',
  },
  {
    question: 'The widgets show up on screen, but telemetry values stay frozen in LMU.',
    answer:
      'Open Le Mans Ultimate → Settings → Gameplay and verify that Enable Plugins is turned ON, then restart LMU if you just changed it. In PITWALL’s sidebar, confirm Le Mans Ultimate (LMU) is selected as the Active Sim.',
  },
  {
    question: 'Do I need to install rFactor2SharedMemoryMapPlugin64.dll for PITWALL?',
    answer:
      'No. Unlike legacy rFactor 2 overlays, PITWALL reads LMU’s native LMU_Data shared memory directly, so no third-party DLL files are required.',
  },
  {
    question: 'Can I move or resize individual LMU widgets?',
    answer:
      'Yes. Open the Layout Editor in PITWALL to drag widgets anywhere on your canvas, adjust per-widget scale and opacity, or start from the 1-click LMU Sprint, LMU Endurance, and Quali / Hotlap presets.',
  },
];

const LMU_HOWTO_SCHEMA: Record<string, unknown> = {
  '@context': 'https://schema.org',
  '@type': 'HowTo',
  name: 'How to Set Up a Free Le Mans Ultimate (LMU) Telemetry Overlay with PITWALL',
  description:
    'Install PITWALL on Windows, enable native LMU shared-memory telemetry without third-party DLL plugins, switch to borderless mode, and launch your click-through HUD.',
  totalTime: 'PT2M',
  tool: [
    { '@type': 'HowToTool', name: 'PITWALL Desktop Installer (Windows 10/11)' },
    { '@type': 'HowToTool', name: 'Le Mans Ultimate (LMU)' },
  ],
  step: [
    {
      '@type': 'HowToStep',
      position: 1,
      name: 'Download and install PITWALL for Windows',
      text: 'Download PITWALL-setup.exe from GitHub Releases and run the per-user Windows installer (no administrator prompt required).',
      url: `${SITE_URL}/guides/lmu-overlay-setup#step-1`,
    },
    {
      '@type': 'HowToStep',
      position: 2,
      name: 'Enable native telemetry inside Le Mans Ultimate',
      text: 'In Le Mans Ultimate, open Settings → Gameplay and switch Enable Plugins to ON. PITWALL reads native LMU_Data shared memory directly—no external DLL files needed.',
      url: `${SITE_URL}/guides/lmu-overlay-setup#step-2`,
    },
    {
      '@type': 'HowToStep',
      position: 3,
      name: 'Set LMU display mode to Borderless Windowed',
      text: 'Open LMU Graphics / Video settings and select Borderless (or Windowed) mode so PITWALL’s transparent click-through HUD renders over the sim.',
      url: `${SITE_URL}/guides/lmu-overlay-setup#step-3`,
    },
    {
      '@type': 'HowToStep',
      position: 4,
      name: 'Load an LMU preset and hit Go Live',
      text: 'Select Le Mans Ultimate in PITWALL’s sidebar, load the LMU Sprint, LMU Endurance, or Hotlap preset, choose your monitor on multi-screen rigs, and click Go Live. Press F8 anytime in-sim to toggle the overlay.',
      url: `${SITE_URL}/guides/lmu-overlay-setup#step-4`,
    },
  ],
};

export const ROUTE_SEO: Record<string, RouteSeo> = {
  '/': {
    path: '/',
    outputFile: 'index.html',
    title: 'PITWALL — Free LMU Overlay & Lap Analysis for Le Mans Ultimate',
    description:
      'Find out where you lose time. Compare braking, throttle and speed with PITWALL, a free Windows overlay and lap analysis tool for Le Mans Ultimate, iRacing and ACC.',
    ogTitle: 'Find out why you’re slower | PITWALL',
    ogDescription:
      'See where 0.57s went at Monza in 18 seconds. Compare your own laps with PITWALL for Windows. Free and open source, with no account required.',
    faqs: HOME_FAQS,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: 'PITWALL',
        alternateName: 'PITWALL Overlay',
        url: `${SITE_URL}/`,
      },
      buildSoftwareAppSchema(),
      buildFaqSchema(HOME_FAQS),
    ],
  },
  '/lmu-overlay': {
    path: '/lmu-overlay',
    outputFile: 'lmu-overlay/index.html',
    title: 'Free LMU Overlay — Le Mans Ultimate HUD & Telemetry | PITWALL',
    description:
      'Free open-source Le Mans Ultimate (LMU) overlay with zero DLL plugins. Live Virtual Energy, Hybrid SoC, Track Limits, LiCo, 360° Radar & 2D Ghost Replay.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'LMU Overlay', path: '/lmu-overlay' },
    ],
    faqs: LMU_FAQS,
    jsonLd: [
      buildSoftwareAppSchema({
        name: 'PITWALL — Le Mans Ultimate (LMU) Overlay',
        url: `${SITE_URL}/lmu-overlay`,
        description:
          'Free open-source Le Mans Ultimate (LMU) telemetry overlay reading native LMU_Data shared memory with Virtual Energy, Hybrid SoC, Track Limits, LiCo, and 2D Ghost Replay.',
      }),
      buildBreadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: 'LMU Overlay', path: '/lmu-overlay' },
      ]),
      buildFaqSchema(LMU_FAQS),
    ],
  },
  '/iracing-overlay': {
    path: '/iracing-overlay',
    outputFile: 'iracing-overlay/index.html',
    title: 'Free iRacing Overlay — Open-Source HUD & Telemetry | PITWALL',
    description:
      'Free open-source iRacing overlay on Windows — no subscription or account. Live 60 fps pedal traces, Brake Coach, 360° radar, relative, fuel & lap analysis.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'iRacing Overlay', path: '/iracing-overlay' },
    ],
    faqs: IRACING_FAQS,
    jsonLd: [
      buildSoftwareAppSchema({
        name: 'PITWALL — Free iRacing Overlay',
        url: `${SITE_URL}/iracing-overlay`,
        description:
          'Free open-source click-through HUD overlay and offline lap analysis for iRacing on Windows with native iRacing SDK support.',
      }),
      buildBreadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: 'iRacing Overlay', path: '/iracing-overlay' },
      ]),
      buildFaqSchema(IRACING_FAQS),
    ],
  },
  '/acc-overlay': {
    path: '/acc-overlay',
    outputFile: 'acc-overlay/index.html',
    title: 'Free ACC Overlay — Assetto Corsa Competizione HUD | PITWALL',
    description:
      'Free open-source ACC overlay for Assetto Corsa Competizione. Live tyre temps & pressures, brake heat, fuel calc, 360° radar, electronics & lap analysis.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'ACC Overlay', path: '/acc-overlay' },
    ],
    faqs: ACC_FAQS,
    jsonLd: [
      buildSoftwareAppSchema({
        name: 'PITWALL — Free ACC Overlay',
        url: `${SITE_URL}/acc-overlay`,
        description:
          'Free open-source click-through telemetry overlay and local lap analysis for Assetto Corsa Competizione (ACC) on Windows.',
      }),
      buildBreadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: 'ACC Overlay', path: '/acc-overlay' },
      ]),
      buildFaqSchema(ACC_FAQS),
    ],
  },
  '/lap-analysis': {
    path: '/lap-analysis',
    outputFile: 'lap-analysis/index.html',
    title: 'Free Sim Racing Lap Analysis & 2D Ghost Replay | PITWALL',
    description:
      'Compare LMU, iRacing & ACC laps offline with Track Delta Heatmaps, synced speed & pedal traces, and top-down 2D Ghost Replay with corner-by-corner deltas.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Lap Analysis & 2D Ghost Replay', path: '/lap-analysis' },
    ],
    faqs: ANALYSIS_FAQS,
    jsonLd: [
      buildSoftwareAppSchema({
        name: 'PITWALL — Sim Racing Lap Analysis & 2D Ghost Replay',
        url: `${SITE_URL}/lap-analysis`,
        description:
          'Free offline sim racing telemetry analysis for Le Mans Ultimate (LMU), iRacing, and ACC with Track Delta Heatmaps, synchronized traces, and 2D Ghost Replay.',
      }),
      buildBreadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: 'Lap Analysis & 2D Ghost Replay', path: '/lap-analysis' },
      ]),
      buildFaqSchema(ANALYSIS_FAQS),
    ],
  },
  '/guides/lmu-overlay-setup': {
    path: '/guides/lmu-overlay-setup',
    outputFile: 'guides/lmu-overlay-setup/index.html',
    title: 'How to Set Up a Free LMU Overlay (Zero Plugins) | PITWALL',
    description:
      'Step-by-step Le Mans Ultimate (LMU) overlay setup guide: enable native telemetry without DLL plugins, set borderless mode, load presets & troubleshoot HUDs.',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'LMU Overlay', path: '/lmu-overlay' },
      { name: 'LMU Setup Guide', path: '/guides/lmu-overlay-setup' },
    ],
    faqs: LMU_GUIDE_FAQS,
    jsonLd: [
      LMU_HOWTO_SCHEMA,
      buildBreadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: 'LMU Overlay', path: '/lmu-overlay' },
        { name: 'LMU Setup Guide', path: '/guides/lmu-overlay-setup' },
      ]),
      buildFaqSchema(LMU_GUIDE_FAQS),
    ],
  },
  '/404': {
    path: '/404',
    outputFile: '404.html',
    title: 'Page Not Found | PITWALL',
    description: 'The requested page could not be found on PITWALL.',
    noindex: true,
    jsonLd: [],
  },
};

export const PRERENDER_ROUTES: RouteSeo[] = Object.values(ROUTE_SEO);

export function getRouteSeo(pathname: string): RouteSeo {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : '/';
  return ROUTE_SEO[normalized] ?? ROUTE_SEO['/404'];
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function serializeJsonLd(obj: Record<string, unknown>): string {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

/** Build the complete per-route SEO `<head>` tags injected during Vite SSG prerendering. */
export function renderHeadTags(seo: RouteSeo): string {
  const title = escapeHtml(seo.title);
  const desc = escapeHtml(seo.description);
  const ogTitle = escapeHtml(seo.ogTitle ?? seo.title);
  const ogDesc = escapeHtml(seo.ogDescription ?? seo.description);
  const ogImage = escapeHtml(seo.ogImage ?? DEFAULT_OG_IMAGE);
  const url = escapeHtml(canonicalUrl(seo.path));

  const lines: string[] = [`    <title>${title}</title>`];

  if (seo.noindex) {
    lines.push(`    <meta name="robots" content="noindex, follow" />`);
  } else {
    lines.push(`    <link rel="canonical" href="${url}" />`);
  }

  lines.push(
    `    <meta name="description" content="${desc}" />`,
    `    <meta property="og:type" content="website" />`,
    `    <meta property="og:site_name" content="PITWALL" />`,
    `    <meta property="og:url" content="${url}" />`,
    `    <meta property="og:title" content="${ogTitle}" />`,
    `    <meta property="og:description" content="${ogDesc}" />`,
    `    <meta property="og:image" content="${ogImage}" />`,
    `    <meta name="twitter:card" content="summary_large_image" />`,
    `    <meta name="twitter:title" content="${ogTitle}" />`,
    `    <meta name="twitter:description" content="${ogDesc}" />`,
    `    <meta name="twitter:image" content="${ogImage}" />`,
  );

  for (const schema of seo.jsonLd) {
    lines.push(`    <script type="application/ld+json">${serializeJsonLd(schema)}</script>`);
  }

  return lines.join('\n');
}
