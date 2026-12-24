# PITWALL development guide

Edit this file for instructions shared by Codex and Claude Code. Keep `CLAUDE.md`
as a single import. See `README.md` for setup and `docs/architecture.md` for the
data flow. Check the implementation when older documentation differs.

## Workspace

Nx 22, npm, TypeScript 5.9, React 19, Vite 8, Zustand 5, Vitest 4, Tauri 2 and
Rust 2021. Run commands from the repository root unless stated otherwise.

- `apps/desktop` contains the React control window and overlay in `src/` and
  the Windows telemetry backend in `src-tauri/src/`.
- `apps/web` provides session import at `/analyze`, shared sessions at `/s/:id`
  and a demo dashboard at `/dashboard`. `apps/landing` is the public site.
- Use the aliases in `tsconfig.base.json`. Keep shared analysis in
  `@pitwall/analysis`, units and formatters in `@pitwall/core`, frame types and
  mock data in `@pitwall/telemetry`, and presentational widgets in `@pitwall/ui`.
  Keep Tauri and the app store out of the UI library.
- Never run `npm install`, `npm add` or `nx add` concurrently. Add packages
  only when requested. Leave the root `package.json`, `package-lock.json` and
  `nx.json` unchanged unless the task explicitly covers them.

## Desktop UI

- Follow the dark cockpit theme, cyan accent `#00e5ff`, Saira for labels and
  JetBrains Mono for numbers. Reuse tokens and classes in
  `libs/ui/src/pitwall/theme.css` and shell styles in `apps/desktop/src/styles.css`.
  Keep Tailwind out of the desktop app. The web app supports Tailwind v4.
- Start with `apps/desktop/src/pitwall/App.tsx` for navigation and sim selection,
  `screens.tsx` for Dashboard, Library and Settings, `editor.tsx` for layouts,
  profiles and previews, and `analysis.tsx` for recorded sessions and Race Center.
  Shared widgets, `WidgetFrame`, icons and `WIDGET_CATALOG` live in
  `libs/ui/src/pitwall/`.
- Browser previews use `generateMockFrame` on all platforms. Real LMU, iRacing
  and ACC connectors require Windows. Check `telemetry/sims.rs` for dispatch and
  the iRacing and ACC mappings through `simetry`. Keep synthetic data confined
  to demos, tests and previews.

## Le Mans Ultimate

Paths in this section are relative to `apps/desktop/src-tauri/src/telemetry/lmu/`.

- Reuse the native, read-only `LMU_Data` mapping in `reader.rs`. Legacy rFactor 2
  plugin mappings have a different layout. Never reconstruct structs from memory.
  Check replacements against the installed SDK and the fields PITWALL uses.
- Before changing `layout.rs`, compare `InternalsPlugin.hpp` and
  `SharedMemoryInterface.hpp` under the game's `Support/SharedMemoryInterface/`.
  Keep proprietary headers out of the repo. Compare MSVC x64 `sizeof`, `alignof`
  and `offsetof` with Rust sizes, alignments, array strides and field offsets.
  Update compile-time assertions and tests alongside changed fields.
- Internal telemetry and scoring records use 4-byte packing. Verify outer structs
  separately. In the SDK checked in December 2026, the Rust view covers 324,820
  bytes and the C++ object includes four more bytes of trailing padding. Keep
  raw flags as bytes, avoid unaligned references and validate counts and indices.
- The reader checks clocks and vehicle metadata before and after each copy.
  When changing synchronization, review the SDK's Hold/Data events and shared
  lock. Distinguish an inconsistent read from a confirmed return to the menu.
  Exercise garage transitions, reconnects and concurrent updates.
- Check shared memory first. It already supplies scoring rows, TC, ABS and motor
  map. For a missing field, verify the local WebUI endpoint on the target game
  version before adding HTTP. Check the configured loopback address and port
  (typically `127.0.0.1:6397`). Keep requests outside the polling loop, bound
  timeouts, cache slow data and keep the HUD usable when the WebUI is offline.

## Tauri 2 and overlay

- Use Tauri v2 APIs and plugins. Check plugin registration in `lib.rs` and
  window permissions in `apps/desktop/src-tauri/capabilities/default.json` for
  the `main` and `overlay` labels.
- In `overlay.rs`, preserve `.transparent(true)`, `.decorations(false)` and
  `.always_on_top(true)`. Enable `set_ignore_cursor_events(true)` before expanding
  to monitor bounds. Close the window if click-through fails. Test with the game
  in borderless or windowed mode. F8 toggles visibility.
- The main window owns `start_telemetry` and `stop_telemetry`. The separate
  `?overlay=1` window only calls `subscribe_telemetry`. Closing it must leave the
  main stream running. `OverlayWindow.tsx` handles standby, garage and driving.
  Initial layout and active widgets arrive via URL parameters. The Layout Editor
  pushes changes through `overlay:layout`. Browser Go Live uses `LiveOverlay`.

## Telemetry and performance

- Keep `libs/telemetry/src/lib/types.ts` and
  `apps/desktop/src-tauri/src/telemetry/model.rs` in sync. Match serde camelCase
  keys, optional fields and units, including `lapDistPct`, `fuelPerLapL`,
  `trackTempC` and `airTempC`. Check serialization on both sides.
- Stream `{ status } | { session } | { frame }` via `tauri::ipc::Channel`.
  Match `StreamMsg` in `engine.rs` with `store/useTelemetryBridge.ts`. Reserve
  global events for occasional changes such as overlay state and layout.
- `storeTelemetryFeed` and `toSimState` adapt Zustand data for `TelemetryProvider`
  in `app/app.tsx`. Use `useTelemetry(fps)` for React widgets and the feed for
  high-rate drawing. Avoid rerendering the app shell on every frame.
- The engine currently targets 60 Hz on track. Measure payload size, frame times
  and input latency with both windows open and a large grid before changing rates.
  Prefer updating slow data on change and coalescing redundant UI frames. Keep
  pedals and radar responsive, preserve session and lap transitions, and supply
  initial state to new subscribers. Keep recording independent of UI throttling.

## Checks

```sh
npx nx serve desktop                  # browser preview with mock telemetry
npx nx serve web
npx nx serve landing
npx nx test desktop                   # substitute the affected project
npx nx lint desktop
npx nx typecheck desktop
npx nx run-many -t lint typecheck test build   # what CI runs for the frontend
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
cargo clippy --manifest-path apps/desktop/src-tauri/Cargo.toml --all-targets
```

For the full desktop app, run `npx tauri dev` from `apps/desktop`. For a live
LMU check on Windows, load a car in a session and run the following from the root.

```sh
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml live_lmu_widget_channels -- --ignored --nocapture
```

Report which checks ran and distinguish mock results from live simulator tests.
