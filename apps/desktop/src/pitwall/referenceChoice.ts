import { useCallback, useSyncExternalStore } from 'react';
import {
  usableLap,
  type RecordedLap,
  type RecordedSession,
  type RecordedSessionSummary,
} from '@pitwall/analysis';
import { comboKey } from './driverMetrics';

const changed = 'pitwall:preference';
function subscribe(listener: () => void) {
  window.addEventListener('storage', listener);
  window.addEventListener(changed, listener);
  return () => {
    window.removeEventListener('storage', listener);
    window.removeEventListener(changed, listener);
  };
}

// A storage event reaches the other WebView. Notify the editing window too.
export function usePreference(key: string) {
  const value = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(key) ?? '',
    () => '',
  );
  const update = useCallback(
    (next: string) => {
      if (next) localStorage.setItem(key, next);
      else localStorage.removeItem(key);
      window.dispatchEvent(new Event(changed));
    },
    [key],
  );
  return [value, update] as const;
}

export const referenceKey = (combo: string) => 'pitwall.reference.v1.' + combo;
export function choiceId(s: RecordedSession, index: number) {
  return JSON.stringify([s.id, index, s.laps[index].lapTimeMs]);
}
export function clearDeletedReference(row: RecordedSessionSummary) {
  const key = referenceKey(comboKey(row));
  const pin = localStorage.getItem(key);
  if (!pin) return;
  if (pin.startsWith('optimal:') && pin !== 'optimal:' + row.id) return;
  if (
    pin.startsWith('ai:') ||
    pin.startsWith('adaptive:') ||
    pin.startsWith('import:')
  )
    return;
  try {
    if (!pin.startsWith('optimal:') && JSON.parse(pin)[0] !== row.id) return;
  } catch {
    /* discard a damaged reference */
  }
  localStorage.removeItem(key);
  window.dispatchEvent(new Event(changed));
}

export function eligible(lap: RecordedLap) {
  return lap.weather !== 'mixed' && usableLap(lap);
}
export function referenceCandidates(
  rows: RecordedSessionSummary[],
  combo: string,
) {
  return rows
    .filter(
      (s) =>
        comboKey(s) === combo &&
        s.referenceLapMs != null &&
        s.referenceLapMs >= 5000,
    )
    .sort(
      (a, b) => (a.referenceLapMs ?? Infinity) - (b.referenceLapMs ?? Infinity),
    );
}
