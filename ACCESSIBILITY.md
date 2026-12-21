# Accessibility Statement — PITWALL

## Our Commitment

PITWALL aims to provide clear, legible, and usable telemetry tools for
simracers of all abilities across our desktop application, web analyzer, and
landing page. For our standard application interface (`apps/desktop` main
window), web analyzer (`apps/web`), and marketing site (`apps/landing`), we work
toward **WCAG 2.1 Level AA** conformance as an ongoing goal.

## Supported Environments

- **Desktop application:** Windows 10 and Windows 11 (Tauri 2 / Microsoft Edge
  WebView2), including single-monitor, ultrawide, and multi-monitor /
  triple-screen setups.
- **Web analyzer & landing page (`pitwalloverlay.com`):** current versions of
  Chromium-based browsers (Chrome, Edge), Firefox, and Safari.
- **Offline / mock preview:** macOS and Linux browsers for layout and analysis
  work.

## Current Accessibility Features

- **High-contrast dark cockpit UI:** primary text uses `#f1f3f6` on `#0c0e13`
  surfaces, paired with tabular monospace numerals (`JetBrains Mono` with
  `tabular-nums`) so fast-changing telemetry values stay aligned and readable at
  a glance.
- **Scalable HUD widgets:** individual overlay widgets support per-widget
  **scale** and **opacity** customization in the Layout Editor so drivers can
  enlarge critical readouts or reduce visual clutter.
- **Reduced motion support:** CSS animations in `@pitwall/ui` respect the
  operating system's `prefers-reduced-motion` preference.
- **Global toggle shortcut:** pressing **F8** shows or hides the live overlay
  from anywhere on Windows without leaving the simulator.

## Known Limitations

We want to be transparent about areas that still need work:

- **Click-through live HUD overlay:** when **Go Live** is active, the overlay
  window intentionally ignores pointer and keyboard focus so it never interrupts
  simulator controls. As a result, the live HUD overlay is purely visual and is
  not navigable with a screen reader while armed.
- **Color-encoded telemetry indicators:** several widgets (such as the Delta
  Bar, Tyres/Brakes thermal states, Brake Coach, 360° Proximity Radar, and
  Multiclass tags) rely heavily on color cues (green, amber, red, cyan).
  Dedicated colorblind-safe palettes and redundant non-color indicators are not
  yet implemented.
- **Keyboard navigation & assistive technology coverage:** complex interactive
  surfaces — including the drag-and-drop **Layout Editor** canvas,
  multi-channel telemetry charts, **Track Delta Heatmap**, and **2D Ghost
  Replay** — have not yet received a full keyboard-only and screen-reader audit.
- **Theme & hotkey customization:** only a dark theme is currently available (no
  light or Windows High Contrast theme), and the global `F8` shortcut is not yet
  remappable in Settings.

## Reporting Accessibility Barriers

If you encounter an accessibility barrier or have a suggestion that would make
PITWALL easier to use, please let us know by opening an issue on GitHub:

- **[Report an accessibility issue or suggestion](https://github.com/RaceFrame/pitwall/issues/new/choose)**
  (select **Bug Report** or **Feature Request** and choose **Accessibility** as
  the area).

When reporting a barrier, it helps to include:

- The affected surface (desktop control window, live HUD widget, web analyzer,
  or landing page)
- Your operating system, browser/WebView version, and any assistive technology
  used
- What you were trying to do and what blocked you

Contributions improving contrast, colorblind-safe modes, keyboard navigation, or
ARIA semantics are always welcome — see [`CONTRIBUTING.md`](CONTRIBUTING.md).
