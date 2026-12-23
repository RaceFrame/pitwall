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

## 2. Windows code signing

The Tauri signature authenticates updates. Windows evaluates the installer and each
installed binary separately. [Smart App Control](https://learn.microsoft.com/en-us/windows/apps/develop/smart-app-control/test-your-app-with-smart-app-control)
can block an unsigned app even after installation succeeds. Keep the compatibility
notice in the release notes while publishing unsigned Windows builds.

For direct downloads, sign `app.exe` and the NSIS uninstaller before packaging, then
sign the installer before generating the Tauri signature, manifest, hashes and
attestation. Check all three with `Get-AuthenticodeSignature` and test install,
launch, update and removal on Windows 11 with Smart App Control enabled.
[SmartScreen reputation](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)
can take time to build even with a trusted signature.

Review [SignPath eligibility](https://signpath.org/terms) or
[Microsoft Artifact Signing availability](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart)
before choosing a provider. The MIT license alone does not guarantee acceptance.
