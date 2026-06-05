//! Overlay window management.
//!
//! RaceLab-style overlays are a **separate** borderless, transparent,
//! always-on-top window that floats over the sim — distinct from the main
//! control window. It is click-through (mouse input passes to the game) and is
//! sized to fill the monitor it opens on. The frontend opens/closes it; F8
//! (a global shortcut, see `lib.rs`) toggles its visibility.
//!
//! For the overlay to actually sit on top, the game must run in
//! **borderless / windowed** mode — exclusive fullscreen can't be drawn over.

use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Runtime, WebviewUrl,
    WebviewWindowBuilder,
};

/// Label of the (single) overlay window.
pub const OVERLAY_LABEL: &str = "overlay";

/// Notify the control window when the overlay opens/closes so its UI can sync.
fn emit_open<R: Runtime>(app: &AppHandle<R>, open: bool) {
    let _ = app.emit("overlay:state", open);
}

/// Open the transparent, always-on-top, click-through overlay window and size
/// it to fill the current monitor. If it already exists, just reveal it.
#[tauri::command]
pub async fn open_overlay<R: Runtime>(app: AppHandle<R>, url: String) -> Result<(), String> {
    if let Some(win) = app.get_webview_window(OVERLAY_LABEL) {
        win.show().map_err(|e| e.to_string())?;
        win.set_focus().ok();
        emit_open(&app, true);
        return Ok(());
    }

    // Build it VISIBLE but small (not yet covering the screen). `set_ignore_cursor_events`
    // needs a realized/shown window on Windows — calling it on a hidden window errors.
    log::info!("overlay: building window");
    let win = WebviewWindowBuilder::new(&app, OVERLAY_LABEL, WebviewUrl::App(url.into()))
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .shadow(false)
        .skip_taskbar(true)
        .resizable(false)
        .inner_size(1280.0, 720.0)
        .build()
        .map_err(|e| e.to_string())?;
    log::info!("win build");


    // Make it click-through while it is still SMALL — before expanding it to fill
    // the monitor. This guarantees it is never full-screen while still grabbing the
    // cursor (which locks all input on Windows = the "freeze"). If click-through
    // can't be enabled, close the window rather than leave an input-swallowing surface.
    if let Err(e) = win.set_ignore_cursor_events(true) {
        log::error!("overlay: set_ignore_cursor_events failed: {e}");
        let _ = win.close();
        return Err(format!("overlay: failed to enable click-through: {e}"));
    }

        log::info!("win first error passed");


    // Now expand to fill the monitor it landed on (physical pixels, no DPI maths).
    if let Ok(Some(monitor)) = win.current_monitor() {
        let size = *monitor.size();
        let pos = *monitor.position();
        let _ = win.set_position(PhysicalPosition::new(pos.x, pos.y));
        let _ = win.set_size(PhysicalSize::new(size.width, size.height));
                log::info!("monitor ok");

    } else {
        log::warn!("overlay: current_monitor() unavailable; staying at default size");
    }

    log::info!("overlay: live");
    emit_open(&app, true);
    Ok(())
}

/// Close the overlay window.
#[tauri::command]
pub fn close_overlay<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    if let Some(win) = app.get_webview_window(OVERLAY_LABEL) {
        win.close().map_err(|e| e.to_string())?;
    }
    emit_open(&app, false);
    Ok(())
}

/// Toggle overlay visibility (bound to the F8 global shortcut). No-op if the
/// overlay isn't open.
pub fn toggle_overlay<R: Runtime>(app: &AppHandle<R>) {
    if let Some(win) = app.get_webview_window(OVERLAY_LABEL) {
        match win.is_visible() {
            Ok(true) => {
                let _ = win.hide();
            }
            _ => {
                let _ = win.show();
            }
        }
    }
}


