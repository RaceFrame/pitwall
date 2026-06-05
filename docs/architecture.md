# Architecture

This document describes how telemetry flows from a sim (or the mock source) to the
on-screen widgets, the wire contract shared between Rust and TypeScript, the overlay
window strategy, where the UI library plugs in, and the roadmap.

## Data flow

### Desktop (Tauri)

On the desktop, the Rust core owns a `TelemetryEngine`. The frontend asks it to start
streaming a source; the engine connects, emits one `session` event, then re-emits a
`telemetry` frame on every tick at a target **60 Hz**. The frontend listens for those
Tauri events and pushes each payload into the zustand store, from which widgets read via
selectors.

```mermaid
flowchart LR
    sim["iRacing / ACC<br/>(Windows, via simetry)"] --> src
    mock["MockSource<br/>(any platform)"] --> src
    src["TelemetrySource trait<br/>next_frame() / session()"] --> engine
    engine["TelemetryEngine<br/>poll loop @ ~60 Hz"] -->|emit 'telemetry' / 'session'| events["Tauri events"]
    events -->|listen&lt;TelemetryFrame&gt;| bridge["useTelemetryBridge"]
    bridge --> store["zustand store<br/>(useTelemetryStore)"]
    store -->|selectors| widgets["React widgets<br/>(HudOverlay + @simracing/ui)"]
```

Key files:

- `apps/desktop/src-tauri/src/telemetry/mod.rs` — the `TelemetrySource` trait and `Error` type.
- `apps/desktop/src-tauri/src/telemetry/engine.rs` — the poll loop, the `start_telemetry` /
  `stop_telemetry` Tauri commands, and the `"telemetry"` / `"session"` event names.
- `apps/desktop/src-tauri/src/telemetry/mock.rs` — the always-available `MockSource`.
- `apps/desktop/src-tauri/src/telemetry/sims.rs` — the Windows-only iRacing and ACC sources.
- `apps/desktop/src/store/useTelemetryBridge.ts` — subscribes to the events (or the
  browser mock) and feeds the store.
- `apps/desktop/src/store/telemetry.ts` — the zustand store and selectors.
- `apps/desktop/src/app/HudOverlay.tsx` — the HUD composition.

The engine is source-aware: calling `start_telemetry` with the same source while it is
already running is a no-op; calling with a different source tears down the old poll task
and starts a new one. Each source connects, emits its `session` once, then loops with a
`tokio` interval set to `MissedTickBehavior::Skip` so a slow frame never causes a burst.

### Web dashboard

The web app has no Rust backend. It synthesises frames directly in the browser and pushes
them into the dashboard. The data seam (`useMockTelemetry`) is intentionally the single
place a real backend would later plug in.

```mermaid
flowchart LR
    gen["generateMockFrame(t)<br/>@simracing/telemetry"] -->|requestAnimationFrame ~60 Hz| hook["useMockTelemetry"]
    hook --> dash["DashboardPage"]
    dash --> cards["HudCard / TyreCard / LapTimesCard / SessionHistoryCard"]
    cards --> ui["@simracing/ui widgets"]
```

Both apps consume the **same** `generateMockFrame` generator from `@simracing/telemetry`,
so the mock car behaves identically in the overlay and the dashboard.

### Mock fallback inside the desktop frontend

`useTelemetryBridge` checks for `__TAURI_INTERNALS__` on `window`. Inside the Tauri webview
it wires the real Tauri events; in a plain browser (`nx serve desktop` on macOS) it runs
`generateMockFrame` on a `setInterval` at `DEFAULT_TELEMETRY_HZ`. That is why the overlay
shows live-looking data during macOS development without any sim or native shell.

## The telemetry contract

`libs/telemetry/src/lib/types.ts` is the **single source of truth** for the TypeScript
shape of telemetry data. The Rust structs in
`apps/desktop/src-tauri/src/telemetry/model.rs` mirror it exactly, serialised with serde
`rename_all = "camelCase"`, so the emitted JSON keys match the TS field names
byte-for-byte — including the nested `lap` and `tyres` objects.

Two payloads cross the boundary:

- **`TelemetryFrame`** — emitted on the `"telemetry"` channel every tick. Carries
  `source`, `timestamp` (epoch ms), `speedMs` (m/s), `rpm`, `gear`
  (`-1` = reverse, `0` = neutral, `1..n` = forward), `throttle` / `brake` / `clutch`
  (`0..1`), `steeringAngle` (radians, negative = left), `fuelLiters`, a `lap` block
  (`current`, `lastMs`, `bestMs`, `currentMs`, `deltaMs` — times in ms, nullable when
  unset), `position`, and `tyres` (`tempC` and `pressureKpa`, each a
  `[FL, FR, RL, RR]` 4-tuple).
