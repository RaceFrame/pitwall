# PITWALL

**Your pit wall, on your screen.** Free telemetry overlays for **iRacing** and
**Assetto Corsa Competizione** — transparent, always-on-top, click-through HUD widgets
that float over the running sim: pedal traces, tyre temps, fuel strategy, lap delta,
track map and relative.

[![Latest release](https://img.shields.io/github/v/release/RaceFrame/pit-wall?color=00e5ff&label=download)](https://github.com/RaceFrame/pit-wall/releases/latest)
![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11-0c0e13)

## Download

**[⬇ Download PITWALL for Windows](https://github.com/RaceFrame/pit-wall/releases/latest/download/PITWALL-setup.exe)**
— or grab a specific version from the [releases page](https://github.com/RaceFrame/pit-wall/releases).

> **SmartScreen note:** the installer isn't code-signed (yet), so Windows may show a
> "Windows protected your PC" screen. Click *More info* → *Run anyway*. The entire
> source code is public in this repo, so you can audit exactly what runs on your machine.

Quick start: install → pick your sim in the title bar → arrange widgets in the Layout
Editor → set your sim to **borderless/windowed** → hit **Go Live**. **F8** toggles the
overlay at any time, even while the sim has focus.

## How it works

- **Go Live** opens a separate transparent, borderless, always-on-top, **click-through**
  window that floats over the game — it never steals your mouse.
- Telemetry is read natively in Rust (via the
  [`simetry`](https://crates.io/crates/simetry) crate) and streamed to the UI over a
  dedicated IPC channel, without touching your frame times.
- Layouts are arranged on a virtual canvas in the **Layout Editor** and saved as
  per-discipline **profiles**.
- A built-in **synthetic feed** powers everything off-Windows, so layouts can be designed
  away from the rig (and the [landing page](https://pit-wall.vercel.app) runs the same
  widgets live in the browser).

## Stack

| Layer            | Technology                                                       |
| ---------------- | ---------------------------------------------------------------- |
| Monorepo         | [Nx](https://nx.dev) 22 + npm                                    |
| Language         | TypeScript 5.9 (frontend) / Rust 2021 (desktop backend)          |
| Frontend         | React 19 + [Vite](https://vite.dev) 8                            |
| Desktop shell    | [Tauri](https://v2.tauri.app) 2 (Rust)                           |
| Sim connectors   | [`simetry`](https://crates.io/crates/simetry) (iRacing / ACC)    |
| State            | [zustand](https://zustand.docs.pmnd.rs) 5                        |
| Styling          | PITWALL design tokens (pure CSS, `libs/ui`); Tailwind v4 in `apps/web` |
| Tests            | [Vitest](https://vitest.dev) 4                                   |

## Monorepo layout

```
apps/
  desktop/        Tauri desktop app: PITWALL frontend (React) + Rust backend (src-tauri)
  web/            Web dashboard: review cards driven by the synthetic feed
  landing/        Marketing landing page (the PITWALL widgets running live on mock data)
libs/
  ui/             @simracing/ui        — PITWALL design system + HUD widgets
  core/           @simracing/core      — pure helpers: unit conversions, formatters, shared constants
  telemetry/      @simracing/telemetry — the telemetry contract: TelemetryFrame / SessionFrame types, mock generator
```

The libraries are imported through TypeScript path aliases configured in
`tsconfig.base.json`:

| Alias                  | Resolves to                   |
| ---------------------- | ----------------------------- |
| `@simracing/ui`        | `libs/ui/src/index.ts`        |
| `@simracing/core`      | `libs/core/src/index.ts`      |
| `@simracing/telemetry` | `libs/telemetry/src/index.ts` |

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

### The macOS caveat

iRacing and ACC expose telemetry only on **Windows** — iRacing through its SDK
(memory-mapped file + Win32 events) and ACC through shared memory. The `simetry`
dependency is therefore gated to Windows in `Cargo.toml`, and the real-sim source code is
compiled only on that target.

On **macOS** (and Linux), the desktop app and the web dashboard run on the deterministic
**mock telemetry source** (`generateMockFrame`), which fakes a car lapping a circuit. This
lets you build and iterate on the entire UI on a Mac; point it at a real sim by running the
packaged app on a Windows machine.

### Releases

Releases are built by CI: pushing a tag `v*` triggers
[`release.yml`](.github/workflows/release.yml), which builds the NSIS installer on a
Windows runner (the installer version is synced from the tag) and attaches it to a draft
GitHub release — including a stable-named `PITWALL-setup.exe` alias so the
`releases/latest` download link never changes.

## Further reading

- [`docs/architecture.md`](docs/architecture.md) — data flow, the telemetry contract, the
  overlay window strategy, and the roadmap.
- [`CLAUDE.md`](CLAUDE.md) — quick reference for AI-assisted development sessions.

## License

No license yet — the source is public so you can read and audit it, but all rights are
reserved for now. If you'd like to use the code beyond that, open an issue.

---

*PITWALL is a community project, not affiliated with iRacing.com Motorsport Simulations
or Kunos Simulazioni.*
