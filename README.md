# PITWALL

**Your pit wall, on your screen.** Free telemetry overlays for **iRacing**,
**Assetto Corsa Competizione**, and **Le Mans Ultimate** — transparent, always-on-top,
click-through HUD widgets that float over the running sim: pedal traces, tyre temps &
wear, fuel strategy, virtual energy & hybrid, electronics (TC/ABS/bias), and lap delta —
plus local post-session lap comparison.

[![Latest release](https://img.shields.io/github/v/release/RaceFrame/pitwall?color=00e5ff&label=download)](https://github.com/RaceFrame/pitwall/releases/latest)
![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11-0c0e13)

## Download

**[⬇ Download PITWALL for Windows](https://github.com/RaceFrame/pitwall/releases/latest/download/PITWALL-setup.exe)**
— or grab a specific version from the [releases page](https://github.com/RaceFrame/pitwall/releases).

> **SmartScreen note:** the installer isn't code-signed (yet), so Windows may show a
> "Windows protected your PC" screen. Click _More info_ → _Run anyway_. Every release is
> built transparently on GitHub Actions with published `SHA256SUMS.txt` checksums and
> verifiable GitHub build provenance attestations (`gh attestation verify`).

Quick start: run the per-user installer (no admin prompt) → pick your sim in the sidebar
(**Active Sim**) → arrange widgets in the **Layout Editor** → set your sim to
**borderless/windowed** → hit **Go Live**. **F8** toggles the overlay at any time, even
while the sim has focus.

> **Le Mans Ultimate setup:** enable **Settings → Gameplay → Enable Plugins** inside LMU.
> PITWALL reads LMU's native `LMU_Data` shared memory directly — no third-party DLL plugin
> required.

## What's new in v1.1.0

- **Native Le Mans Ultimate support** — direct Rust reader for LMU's built-in `LMU_Data`
  shared memory with witness-read coherence checks and automatic reconnection across all sims.
- **Endurance & Car widgets** — new **Energy & Hybrid** (Virtual Energy %, Battery SoC %,
  live deploy/regen kW) and **Electronics** (TC, TC Slip, TC Cut, ABS, Brake Bias %, Motor
  Map) widgets, plus per-corner tyre wear `%` in **Tyres**.
- **Local post-session Analysis** — non-blocking background lap recorder + new **Analysis**
  tab to compare any two laps (**Ref A** vs **Cmp B**) across synchronized distance charts
  (cumulative time delta, speed, pedals, steering, and LMU Virtual Energy / SoC).
- **Smoother & verifiable releases** — branded per-user NSIS installer, signed in-app
  auto-updates (`tauri-plugin-updater`), `SHA256SUMS.txt`, SLSA build provenance, MIT
  license, and [`PRIVACY.md`](PRIVACY.md).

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
  away from the rig (and the [landing page](https://pitwall-rho.vercel.app) runs the same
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
  web/            Web dashboard: review cards driven by the synthetic feed
  landing/        Marketing landing page (the PITWALL widgets running live on mock data)
libs/
  ui/             @pitwall/ui        — PITWALL design system + HUD widgets
  core/           @pitwall/core      — pure helpers: unit conversions, formatters, shared constants
  telemetry/      @pitwall/telemetry — the telemetry contract: TelemetryFrame / SessionFrame types, mock generator
```

The libraries are imported through TypeScript path aliases configured in
`tsconfig.base.json`:

| Alias                | Resolves to                   |
| -------------------- | ----------------------------- |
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
  overlay window strategy, and the roadmap.
- [`docs/releasing.md`](docs/releasing.md) — signed auto-updates, SHA-256 checksums, build
  provenance, and Windows SmartScreen code signing.
- [`PRIVACY.md`](PRIVACY.md) — privacy policy (local-only telemetry, no user tracking).
- [`CLAUDE.md`](CLAUDE.md) — quick reference for AI-assisted development sessions.

## License

MIT — see [`LICENSE`](LICENSE).

---

_PITWALL is a community project, not affiliated with iRacing.com Motorsport Simulations,
Kunos Simulazioni, or Studio 397._
