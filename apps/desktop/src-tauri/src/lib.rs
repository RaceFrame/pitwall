//! SimRacing telemetry desktop app (Tauri backend).
//!
//! Exposes a telemetry engine that streams [`telemetry::model::Frame`]s from a
//! sim (iRacing / ACC on Windows) or the always-available mock source, plus a
//! separate transparent overlay window for RaceLab-style HUDs (see [`overlay`]).
//! F8 is a global shortcut that toggles the overlay's visibility.

mod overlay;
mod setups;
mod setup_mcp;
pub use setup_mcp::serve as serve_setup_mcp;
mod telemetry;
mod updater;

use telemetry::engine;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut context = tauri::generate_context!();
    if std::env::args_os().skip(1).any(|arg| arg == "--overlay") {
        if let Some(main) = context.config_mut().app.windows.iter_mut().find(|w| w.label == "main") {
            main.url = tauri::WebviewUrl::App("index.html?launchOverlay=1".into());
        }
    }
    let logger = tauri_plugin_log::Builder::default();
    #[cfg(debug_assertions)]
    let logger = if std::env::var_os("PITWALL_LOG_STDOUT").is_some() {
        use tauri_plugin_log::{Target, TargetKind};
        logger.targets([Target::new(TargetKind::Stdout)])
    } else {
        logger
    };
    tauri::Builder::default()
        .plugin(logger.build())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            // Install the telemetry engine into managed state. The frontend
            // starts/stops streaming explicitly via `start_telemetry`.
            engine::register(&app.handle());

            #[cfg(desktop)]
            {
                if updater::embedded_pubkey().is_some() {
                    if let Err(err) = app
                        .handle()
                        .plugin(tauri_plugin_updater::Builder::new().build())
                    {
                        log::warn!("failed to initialize updater plugin: {err}");
                    }
                }
            }

            // F8 toggles the overlay on/off, system-wide (works while the game
            // is focused). Desktop only — global shortcuts don't exist on mobile.
            #[cfg(desktop)]
            {
                use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
                if let Err(err) =
                    app.global_shortcut().on_shortcut("F8", |app, _shortcut, event| {
                        if event.state == ShortcutState::Pressed {
                            overlay::toggle_overlay(app);
                        }
                    })
                {
                    log::warn!("failed to register F8 global shortcut: {err}");
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            setups::setup_list,
            setups::setup_read,
            setups::setup_preview,
            setups::setup_create,
            engine::start_telemetry,
            engine::subscribe_telemetry,
            engine::stop_telemetry,
            engine::list_sessions,
            engine::lmu_track_outline,
            engine::list_ai_laps,
            engine::load_ai_lap,
            engine::delete_ai_lap,
            engine::load_session,
            engine::delete_session,
            engine::get_recording_enabled,
            engine::set_recording_enabled,
            overlay::list_monitors,
            overlay::open_overlay,
            overlay::move_overlay_monitor,
            overlay::close_overlay,
            updater::check_update,
            updater::install_update,
        ])
        .run(context)
        .expect("error while running tauri application");
}
