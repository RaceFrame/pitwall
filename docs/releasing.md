# Releasing, Auto-Updates & Windows Code Signing

PITWALL builds and publishes Windows releases via [`.github/workflows/release.yml`](../.github/workflows/release.yml) whenever you push a `v*` tag (e.g. `v1.1.0`).

Every release automatically includes:
- Versioned NSIS installer (`PITWALL_<version>_x64-setup.exe`) + stable `PITWALL-setup.exe` alias
- `SHA256SUMS.txt` checksums
- GitHub Build Provenance attestation (`actions/attest-build-provenance@v2`)

---

## 1. Enable Signed Auto-Updates (one-time, ~2 minutes)

The desktop app already ships with `tauri-plugin-updater` wired into Rust (`apps/desktop/src-tauri/src/updater.rs`) and an in-app **Update** button in the top bar.

To activate signed updates in CI:

1. **Generate an Ed25519 signing keypair** locally (never commit the private key):
   ```bash
   npx tauri signer generate -w ~/.tauri/pitwall.key
   ```
   This outputs a private key file (`~/.tauri/pitwall.key`) and a public key (`~/.tauri/pitwall.key.pub`).

2. **Add the secrets in GitHub** (*Settings → Secrets and variables → Actions → Repository secrets*):
   - `TAURI_SIGNING_PRIVATE_KEY`: full contents of `~/.tauri/pitwall.key`
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: the password you chose (leave unset if empty)
   - `PITWALL_UPDATER_PUBKEY`: full single-line contents of `~/.tauri/pitwall.key.pub`

3. **Push a release tag** (`git tag v1.1.0 && git push origin v1.1.0`).
   `release.yml` detects `TAURI_SIGNING_PRIVATE_KEY` + `PITWALL_UPDATER_PUBKEY`, automatically enables `createUpdaterArtifacts: true`, embeds the public key into the binary, signs the installer, and publishes `latest.json` + `.sig` to the GitHub Release.

---

## 2. Eliminate Windows SmartScreen Warnings (Code Signing)

PITWALL is licensed under **MIT**, which qualifies for free open-source Windows Authenticode signing — or instant low-cost signing via Azure:

### Option A — SignPath Foundation (Free for MIT Open-Source)
1. Apply for a free open-source project at https://signpath.org/ (requires MIT/OSI license — already in `LICENSE` — and GitHub Actions builds).
2. Once approved, add `SIGNPATH_API_TOKEN`, `SIGNPATH_ORGANIZATION_ID`, and `SIGNPATH_PROJECT_SLUG` to GitHub Secrets and add `signpath/github-action-submit-signing-request@v1` to `release.yml`.

### Option B — Azure Trusted Signing (~$9.99/month, immediate SmartScreen reputation)
1. Create an **Azure Trusted Signing** account and a **Public Trust** certificate profile in Azure Portal (requires identity validation).
2. Add the following GitHub Secrets:
   - `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`
   - `AZURE_SIGNING_ENDPOINT` (e.g. `https://eus.codesigning.azure.net`)
   - `AZURE_SIGNING_ACCOUNT`
   - `AZURE_SIGNING_CERT_PROFILE`
3. Configure `bundle.windows.signCommand` in `tauri.conf.json` (or invoke `azure/trusted-signing-action`) so both `pitwall.exe` and the NSIS installer are signed before updater `.sig` generation.
