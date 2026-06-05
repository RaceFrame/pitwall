import { useEffect, useRef, useState } from 'react';
import { DEFAULT_TELEMETRY_HZ } from '@simracing/core';
import {
  emptyFrame,
  generateMockFrame,
  type SessionFrame,
  type TelemetryFrame,
} from '@simracing/telemetry';

/** Static session metadata for the synthetic feed (stands in for a backend). */
const MOCK_SESSION: SessionFrame = {
  source: 'mock',
  trackName: 'Spa-Francorchamps',
  carName: 'Mercedes-AMG GT3',
  sessionType: 'race',
  totalLaps: 25,
  trackTempC: 31,
  airTempC: 22,
};

export interface MockTelemetry {
  /** Latest synthetic telemetry frame. */
  frame: TelemetryFrame;
  /** Static session metadata accompanying the feed. */
  session: SessionFrame;
}

/**
 * Drives a synthetic live telemetry feed at roughly {@link DEFAULT_TELEMETRY_HZ}.
 *
 * Uses `requestAnimationFrame` for smooth, throttle-friendly updates and falls
 * back to a fixed cadence when the tab is backgrounded. This is the seam where a
 * real backend (Tauri events / WebSocket) will plug in later — only the source
 * of `frame` changes, not the consuming components.
 */
export function useMockTelemetry(hz: number = DEFAULT_TELEMETRY_HZ): MockTelemetry {
  const [frame, setFrame] = useState<TelemetryFrame>(() => emptyFrame('mock'));
  const startRef = useRef<number>(performance.now());

  useEffect(() => {
    const intervalMs = 1000 / hz;
    let rafId = 0;
    let lastEmit = 0;

    const tick = (now: number) => {
      if (now - lastEmit >= intervalMs) {
        lastEmit = now;
        const elapsedSec = (now - startRef.current) / 1000;
        setFrame(generateMockFrame(elapsedSec));
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [hz]);

  return { frame, session: MOCK_SESSION };
}
