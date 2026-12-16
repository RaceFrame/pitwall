/**
 * Desktop app root — the integration layer, shared by both windows.
 *
 * The same bundle drives two Tauri windows:
 *  - the **control** window (default) → the PITWALL UI;
 *  - the **overlay** window (`?overlay=1`) → the transparent floating HUD.
 *
 * Both start the telemetry bridge (Rust core via Tauri events under `tauri dev`,
 * or the synthetic mock under `nx serve desktop`), adapt the store into the
 * widgets' `SimState`, and feed it through `TelemetryProvider` + `ReferenceLapProvider`.
 */
import { useMemo } from 'react';
import { ReferenceLapProvider, TelemetryProvider } from '@pitwall/ui';
import { App as Pitwall } from '../pitwall/App';
import { OverlayWindow } from '../pitwall/OverlayWindow';
import { useReferenceLapLoader } from '../pitwall/useReferenceLapLoader';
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

  // Run the transparent overlay window at 60 fps for butter-smooth canvas traces.
  const sim = useStoreSimState(isOverlay ? 60 : 30);
  const referenceLap = useReferenceLapLoader();

  return (
    <TelemetryProvider value={sim}>
      <ReferenceLapProvider value={referenceLap}>
        {isOverlay ? <OverlayWindow /> : <Pitwall />}
      </ReferenceLapProvider>
    </TelemetryProvider>
  );
}

export default App;
