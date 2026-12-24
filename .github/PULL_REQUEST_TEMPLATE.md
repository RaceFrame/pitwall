## Summary

<!-- Explain what this PR changes and why. -->

Closes #

## Scope

- [ ] `apps/desktop` (React frontend)
- [ ] `apps/desktop/src-tauri` (Rust backend / sim connectors / overlay)
- [ ] `apps/web` (web analyzer & share viewer)
- [ ] `apps/landing` (landing page)
- [ ] `libs/*` (`analysis`, `ui`, `core`, `telemetry`)
- [ ] Docs / CI / community files

## Testing

<!-- Describe how you verified this change (mock telemetry vs live sim on Windows). -->

- [ ] `npx nx run-many -t lint typecheck`
- [ ] `npx nx run-many -t test`
- [ ] `npx nx run-many -t build`
- [ ] `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml` (if Rust changed)
- [ ] `cargo clippy --manifest-path apps/desktop/src-tauri/Cargo.toml --all-targets` (if Rust changed)
- [ ] Verified in-sim on Windows (specify sim(s): LMU / iRacing / ACC) or mock feed

## Screenshots / recordings

<!-- For UI, HUD overlay, or analysis chart changes, attach before/after screenshots or a short clip. -->

## Checklist

- [ ] I followed the guidelines in [CONTRIBUTING.md](https://github.com/RaceFrame/pitwall/blob/main/CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](https://github.com/RaceFrame/pitwall/blob/main/CODE_OF_CONDUCT.md)
- [ ] If the telemetry contract changed, `libs/telemetry/src/lib/types.ts` and `apps/desktop/src-tauri/src/telemetry/model.rs` are updated in lockstep
- [ ] No unintended changes to `package.json`, `package-lock.json`, or `nx.json`
- [ ] No credentials, secrets, or personal data included
