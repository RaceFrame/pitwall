# Privacy Policy — PITWALL

**Effective date:** 2026-12-16

PITWALL is an open-source desktop telemetry overlay for sim racing (iRacing, Assetto Corsa Competizione, and Le Mans Ultimate), developed by **RaceFrame**.

> **Summary:** This program does not collect, store on external servers, sell, or transfer any personal data, usage analytics, or sim telemetry to other networked systems unless specifically requested by the user.

## 1. Local-Only Data Processing
- **Sim telemetry:** PITWALL reads telemetry locally from Windows shared memory exposed by your running simulator (`iRacing`, `ACC`, `LMU_Data`). This data stays strictly in memory on your computer.
- **Preferences & profiles:** Your selected simulator, widget layout, active widgets, and saved profiles are stored locally on your machine (WebView `localStorage`). They are never uploaded.

## 2. Network Requests
PITWALL performs only the following read-only network requests:
1. **Update checks (GitHub Releases):** On startup, signed desktop builds may query `https://github.com/RaceFrame/pitwall/releases/latest/download/latest.json` on GitHub to check whether a newer release is available. If you click **Update**, PITWALL downloads and verifies the signed installer from GitHub Releases. GitHub receives standard HTTP request metadata (such as IP address and User-Agent) per the [GitHub Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). No user or telemetry payload is sent.
2. **UI fonts (Google Fonts):** The interface stylesheet references `Saira` and `JetBrains Mono` from `fonts.googleapis.com`, subject to [Google's Privacy Policy](https://policies.google.com/privacy).

## 3. Data Collection & Third Parties
- No accounts, sign-in, or tracking identifiers.
- No crash reporting, error telemetry, or advertising SDKs.
- No data is shared with or sold to third parties.

## 4. Source Code & Auditability
PITWALL is open source under the [MIT License](LICENSE). You can inspect the complete source code at https://github.com/RaceFrame/pitwall.

## 5. Contact
For privacy questions or requests, open an issue at https://github.com/RaceFrame/pitwall/issues.
