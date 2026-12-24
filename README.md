# PITWALL

**Your pit wall, on your screen.** Free telemetry overlays and post-session lap analysis built for **Le Mans Ultimate**. Transparent, always-on-top, click-through HUD widgets float over the sim, paired with local telemetry traces and a top-down 2D Ghost Replay. iRacing and Assetto Corsa Competizione connect with a basic set of channels only — see [Sim support](#sim-support).

[![Latest release](https://img.shields.io/github/v/release/RaceFrame/pitwall?color=00e5ff&label=download)](https://github.com/RaceFrame/pitwall/releases/latest)
![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11-0c0e13)

## Download

**[⬇ Download PITWALL for Windows](https://github.com/RaceFrame/pitwall/releases/latest/download/PITWALL-setup.exe)**
— or grab a specific version from the [releases page](https://github.com/RaceFrame/pitwall/releases).

> **Windows compatibility** — The installer and app do not yet have a Windows code
> signature. SmartScreen may show a warning. On Windows 11, Smart App Control can
> block installation or prevent the installed app from starting. Keep Windows
> protections enabled. You can [verify the build](SECURITY.md#verifying-releases)
> or [try the widgets in your browser](https://pitwalloverlay.com/).

Quick start: run the per-user installer (no admin prompt) → pick your sim in the sidebar
(**Active Sim**) → arrange widgets in the **Layout Editor** → set your sim to
**borderless/windowed** → hit **Go Live**. **F8** toggles the overlay at any time, even
while the sim has focus.

> **Le Mans Ultimate setup:** enable **Settings → Gameplay → Enable Plugins** inside LMU.
> PITWALL reads LMU's native `LMU_Data` shared memory directly — no third-party DLL plugin
> required.

## Highlights

- **Built for Le Mans Ultimate (zero DLL plugins)** — direct Rust reader for LMU's native
  `LMU_Data` shared memory with witness-read coherence checks and automatic reconnection
  when the game restarts.
- **13 frameless Pro HUD widgets** — 60 fps **Pro Inputs & RPM** with Ghost Look-Ahead,
  **Brake Coach**, **360° Proximity Radar**, **Multiclass Relative** & **Live Standings**
  (HYP / LMP2 / GT3), **Live Track Map**, **Tyres, Brakes & Damage**, **Weather & Flags**,
  **LMU Track Limits & Lift-and-Coast**, **Fuel Calc**, **Energy & Hybrid** (Virtual Energy
  % + Battery SoC / regen kW), and **Electronics** (TC / ABS / Bias / Motor Map).
- **1-click LMU presets & multi-monitor support** — load `LMU Sprint`, `LMU Endurance`, or
  `Quali / Hotlap` in one click, customize per-widget scale/opacity, and pin the live
  overlay to any display on multi-monitor or triple-screen rigs.
- **Pre-Race Fuel & Virtual Energy briefing** — auto-calibrates lap time, fuel/lap, and
  LMU Virtual Energy/lap from your locally recorded stints right in the pit garage.
- **Post-session Analysis & Top-Down 2D Ghost Replay** — non-blocking background lap
  recorder powering a Track Delta Heatmap, synchronized multi-channel charts, and a
  heading-up **2D Ghost Replay** with automatic corner segmentation (`T1..Tn`).
- **Offline-first & verifiable releases** — no account required, branded per-user NSIS
  installer, signed in-app auto-updates (`tauri-plugin-updater`), `SHA256SUMS.txt`, SLSA
  build provenance, MIT license, and [`PRIVACY.md`](PRIVACY.md).

## Sim support

PITWALL is developed for **Le Mans Ultimate** first. All 13 widgets, track maps, the 2D
Ghost Replay, AI reference laps and the setup tools target LMU, and that is where new work
goes.

The **iRacing** and **ACC** connectors (via [`simetry`](https://crates.io/crates/simetry))
still ship as they are. They map the basic car channels only:

| Data from the sim                                       | LMU | iRacing | ACC |
| ------------------------------------------------------- | :-: | :-----: | :-: |
| Pedals, steering, RPM, gear, speed                      | ✅  |   ✅    | ✅  |
| Lap times, delta to best, position                      | ✅  |   ✅    | ✅  |
| Fuel level and burn per lap                             | ✅  |   ✅    | ✅  |
| Tyre temperatures and pressures                         | ✅  |   ✅    | ✅  |
| Tyre wear, brake temperatures, damage                   | ✅  |    —    |  —  |
| Other cars (Relative, Standings, Track Map, Radar)      | ✅  |    —    |  —  |
| Weather and flags                                       | ✅  |    —    |  —  |
| Electronics, hybrid energy, track limits                | ✅  |    —    |  —  |
| World position (track map and Ghost Replay in Analysis) | ✅  |    —    |  —  |

Widgets that depend on a missing row have no data on iRacing and ACC.

## How it works

- **Go Live** opens a separate transparent, borderless, always-on-top, **click-through**
  window that floats over the game — it never steals your mouse.
- Telemetry is read natively in Rust (direct Windows shared memory for **Le Mans Ultimate**
  `LMU_Data`, and [`simetry`](https://crates.io/crates/simetry) for **iRacing** and
  **ACC**), streamed over a dedicated Tauri IPC channel at 60 Hz with automatic
  reconnection.
- Completed laps are recorded locally in the background (non-blocking) for the built-in
  **Analysis** lap-comparison view.
- Layouts are arranged on a virtual canvas in the **Layout Editor** and saved as
  per-discipline **profiles**.
- A built-in **synthetic feed** powers everything off-Windows, so layouts can be designed
  away from the rig (and the [landing page](https://pitwalloverlay.com) runs the same
  widgets live in the browser).

## Stack

| Layer          | Technology                                                                       |
| -------------- | -------------------------------------------------------------------------------- |
| Monorepo       | [Nx](https://nx.dev) 22 + npm                                                    |
| Language       | TypeScript 5.9 (frontend) / Rust 2021 (desktop backend)                          |
| Frontend       | React 19 + [Vite](https://vite.dev) 8                                            |
| Desktop shell  | [Tauri](https://v2.tauri.app) 2 (Rust) + `tauri-plugin-updater`                  |
| Sim connectors | Native `LMU_Data` shared memory (LMU) · [`simetry`](https://crates.io/crates/simetry) (iRacing / ACC) |
| State          | [zustand](https://zustand.docs.pmnd.rs) 5                                        |
| Styling        | PITWALL design tokens (pure CSS, `libs/ui`); Tailwind v4 in `apps/web`           |
| Tests & CI     | [Vitest](https://vitest.dev) 4 · `cargo test` / `clippy` (GitHub Actions)        |

## Monorepo layout

```
apps/
  desktop/        Tauri desktop app: PITWALL frontend (React) + Rust backend (src-tauri)
  web/            Web analyzer & share viewer (/analyze drag & drop, /s/:id)
  landing/        Marketing landing page (the PITWALL widgets running live on mock data)
libs/
  analysis/       @pitwall/analysis  — shared Track Delta Heatmap, synced charts & 2D Ghost Replay
  ui/             @pitwall/ui        — PITWALL design system + 13 HUD widgets
  core/           @pitwall/core      — pure helpers: unit conversions, formatters, shared constants
  telemetry/      @pitwall/telemetry — the telemetry contract: TelemetryFrame / SessionFrame types, mock generator
```

The libraries are imported through TypeScript path aliases configured in
`tsconfig.base.json`:

| Alias                | Resolves to                   |
| -------------------- | ----------------------------- |
| `@pitwall/analysis`  | `libs/analysis/src/index.ts`  |
| `@pitwall/ui`        | `libs/ui/src/index.ts`        |
| `@pitwall/core`      | `libs/core/src/index.ts`      |
| `@pitwall/telemetry` | `libs/telemetry/src/index.ts` |

## Developing

### Prerequisites

- **Node.js** 20+ and npm (the repo pins Nx 22)
- **Rust** (stable, `rustc` >= 1.77.2) — only needed to build/run the full desktop app
- Tauri's platform prerequisites — see the
  [Tauri v2 prerequisites guide](https://v2.tauri.app/start/prerequisites/)
- The `@tauri-apps/cli` is already installed as a dev dependency; run it via `npx tauri`

### Install

```bash
npm install
```

> Dependencies are already declared in the root `package.json`. Run `npm install` once;
> do **not** add packages with `npm add` / `nx add` unless you intend to change the lockfile.

### Run things

```bash
npx nx serve landing                   # landing page (browser)
npx nx serve web                       # web dashboard (browser, mock data)
npx nx serve desktop                   # desktop frontend in a browser (mock fallback)
cd apps/desktop && npx tauri dev       # full Tauri app (mock on macOS, real sims on Windows)
npx nx run-many -t build               # build everything
npx nx test <project>                  # vitest for a project (core, telemetry, ui, ...)
```

### Releases

Releases are built by CI: pushing a tag `v*` triggers
[`release.yml`](.github/workflows/release.yml), which builds the per-user NSIS installer
on a Windows runner (version synced from the tag), signs updater artifacts (`latest.json`
+ `.sig`), generates `SHA256SUMS.txt` and a GitHub build provenance attestation, and
attaches everything (plus the stable `PITWALL-setup.exe` alias) to a draft GitHub release.
See [`docs/releasing.md`](docs/releasing.md) for signing details.

## Further reading

- [`docs/architecture.md`](docs/architecture.md) — data flow, the telemetry contract, the
  overlay window strategy.
- [`docs/releasing.md`](docs/releasing.md) — signed auto-updates, SHA-256 checksums, build
  provenance, and Windows SmartScreen code signing.
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — how to set up locally, run checks, and open a PR.
- [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) — community standards and reporting guidelines.
- [`SECURITY.md`](SECURITY.md) — supported versions, private vulnerability reporting, and release verification.
- [`ACCESSIBILITY.md`](ACCESSIBILITY.md) — accessibility commitment, known limitations, and feedback.
- [`PRIVACY.md`](PRIVACY.md) — privacy policy (local recording and optional sharing).
- [`AGENTS.md`](AGENTS.md) — shared development instructions for Codex and Claude Code.

## License

MIT — see [`LICENSE`](LICENSE).

---

_PITWALL is a community project, not affiliated with iRacing.com Motorsport Simulations,
Kunos Simulazioni, or Studio 397._
