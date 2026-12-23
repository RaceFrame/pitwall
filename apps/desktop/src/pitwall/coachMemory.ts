import type { CoachProgress } from '@pitwall/analysis';
import type { SessionFrame, TelemetryFrame } from '@pitwall/telemetry';
import { comboKey } from './driverMetrics';
import type { LiveReference } from './useReferenceLapLoader';

export const memoryKey = 'pitwall.coach.progress.v1';

export function trackConditions(frame: TelemetryFrame) {
  const w = frame.weather;
  return w
    ? w.raining > 0 || w.avgWetness >= 0.01
      ? 'wet'
      : 'dry'
    : undefined;
}

export function progressKey(
  session: Pick<
    SessionFrame,
    'source' | 'carName' | 'trackName' | 'gameVersion' | 'sessionType'
  >,
  weather: string | null | undefined,
  ref: Pick<LiveReference, 'kind' | 'id' | 'lapTimeMs'>,
) {
  return JSON.stringify([
    comboKey(session),
    session.gameVersion,
    session.sessionType,
    weather,
    ref.kind,
    ref.id,
    ref.lapTimeMs,
  ]);
}

function library(raw: string | null): Record<string, CoachProgress> {
  const data = raw && JSON.parse(raw);
  return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
}

export function readProgress(
  key: string,
  raw?: string,
): CoachProgress | undefined {
  try {
    const state = library(raw ?? localStorage.getItem(memoryKey))[key];
    const validList = (v: number[]) =>
      Array.isArray(v) && v.every(Number.isSafeInteger);
    if (
      !Array.isArray(state?.recent) ||
      !state.recent.every(validList) ||
      !validList(state.completed)
    )
      return;
    const f = state.focus;
    if (
      f &&
      (!Number.isSafeInteger(f.index) ||
        f.index < 1 ||
        !(f.initial >= 0.15 && f.initial <= 2) ||
        ![
          f.initial,
          f.latest,
          f.best,
          f.praised,
          f.attempts,
          f.consecutive,
          f.quiet,
        ].every(Number.isFinite) ||
        !['entry', 'minimum', 'pickup', 'exit', 'repeat'].includes(f.tip) ||
        typeof f.late !== 'boolean')
    )
      return;
    return state;
  } catch {
    return;
  }
}

// Bounded, local and independent of the larger imported-lap library.
export function saveProgress(key: string, progress: CoachProgress) {
  try {
    const states = library(localStorage.getItem(memoryKey));
    delete states[key];
    const keep = Object.fromEntries(Object.entries(states).slice(-31));
    localStorage.setItem(
      memoryKey,
      JSON.stringify({ ...keep, [key]: progress }),
    );
    window.dispatchEvent(new Event('pitwall:preference'));
  } catch {
    // The active coach still works in memory if WebView storage is full.
  }
}
