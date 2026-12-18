//! Signed auto-updater commands backed by `tauri-plugin-updater`.
//!
//! Keeping the updater calls behind Rust Tauri commands avoids pulling extra JS
//! plugin packages into `package.json` and lets us supply the Ed25519 public
//! key via the compile-time `PITWALL_UPDATER_PUBKEY` env var (set by
//! `release.yml` when `TAURI_SIGNING_PRIVATE_KEY` is configured). In local dev
//! or unsigned builds where no pubkey is embedded, `check_update` cleanly
//! reports `Ok(None)`.

use serde::Serialize;
use tauri::{AppHandle, Runtime};

/// GitHub Releases static manifest published by `tauri-action` when updater
/// signing is enabled.
#[cfg(desktop)]
const UPDATE_ENDPOINT: &str =
    "https://github.com/RaceFrame/pitwall/releases/latest/download/latest.json";

/// Summary of an available signed update returned to the frontend.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub version: String,
    pub notes: Option<String>,
}

/// Compile-time Ed25519 public key (Minisign format) embedded by CI releases.
#[cfg(desktop)]
pub fn embedded_pubkey() -> Option<&'static str> {
    option_env!("PITWALL_UPDATER_PUBKEY")
        .map(str::trim)
        .filter(|s| !s.is_empty())
}

/// Check GitHub Releases for a newer signed version of PITWALL.
#[tauri::command]
pub async fn check_update<R: Runtime>(app: AppHandle<R>) -> Result<Option<UpdateInfo>, String> {
    #[cfg(desktop)]
    {
        use tauri_plugin_updater::UpdaterExt;

        let Some(pubkey) = embedded_pubkey() else {
            return Ok(None);
        };

        let url = tauri::Url::parse(UPDATE_ENDPOINT)
            .map_err(|e| format!("invalid update endpoint: {e}"))?;

        let updater = app
            .updater_builder()
            .pubkey(pubkey)
            .endpoints(vec![url])
            .map_err(|e| format!("failed to configure updater endpoints: {e}"))?
            .build()
            .map_err(|e| format!("failed to build updater: {e}"))?;

        match updater.check().await {
            Ok(Some(update)) => Ok(Some(UpdateInfo {
                version: update.version,
                notes: update.body,
            })),
            Ok(None) => Ok(None),
            Err(err) => {
                log::warn!("updater check failed: {err}");
                Err(err.to_string())
            }
        }
    }

    #[cfg(not(desktop))]
    {
        let _ = app;
        Ok(None)
    }
}

/// Download, cryptographically verify, install the latest update, and restart.
#[tauri::command]
pub async fn install_update<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    #[cfg(desktop)]
    {
        use tauri_plugin_updater::UpdaterExt;

        let pubkey = embedded_pubkey()
            .ok_or_else(|| "updater public key is not configured in this build".to_string())?;

        let url = tauri::Url::parse(UPDATE_ENDPOINT)
            .map_err(|e| format!("invalid update endpoint: {e}"))?;

        let updater = app
            .updater_builder()
            .pubkey(pubkey)
            .endpoints(vec![url])
            .map_err(|e| format!("failed to configure updater endpoints: {e}"))?
            .build()
            .map_err(|e| format!("failed to build updater: {e}"))?;

        let Some(update) = updater
            .check()
            .await
            .map_err(|e| format!("update check failed: {e}"))?
        else {
            return Ok(());
        };

        update
            .download_and_install(|_chunk: usize, _total: Option<u64>| {}, || {})
            .await
            .map_err(|e| format!("failed to install update: {e}"))?;

        app.restart();
    }

    #[cfg(not(desktop))]
    {
        let _ = app;
        Err("auto-update is only supported on desktop".to_string())
    }
}
