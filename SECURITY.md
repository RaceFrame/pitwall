# Security Policy

## Supported Versions

Security updates are provided for the latest released version of PITWALL. Older
releases do not receive backports — please update via the in-app updater or
download the latest installer from
[GitHub Releases](https://github.com/RaceFrame/pitwall/releases/latest).

| Version | Supported |
| ------- | --------- |
| Latest `1.x` release | :white_check_mark: |
| Older `1.x` releases | :x: |

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues,
pull requests, or discussions.**

Instead, please use GitHub's **Private Vulnerability Reporting**:

- Open a private report at
  **[github.com/RaceFrame/pitwall/security/advisories/new](https://github.com/RaceFrame/pitwall/security/advisories/new)**
  (or go to the repository **Security** tab → **Advisories** → **Report a vulnerability**).

### What to include

To help us reproduce and resolve the issue quickly, please include:

- The affected component (desktop Tauri app, Rust shared-memory reader,
  auto-updater, web analyzer `/analyze` or `/s/:id`, landing site, or CI/release
  workflow)
- Affected PITWALL version and operating system
- Clear reproduction steps or a minimal proof of concept
- Your assessment of the potential impact

### What to expect

- We aim to acknowledge new reports within **72 hours** (best-effort response
  for a community-maintained project).
- We will coordinate with you on a fix and disclosure timeline before publishing
  advisory details.
- With your permission, we are happy to credit you in the security advisory and
  release notes.

## Scope

Examples of issues that are **in scope**:

- Tauri IPC / command authorization or capability escapes (`apps/desktop/src-tauri/capabilities/`)
- Content Security Policy (CSP) bypasses or XSS in the desktop WebView, web
  analyzer (`apps/web`), or landing page (`apps/landing`)
- Memory safety or denial-of-service issues in Rust shared-memory / telemetry
  readers (`LMU_Data`, `simetry`) or local file parsers
- Auto-updater verification or supply-chain issues (`tauri-plugin-updater`,
  release workflows)
- Privacy or credential leaks affecting optional sharing or opt-in community
  contributions (see [`PRIVACY.md`](PRIVACY.md))

Examples of issues that are **out of scope**:

- Windows SmartScreen warnings on unsigned open-source installers (documented in
  [`README.md`](README.md) and [`docs/releasing.md`](docs/releasing.md))
- Bugs or vulnerabilities inside third-party racing simulators themselves

## Verifying Releases

Every PITWALL release is built transparently via GitHub Actions
([`.github/workflows/release.yml`](.github/workflows/release.yml)) and ships
with:

1. **SHA-256 checksums** (`SHA256SUMS.txt` attached to each GitHub Release)
2. **GitHub Build Provenance attestations**, verifiable with the GitHub CLI:
   ```bash
   gh attestation verify PITWALL-setup.exe --repo RaceFrame/pitwall
   ```
3. **Signed in-app auto-updates** (Ed25519 signature verification via
   `tauri-plugin-updater` when updater keys are configured)

For details on local telemetry storage, optional link sharing, and network
requests, see [`PRIVACY.md`](PRIVACY.md).
