/**
 * Wires the telemetry store to its data source.
 *
 * Inside the Tauri runtime it opens a {@link Channel} to the Rust core and asks
 * the core to stream the requested source down it. Channels are used rather
 * than the global event system because Tauri events share the webview's message
 * pump with user input, so a 60 Hz stream freezes clicks on Windows (WebView2);
 * a channel has its own transport. Outside Tauri (e.g. `nx serve desktop` in a
 * plain browser) it falls back to {@link generateMockFrame} on an interval so
 * UI development works on macOS without a live sim or the desktop shell.
 */

import { useEffect } from 'react';
import { DEFAULT_TELEMETRY_HZ } from '@pitwall/core';
import {
  generateMockFrame,
  SESSION_EVENT,
  type SessionFrame,
  type SimSource,
  type SimStatusFrame,
  type TelemetryEventPayload,
  type TelemetryFrame,
} from '@pitwall/telemetry';
import { useTelemetryStore } from './telemetry';

/**
 * A message pushed down the telemetry channel by the Rust core. Mirrors the
 * externally-tagged `StreamMsg` enum in `engine.rs`.
 */
type StreamMsg =
  | { status: SimStatusFrame }
  | { session: SessionFrame }
  | { frame: TelemetryFrame };

/** Narrow runtime check: are we running inside the Tauri webview? */
function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** A session frame shaped to match the browser mock telemetry. */
function mockSession(): TelemetryEventPayload[typeof SESSION_EVENT] {
  return {
    source: 'mock',
    trackName: 'Spa-Francorchamps',
    carName: 'Mock GT3',
    sessionType: 'practice',
    totalLaps: null,
    trackTempC: 31,
    airTempC: 22,
  };
}

/** Options for {@link useTelemetryBridge}. */
export interface BridgeOptions {
  /**
   * Whether this window owns the engine lifecycle. The control window passes
   * `true` (starts/stops streaming); secondary windows (e.g. the overlay) pass
   * `false` so they only *listen* and don't stop the shared engine on unmount.
   */
  control?: boolean;
}

/**
 * Subscribe the store to live telemetry for `source` for the lifetime of the
 * calling component. Safe to mount once per window.
 */
export function useTelemetryBridge(
  source: SimSource,
  options: BridgeOptions = {},
): void {
  const control = options.control ?? true;
  useEffect(() => {
    const setFrame = useTelemetryStore.getState().setFrame;
    const setSession = useTelemetryStore.getState().setSession;
    const setStatus = useTelemetryStore.getState().setStatus;

    if (isTauri()) {
      let disposed = false;

      (async () => {
        try {
          const { Channel, invoke } = await import('@tauri-apps/api/core');

          const channel = new Channel<StreamMsg>();
          channel.onmessage = (msg) => {
            if (disposed) return;
            if ('frame' in msg) setFrame(msg.frame);
            else if ('session' in msg) setSession(msg.session);
            else if ('status' in msg) setStatus(msg.status.status, msg.status.source);
          };

          // The component may have unmounted while we were awaiting the import.
          if (disposed) return;

          // The control window owns the engine (start/switch source); secondary
          // windows (the overlay) only subscribe to the shared stream.
          if (control) {
            await invoke('start_telemetry', { source, channel });
          } else {
            await invoke('subscribe_telemetry', { channel });
          }
        } catch (err) {
          // Never let a transport hiccup take down the overlay.
          console.error('[telemetry] failed to start Tauri bridge', err);
        }
      })();

      return () => {
        disposed = true;
        // Only the controlling window stops the shared engine — otherwise the
        // overlay window unmounting would kill telemetry for the main window.
        // Subscriber channels are pruned core-side once their window is gone.
        if (control) {
          import('@tauri-apps/api/core')
            .then(({ invoke }) => invoke('stop_telemetry'))
            .catch(() => {
              /* shutting down; nothing to recover */
            });
        }
      };
    }

    // Browser fallback: synthesise frames from wall-clock elapsed time.
    setStatus('driving', 'mock');
    setSession(mockSession());
    const start = performance.now();
    const intervalMs = 1000 / DEFAULT_TELEMETRY_HZ;
    const id = window.setInterval(() => {
      const elapsedSec = (performance.now() - start) / 1000;
      setFrame(generateMockFrame(elapsedSec));
    }, intervalMs);

    return () => window.clearInterval(id);
  }, [source, control]);
}
