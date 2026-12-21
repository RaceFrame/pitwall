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

use serde::Serialize;
use tauri::{
    AppHandle, Emitter, Manager, Monitor, PhysicalPosition, PhysicalSize, Runtime, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder,
};

/// Label of the (single) overlay window.
pub const OVERLAY_LABEL: &str = "overlay";

/// Serializable metadata for one OS display, shown in Settings so simracers on
/// multi-monitor or triple-screen rigs can pin the overlay to a specific screen.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    /// Stable identifier passed back to `open_overlay` / `move_overlay_monitor`.
    pub id: String,
    /// Human-readable display label (e.g. `Display 1 · 2560×1440`).
    pub label: String,
    pub width: u32,
    pub height: u32,
    pub x: i32,
    pub y: i32,
    pub is_primary: bool,
}

/// Format a friendly monitor name from OS strings such as `\\.\DISPLAY1`.
fn friendly_display_name(raw: Option<&str>, index: usize) -> String {
    let trimmed = raw.map(str::trim).unwrap_or("");
    if trimmed.is_empty() {
        return format!("Display {}", index + 1);
    }
    if let Some(rest) = trimmed
        .strip_prefix(r"\\.\DISPLAY")
        .or_else(|| trimmed.strip_prefix(r"\\.\Display"))
    {
        if !rest.is_empty() && rest.chars().all(|c| c.is_ascii_digit()) {
            return format!("Display {rest}");
        }
    }
    trimmed.to_string()
}

/// Build [`MonitorInfo`] descriptors with guaranteed-unique `id`s.
fn describe_monitors(
    raw: &[(Option<String>, u32, u32, i32, i32)],
    primary_bounds: Option<(u32, u32, i32, i32)>,
) -> Vec<MonitorInfo> {
    let mut used_ids = std::collections::HashSet::new();
    raw.iter()
        .enumerate()
        .map(|(idx, (name, width, height, x, y))| {
            let candidate = name
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_string);
            let id = match candidate {
                Some(ref c) if used_ids.insert(c.clone()) => c.clone(),
                _ => {
                    let fallback = format!("display-{}", idx + 1);
                    used_ids.insert(fallback.clone());
                    fallback
                }
            };
            let base = friendly_display_name(name.as_deref(), idx);
            let label = format!("{base} · {width}×{height}");
            let is_primary = primary_bounds
                .map(|(pw, ph, px, py)| pw == *width && ph == *height && px == *x && py == *y)
                .unwrap_or(idx == 0);
            MonitorInfo {
                id,
                label,
                width: *width,
                height: *height,
                x: *x,
                y: *y,
                is_primary,
            }
        })
        .collect()
}

/// Resolve an optional requested monitor `id` to an index in `monitors`.
fn pick_monitor_index(monitors: &[MonitorInfo], requested_id: Option<&str>) -> Option<usize> {
    let target = requested_id.map(str::trim).filter(|s| !s.is_empty())?;
    monitors.iter().position(|m| m.id == target)
}

fn collect_monitors<R: Runtime>(app: &AppHandle<R>) -> (Vec<Monitor>, Vec<MonitorInfo>) {
    let reference_win = app
        .get_webview_window("main")
        .or_else(|| app.get_webview_window(OVERLAY_LABEL));
    let monitors = reference_win
        .as_ref()
        .and_then(|w| w.available_monitors().ok())
        .or_else(|| app.available_monitors().ok())
        .unwrap_or_default();
    let primary_bounds = reference_win
        .as_ref()
        .and_then(|w| w.primary_monitor().ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten())
        .map(|m| {
            let s = *m.size();
            let p = *m.position();
            (s.width, s.height, p.x, p.y)
        });
    let raw: Vec<(Option<String>, u32, u32, i32, i32)> = monitors
        .iter()
        .map(|m| {
            let s = *m.size();
            let p = *m.position();
            (m.name().cloned(), s.width, s.height, p.x, p.y)
        })
        .collect();
    let infos = describe_monitors(&raw, primary_bounds);
    (monitors, infos)
}

/// Position and size the overlay window to fill the requested display (or fall
/// back to the control window's / overlay's current monitor).
fn apply_monitor_bounds<R: Runtime>(
    app: &AppHandle<R>,
    win: &WebviewWindow<R>,
    monitor_id: Option<&str>,
) {
    let (monitors, infos) = collect_monitors(app);
    let chosen = pick_monitor_index(&infos, monitor_id)
        .and_then(|idx| monitors.get(idx).cloned())
        .or_else(|| {
            app.get_webview_window("main")
                .and_then(|w| w.current_monitor().ok().flatten())
        })
        .or_else(|| win.current_monitor().ok().flatten());

    if let Some(monitor) = chosen {
        let size = *monitor.size();
        let pos = *monitor.position();
        // Set position first so Windows updates the window's DPI context when
        // crossing mixed-DPI displays, then apply physical size and re-anchor.
        let _ = win.set_position(PhysicalPosition::new(pos.x, pos.y));
        let _ = win.set_size(PhysicalSize::new(size.width, size.height));
        let _ = win.set_position(PhysicalPosition::new(pos.x, pos.y));
    } else {
        log::warn!("overlay: no monitor available; staying at default size");
    }
}

