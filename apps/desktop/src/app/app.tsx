/**
 * Desktop app root — the integration layer, shared by both windows.
 *
 * The same bundle drives two Tauri windows:
 *  - the **control** window (default) → the PITWALL UI;
 *  - the **overlay** window (`?overlay=1`) → the transparent floating HUD.
 *
 * Both start the telemetry bridge (Rust core via Tauri events under `tauri dev`,
 * or the synthetic mock under `nx serve desktop`), adapt the store into the
 * widgets' `SimState`, and feed it through `TelemetryProvider`. Only the control
 * window owns the engine lifecycle (`control: true`); the overlay just listens.
 */
import { useMemo } from 'react';
import { TelemetryProvider } from '@simracing/ui';
import { App as Pitwall } from '../pitwall/App';
import { OverlayWindow } from '../pitwall/OverlayWindow';
import { useTelemetryStore } from '../store/telemetry';
import { useTelemetryBridge } from '../store/useTelemetryBridge';
import { useStoreSimState } from '../store/useStoreSimState';

export function App() {
  const isOverlay = useMemo(
    () => new URLSearchParams(window.location.search).get('overlay') === '1',
    [],
  );

  // Stream telemetry into the store for the source the user selected (the sim
  // switcher writes it via `setSource`). The overlay window only listens, so
  // its source is irrelevant — it subscribes to whatever the control window runs.
  const source = useTelemetryStore((s) => s.source);
  useTelemetryBridge(source, { control: !isOverlay });
  // Adapt it into the rich SimState the widgets read (capped at 30 fps).
  const sim = useStoreSimState(30);

  return (
    <TelemetryProvider value={sim}>
      {isOverlay ? <OverlayWindow /> : <Pitwall />}
    </TelemetryProvider>
  );
}

export default App;
