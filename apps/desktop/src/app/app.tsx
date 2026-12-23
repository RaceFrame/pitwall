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
import { ReferenceLapProvider, TelemetryProvider, TrackOutlineProvider } from '@pitwall/ui';
import { useTrackOutline } from '../pitwall/useTrackOutline';
import { App as Pitwall } from '../pitwall/App';
import { OverlayWindow } from '../pitwall/OverlayWindow';
import { LiveVoice } from '../pitwall/VoiceSettings';
import { useReferenceLapLoader } from '../pitwall/useReferenceLapLoader';
import { useTelemetryStore } from '../store/telemetry';
import { useTelemetryBridge } from '../store/useTelemetryBridge';
import { storeTelemetryFeed } from '../store/useStoreSimState';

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

  const referenceLap = useReferenceLapLoader(isOverlay);
  const outline = useTrackOutline(isOverlay);

  return (
    <TelemetryProvider value={storeTelemetryFeed}>
      <ReferenceLapProvider value={referenceLap}>
        {isOverlay ? <TrackOutlineProvider value={outline}><OverlayWindow /></TrackOutlineProvider> : <><LiveVoice reference={referenceLap} /><Pitwall /></>}
      </ReferenceLapProvider>
    </TelemetryProvider>
  );
}

export default App;