- **`SessionFrame`** — emitted once on the `"session"` channel on connect. Carries
  `source`, `trackName`, `carName`, `sessionType`
  (`practice` / `qualifying` / `race` / `unknown`) and `totalLaps` (nullable for timed
  sessions).

The channel names themselves are also shared: `TELEMETRY_EVENT` / `SESSION_EVENT` in
`libs/telemetry/src/lib/events.ts` match `EVENT_TELEMETRY` / `EVENT_SESSION` in
`engine.rs`. The `TelemetryEventPayload` map lets listeners type Tauri's `listen<…>` calls
against the right payload.

### Unit normalisation in the Rust connectors

The connectors normalise sim-specific quirks so the contract stays clean:

- **iRacing** reports steering positive = left, so the source negates it to match the
  contract's positive = right; lap times of `0` are treated as "unset" (`null`).
- **ACC** reports speed in km/h (converted to m/s), tyre pressure in psi (converted to
  kPa), steering normalised `-1..1` (scaled to ~0.45 rad), and encodes gears offset by one
  (re-mapped to `-1` / `0` / `1..n`); sentinel lap times become `null`.

Display-side conversions (m/s → km/h → mph, ms → `M:SS.mmm`, gear labels, percent/fuel
formatting) live in `@simracing/core` (`libs/core/src/lib/units.ts` and `format.ts`) and
are pure and shared by both apps.

## Overlay window strategy

RaceLab-style overlays are managed in `apps/desktop/src-tauri/src/overlay.rs`. Each overlay
is a webview window created with:

- `transparent(true)` + `decorations(false)` + `shadow(false)` — a chromeless, see-through
  surface that floats over the sim. (macOS transparency requires the
  `macos-private-api` Tauri feature, enabled in `Cargo.toml` and `tauri.conf.json`.)
- `always_on_top(true)` + `skip_taskbar(true)` — stays above the (fullscreen) sim and out
  of the taskbar.
- `resizable(true)` with an initial size/position — each widget is independently placed.

The `open_overlay` command spawns a new overlay window for a given frontend route, and
`set_click_through` toggles `set_ignore_cursor_events`: when **locked**, clicks pass
through to the game underneath; when **unlocked**, the overlay captures input so the user
can drag and resize it. This is the multi-window foundation for laying out several
independent RaceLab-style widgets. The HUD frontend itself uses `pointer-events-none` on
the backdrop and `pointer-events-auto` on the card so only the widget is interactive.

## Where the Claude-designed UI plugs in

`@simracing/ui` (`libs/ui`) is a **presentational-only** widget kit — no data fetching, no
store access, no positioning logic. It exports:

- `Widget` — the rounded, semi-transparent dark card shell every overlay sits in.
- `Gauge` — a 270° SVG arc gauge for a bounded scalar (RPM, speed).
- `BarMeter` — a horizontal bar for a `0..1` channel (throttle, brake).
- `ValueReadout` — a large value + unit + label readout (speed, gear).
- `TyreTempGrid` — a 2×2 tyre temperature grid, colour-coded against an optimal window.

Because these components take plain props and never touch the store, the exact same
composition is reused by the desktop `HudOverlay` and the web dashboard cards
(`HudCard`, `TyreCard`, `LapTimesCard`, `SessionHistoryCard`). New Claude-designed widgets
belong here: build them prop-driven against the `@simracing/telemetry` types and styled
with the existing Tailwind v4 conventions, then compose them in an app.

## Roadmap

- **Real sim connectors** — broaden coverage beyond iRacing and ACC (e.g. rFactor 2, AC,
  Le Mans Ultimate) behind the same `TelemetrySource` trait; populate `totalLaps` and
  richer session metadata.
- **`apps/api` (NestJS backend)** — persist sessions, stints and lap logs. The web
  dashboard's `useMockTelemetry` seam and the `SessionHistoryCard` placeholder are already
  shaped for this: swap the synthetic feed for a WebSocket / REST source without touching
  the consuming components.
- **More widgets** — relative/standings, fuel calculator, delta bar, inputs trace, tyre
  wear and damage — added to `@simracing/ui` and composed into both apps.
- **Multi-overlay layout & persistence** — a configurable set of independently positioned
  overlay windows via `open_overlay` / `set_click_through`, with saved layouts.
