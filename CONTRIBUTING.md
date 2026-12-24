# Contributing to PITWALL

Thank you for your interest in contributing to **PITWALL**! Whether you are
reporting a bug, refining a HUD widget, improving a sim connector, or updating
documentation, every contribution helps make simracing telemetry better and
more accessible.

By participating in this project, you agree to abide by our
[Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to contribute

- **Report bugs** using our [Bug Report template](https://github.com/RaceFrame/pitwall/issues/new?template=bug_report.yml).
- **Suggest features or widgets** using our [Feature Request template](https://github.com/RaceFrame/pitwall/issues/new?template=feature_request.yml).
- **Improve sim telemetry connectors** (Le Mans Ultimate `LMU_Data` shared memory, iRacing, ACC).
- **Build or polish UI widgets & analysis tools** in `@pitwall/ui` and `@pitwall/analysis`.
- **Improve documentation and accessibility** (see [`ACCESSIBILITY.md`](ACCESSIBILITY.md)).

> **Security issues:** Please do **not** report security vulnerabilities in a
> public issue. Follow [`SECURITY.md`](SECURITY.md) instead.

## Development setup

### Prerequisites

- **Node.js** 20+ (CI runs Node 22) and **npm**
- **Rust** (stable, `rustc >= 1.77.2`) — required only when working on the Tauri desktop backend (`apps/desktop/src-tauri`)
- [Tauri v2 platform prerequisites](https://v2.tauri.app/start/prerequisites/) (WebView2 on Windows, etc.)

> **Platform note:** Real simulator connectors (LMU `LMU_Data` shared memory,
> iRacing, and ACC via `simetry`) are Windows-only (`cfg(windows)`). On macOS,
> Linux, or in a plain browser, PITWALL automatically runs on its built-in
> synthetic telemetry feed so you can develop and test UI/analysis features away
> from a rig.

### Install dependencies

```bash
git clone https://github.com/RaceFrame/pitwall.git
cd pitwall
npm install
```

Avoid adding or upgrading dependencies in `package.json`, `package-lock.json`,
or `nx.json` unless your change explicitly requires it.

### Running locally

```bash
npx nx serve desktop               # desktop frontend in a browser (mock telemetry)
npx nx serve web                   # web analyzer & share viewer
npx nx serve landing               # landing page with live mock HUD widgets
cd apps/desktop && npx tauri dev   # full Tauri desktop app (real sims on Windows)
```

## Monorepo structure & architecture

See [`docs/architecture.md`](docs/architecture.md) for the full design overview.

```text
apps/
  desktop/    Tauri desktop app (React frontend + Rust backend in src-tauri/)
  web/        Web analyzer & share viewer (/analyze, /s/:id)
  landing/    Marketing site & live mock widget showcase
libs/
  analysis/   @pitwall/analysis  — Track Delta Heatmap, synced charts, 2D Ghost Replay, Stint Debrief
  ui/         @pitwall/ui        — PITWALL pure-CSS design system & HUD widgets
  core/       @pitwall/core      — pure helpers (unit conversions, formatters, constants)
  telemetry/  @pitwall/telemetry — telemetry wire contract & mock generator
```

### Important conventions

- **Keep `@pitwall/ui` presentational:** components in `libs/ui` must stay
  prop-driven with no store or Tauri IPC dependencies. Put pure calculations and
  formatters in `@pitwall/core`.
- **Match each app's styling system:** `apps/desktop` and `libs/ui` use the
  PITWALL pure-CSS design tokens (`libs/ui/src/pitwall/theme.css`); do not
  introduce Tailwind into the desktop app. (`apps/web` uses Tailwind v4.)
- **Keep the telemetry contract in sync:** `libs/telemetry/src/lib/types.ts`
  (TypeScript) and `apps/desktop/src-tauri/src/telemetry/model.rs` (Rust,
  `serde` `camelCase`) must match byte-for-byte. If you change one side, update
  the other in the same PR.
- **High-frequency telemetry transport:** live frames stream over a dedicated
  `tauri::ipc::Channel` (not global Tauri events) to keep WebView2 responsive at
  60 Hz on Windows.

## Testing & quality checks

Run the same checks that CI executes in [`.github/workflows/ci.yml`](.github/workflows/ci.yml):

```bash
# Frontend lint, typecheck, tests & builds
npx nx run-many -t lint
npx nx run-many -t typecheck
npx nx run-many -t test
npx nx run-many -t build

# Run a single target for one project (desktop, web, landing, analysis, core, telemetry, ui)
npx nx test ui
npx nx lint ui
npx nx typecheck ui
```

When modifying Rust code in `apps/desktop/src-tauri`:

```bash
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
cargo clippy --manifest-path apps/desktop/src-tauri/Cargo.toml --all-targets
```

> Note: `tauri::generate_context!()` expects `dist/apps/desktop` to exist at
> compile time. Run `npx nx build desktop` once (or create a stub
> `dist/apps/desktop/index.html`) before running standalone `cargo` commands.

## Submitting a pull request

1. **Discuss major changes first:** for large features or breaking changes, open
   an issue first so we can align on design and scope.
2. **Create a focused branch** from `main` (e.g. `feat/my-widget` or
   `fix/lmu-fuel-calc`). Keep PRs scoped to one logical change.
3. **Use Conventional Commits** for commit messages and PR titles, matching the
   repository history (e.g. `feat(ui): ...`, `fix(lmu): ...`,
   `perf(overlay): ...`, `docs: ...`).
4. **Include visual proof for UI/HUD changes:** attach screenshots or short
   recordings and note whether you tested on mock telemetry or live sim(s) on
   Windows.
5. **Fill out the PR template** and confirm all CI checks pass.

## License

By contributing to PITWALL, you agree that your contributions will be licensed
under the [MIT License](LICENSE).
