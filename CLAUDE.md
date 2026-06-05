# CLAUDE.md

Guidance for AI-assisted development in this repo. See `README.md` for the full overview
and `docs/architecture.md` for the deep dive.

## What this is

An Nx monorepo for a desktop simracing telemetry app with RaceLab-style overlay widgets,
plus a web dashboard. Real telemetry (iRacing / ACC) is Windows-only; everywhere else it
runs on a mock source.

## Stack

Nx 22 + npm · TypeScript 5.9 · React 19 + Vite 8 · Tauri 2 (Rust 2021) · zustand 5 ·
`simetry` (iRacing / ACC connectors) · Vitest 4. The desktop UI (PITWALL) uses a
pure-CSS design-token system, not Tailwind; `apps/web` still has Tailwind v4 available.

## PITWALL — the desktop design

`apps/desktop` implements **PITWALL**, a RaceLab-style telemetry app (ported from a
Claude Design prototype). Dark cockpit aesthetic, cyan-neon accent `#00e5ff`, fonts
**Saira** (UI) + **JetBrains Mono** (numbers, via Google Fonts in `index.html`).

- Design tokens + shared classes (`.w`, `.card`, `.btn`, `.chip`, `.bar-*`, `.kpi`, …)
  live in `libs/ui/src/pitwall/theme.css`, loaded as a side effect of importing
  `@simracing/ui`. App-shell classes (`.app`, `.titlebar`, `.sidebar`, `.topbar`, …)
  live in `apps/desktop/src/styles.css`, which `@import`s the theme.
- Widgets (`libs/ui/src/pitwall/`): Inputs, Tyres, Track Map, Delta, Fuel, Relative,
  plus `WidgetFrame`, `Icon`/`ICONS`, and `WIDGET_CATALOG`.
- Screens (`apps/desktop/src/pitwall/`): `App` shell + sim switcher, `screens.tsx`
  (Dashboard, Library, Settings), `editor.tsx` (Layout Editor, Profiles, Live overlay,
  `OverlayScene`, `SceneBackdrop`), and `ImageSlot` (session-only screenshot drop).
- The widgets read telemetry via `useTelemetry()` (`libs/ui/src/pitwall/telemetry.ts`),
  which returns a rich `SimState`. They're now fed by the **real feed**: the store
  (`apps/desktop/src/store/`) is populated by `useTelemetryBridge` (Rust core via Tauri
  events under `tauri dev`, or `generateMockFrame` under `nx serve desktop`), adapted to
  `SimState` by `useStoreSimState` / `toSimState` (`store/useStoreSimState.ts`), and
  provided through `<TelemetryProvider>` in `app/app.tsx`. With no provider (library
  previews / web / tests) `useTelemetry` falls back to a built-in simulator.
- The contract carries `lapDistPct` + `fuelPerLapL` (TelemetryFrame) and `trackTempC` +
  `airTempC` (SessionFrame) to drive the track map, fuel calc and ambient readouts.
  iRacing maps these via `read_name`; ACC has `TODO(windows)` defaults pending field
  confirmation in `simetry`.

## Overlay window (RaceLab-style)

"Go Live" opens a **separate transparent, borderless, always-on-top, click-through**
window that floats over the game — distinct from the main control window. The game must
run in **borderless/windowed** mode (exclusive fullscreen can't be drawn over).

- Rust: `overlay.rs` — `open_overlay(url)` (transparent, sized to the monitor,
  `set_ignore_cursor_events(true)`), `close_overlay()`, `toggle_overlay()` (visibility).
  `lib.rs` registers an **F8 global shortcut** (via `tauri-plugin-global-shortcut`) →
  `toggle_overlay`. The overlay window label is `"overlay"` and is listed in
  `capabilities/default.json`.
- Frontend: the same bundle renders the overlay when the URL has `?overlay=1`
  (`app/app.tsx` → `OverlayWindow.tsx`): just `<OverlayScene>` on a transparent body,
  layout + active widgets passed via URL query. Only the **control** window owns the
  engine (`useTelemetryBridge(source, { control })` → `start_telemetry`); the overlay only
  `subscribe_telemetry`s, so closing it never stops the main stream.
- In a plain browser (`nx serve desktop`) "Go Live" falls back to the in-app `LiveOverlay`
  preview, since a browser can't open OS windows.
- Not yet wired: dragging widgets directly on the live overlay (reposition via the Layout
  Editor for now); re-opening to pick up a changed layout (exit + re-arm).

## Layout

- `apps/desktop` — Tauri app: PITWALL React frontend (`src/`) + Rust backend (`src-tauri/`).
- `apps/web` — web dashboard on the synthetic feed (Tailwind v4).
- `libs/ui` (`@simracing/ui`) — PITWALL design system + widgets, plus a few generic
  presentational primitives. Keep it prop-driven (no store/Tauri access).
- `libs/core` (`@simracing/core`) — pure unit/format helpers and constants.
- `libs/telemetry` (`@simracing/telemetry`) — the telemetry contract (types, event names, mock).

## Commands

```bash
npx nx serve web                       # web dashboard (browser, mock data)
npx nx serve desktop                   # desktop frontend in a browser (mock fallback on macOS)
cd apps/desktop && npx tauri dev       # full Tauri app (mock source on macOS, real sims on Windows)
npx nx run-many -t build               # build everything
npx nx test <project>                  # vitest for a project (core, telemetry, ui, ...)
npx nx lint <project>                  # eslint
```

## Path aliases (in `tsconfig.base.json`)

- `@simracing/ui` → `libs/ui/src/index.ts`
- `@simracing/core` → `libs/core/src/index.ts`
- `@simracing/telemetry` → `libs/telemetry/src/index.ts`

## Rules of the road

- **Never run `npm install` / `npm add` / `nx add` concurrently**, and don't add packages
  unless asked — all dependencies are already installed. Treat the root `package.json`,
  `package-lock.json` and `nx.json` as off-limits unless the task is explicitly about them.
- The **telemetry contract** lives in `libs/telemetry/src/lib/types.ts` (TS) and is mirrored
  by `apps/desktop/src-tauri/src/telemetry/model.rs` (Rust, serde `camelCase`). If you
  change one side, change the other — the JSON keys must match byte-for-byte. Frames are
  streamed to the frontend over a `tauri::ipc::Channel` (the `StreamMsg` enum in `engine.rs`,
  externally-tagged `{ session } | { frame }`), **not** the global event system — events
  share the WebView2 message pump with input and freeze clicks at 60 Hz on Windows. The
  `events.ts` names/`overlay:state` event remain for window-state signalling only.
- **Windows / mock caveat:** iRacing and ACC telemetry only exist on Windows (the `simetry`
  dependency and `sims.rs` are `cfg(windows)`-gated). On macOS/Linux the app runs on the
  mock source (`generateMockFrame`), and `useTelemetryBridge` auto-falls-back to the mock
  generator when not inside the Tauri webview. Develop the UI on macOS; test real sims on
  Windows.
- Keep `@simracing/ui` presentational (prop-driven, no store/Tauri access). Put pure
  conversions/formatters in `@simracing/core`. For PITWALL UI, match the existing design:
  the `theme.css` tokens/classes + inline styles — **do not** add Tailwind to the desktop.
