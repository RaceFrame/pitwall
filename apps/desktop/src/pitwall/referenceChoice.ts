import { useSyncExternalStore } from 'react';
import {
  isCompleteLap,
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
  function update(next: string) {
    if (next) localStorage.setItem(key, next);
    else localStorage.removeItem(key);
    window.dispatchEvent(new Event(changed));
  }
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
  try {
    if (JSON.parse(pin)[0] !== row.id) return;
  } catch {
    /* discard a damaged reference */
  }
  localStorage.removeItem(key);
  window.dispatchEvent(new Event(changed));
}

export function eligible(lap: RecordedLap) {
  return lap.valid && lap.lapTimeMs >= 5000 && isCompleteLap(lap);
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