/// Notify the control window when the overlay opens/closes so its UI can sync.
fn emit_open<R: Runtime>(app: &AppHandle<R>, open: bool) {
    let _ = app.emit("overlay:state", open);
}

/// Enumerate all connected displays so the user can choose which monitor hosts
/// the live overlay.
#[tauri::command]
pub fn list_monitors<R: Runtime>(app: AppHandle<R>) -> Vec<MonitorInfo> {
    collect_monitors(&app).1
}

/// Open the transparent, always-on-top, click-through overlay window and size
/// it to fill the selected (or current) monitor. If it already exists, reveal
/// it and move it to the requested monitor.
#[tauri::command]
pub async fn open_overlay<R: Runtime>(
    app: AppHandle<R>,
    url: String,
    monitor_id: Option<String>,
) -> Result<(), String> {
    if let Some(win) = app.get_webview_window(OVERLAY_LABEL) {
        apply_monitor_bounds(&app, &win, monitor_id.as_deref());
        win.show().map_err(|e| e.to_string())?;
        win.set_focus().ok();
        emit_open(&app, true);
        return Ok(());
    }

    // Build it VISIBLE but small (not yet covering the screen). `set_ignore_cursor_events`
    // needs a realized/shown window on Windows — calling it on a hidden window errors.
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

    // Make it click-through while it is still SMALL — before expanding it to fill
    // the monitor. This guarantees it is never full-screen while still grabbing the
    // cursor (which locks all input on Windows = the "freeze"). If click-through
    // can't be enabled, close the window rather than leave an input-swallowing surface.
    if let Err(e) = win.set_ignore_cursor_events(true) {
        log::error!("overlay: set_ignore_cursor_events failed: {e}");
        let _ = win.close();
        return Err(format!("overlay: failed to enable click-through: {e}"));
    }

    apply_monitor_bounds(&app, &win, monitor_id.as_deref());

    log::info!("overlay: live");
    emit_open(&app, true);
    Ok(())
}

/// Reposition the currently open overlay window onto another display.
#[tauri::command]
pub fn move_overlay_monitor<R: Runtime>(
    app: AppHandle<R>,
    monitor_id: Option<String>,
) -> Result<(), String> {
    if let Some(win) = app.get_webview_window(OVERLAY_LABEL) {
        apply_monitor_bounds(&app, &win, monitor_id.as_deref());
    }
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_windows_display_names_and_handles_duplicates() {
        let raw = vec![
            (Some(r"\\.\DISPLAY1".to_string()), 2560, 1440, 0, 0),
            (Some(r"\\.\DISPLAY2".to_string()), 1920, 1080, 2560, 0),
            (Some(r"\\.\DISPLAY2".to_string()), 1920, 1080, -1920, 0),
            (None, 3440, 1440, 4480, 0),
        ];
        let infos = describe_monitors(&raw, Some((2560, 1440, 0, 0)));
        assert_eq!(infos.len(), 4);
        assert_eq!(infos[0].id, r"\\.\DISPLAY1");
        assert_eq!(infos[0].label, "Display 1 · 2560×1440");
        assert!(infos[0].is_primary);

        assert_eq!(infos[1].id, r"\\.\DISPLAY2");
        assert_eq!(infos[1].label, "Display 2 · 1920×1080");
        assert!(!infos[1].is_primary);

        // Duplicate OS name falls back to unique indexed id
        assert_eq!(infos[2].id, "display-3");
        assert_eq!(infos[3].id, "display-4");
        assert_eq!(infos[3].label, "Display 4 · 3440×1440");
    }

    #[test]
    fn picks_requested_monitor_or_returns_none_for_auto_and_unplugged() {
        let raw = vec![
            (Some(r"\\.\DISPLAY1".to_string()), 2560, 1440, 0, 0),
            (Some(r"\\.\DISPLAY2".to_string()), 1920, 1080, 2560, 0),
        ];
        let infos = describe_monitors(&raw, Some((2560, 1440, 0, 0)));
        assert_eq!(pick_monitor_index(&infos, None), None);
        assert_eq!(pick_monitor_index(&infos, Some("")), None);
        assert_eq!(pick_monitor_index(&infos, Some(r"\\.\DISPLAY2")), Some(1));
        assert_eq!(pick_monitor_index(&infos, Some(r"\\.\DISPLAY9")), None);
    }
}


