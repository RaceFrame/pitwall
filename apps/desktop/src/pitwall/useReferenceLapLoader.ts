/**
 * Automatically loads the fastest **complete** locally recorded lap matching
 * the active track (and preferably car) as a live {@link ReferenceLap} for
 * Ghost Look-Ahead, Brake Coach, and Live Track Map.
 *
 * Semantics:
 * - Outside Tauri or on the synthetic `mock` source: returns `undefined` so
 *   `ReferenceLapProvider` uses the built-in synthetic demo reference for UI previews.
 * - On a real sim (`lmu` / `iracing` / `acc`): NEVER loads a lap from a different
 *   track or falls back to a fake demo circuit! Returns `null` until a complete
 *   lap exists on this track, and refreshes automatically whenever `lap.current`
 *   advances so your own Lap 1 immediately becomes your live PB reference.
 */
import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { ReferenceLap, ReferenceSample } from '@pitwall/ui';
import {
  findBestLapIndex,
  isCompleteLap,
  sanitizeLapSamples,
  type RecordedSession,
  type RecordedSessionSummary,
} from '@pitwall/analysis';
import { useTelemetryStore } from '../store/telemetry';

const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

function estimateTrackLengthM(samples: readonly ReferenceSample[]): number {
  let distM = 0;
  for (let i = 1; i < samples.length; i++) {
    const dt = samples[i].t - samples[i - 1].t;
    if (dt <= 0 || dt > 10) continue;
    const avgMs = ((samples[i - 1].spd + samples[i].spd) * 0.5) / 3.6;
    distM += avgMs * dt;
  }
  return distM > 1000 ? Math.round(distM) : 5200;
}

export function useReferenceLapLoader(): ReferenceLap | null | undefined {
  const source = useTelemetryStore((s) => s.session?.source ?? s.source);
  const trackName = useTelemetryStore((s) => s.session?.trackName ?? '');
  const carName = useTelemetryStore((s) => s.session?.carName ?? '');
  const currentLap = useTelemetryStore((s) => s.frame.lap.current);
  const [refLap, setRefLap] = useState<ReferenceLap | null | undefined>(() =>
    isTauri() ? null : undefined,
  );

  useEffect(() => {
    if (!isTauri() || source === 'mock') {
      setRefLap(undefined);
      return;
    }

    const norm = (s: string) => s.trim().toLowerCase();
    const tNorm = norm(trackName);
    const cNorm = norm(carName);
    if (!tNorm) {
      setRefLap(null);
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        const summaries = await invoke<RecordedSessionSummary[]>('list_sessions');
        if (cancelled) return;

        // STRICT: only consider sessions recorded on THIS exact track.
        const sameTrack = summaries.filter((s) => norm(s.trackName) === tNorm);
        if (!sameTrack.length) {
          setRefLap(null);
          return;
        }

        const sameCar = cNorm
          ? sameTrack.filter((s) => norm(s.carName) === cNorm)
          : [];
        const candidates = [...(sameCar.length ? sameCar : sameTrack)].sort(
          (a, b) => b.startedAtMs - a.startedAtMs,
        );

        let bestMatch: { session: RecordedSession; lapIdx: number; lapTimeMs: number } | null = null;

        // Inspect recent sessions for this track and pick the fastest COMPLETE lap.
        for (const summary of candidates.slice(0, 6)) {
          const session = await invoke<RecordedSession>('load_session', { id: summary.id });
          if (cancelled) return;
          const idx = findBestLapIndex(session.laps);
          if (idx < 0) continue;
          const lap = session.laps[idx];
          if (!isCompleteLap(lap)) continue;
          if (!bestMatch || lap.lapTimeMs < bestMatch.lapTimeMs) {
            bestMatch = { session, lapIdx: idx, lapTimeMs: lap.lapTimeMs };
          }
        }

        if (!bestMatch) {
          setRefLap(null);
          return;
        }

        const lap = bestMatch.session.laps[bestMatch.lapIdx];
        const clean = sanitizeLapSamples(lap.samples);
        if (clean.length < 15) {
          setRefLap(null);
          return;
        }

        const samples: ReferenceSample[] = clean.map((s) => ({
          d: s.d,
          t: s.t,
          spd: s.spd,
          g: s.g,
          thr: s.thr,
          brk: s.brk,
          steer: Math.max(-1, Math.min(1, s.steer / 180)),
          ...(s.x != null ? { x: s.x } : {}),
          ...(s.z != null ? { z: s.z } : {}),
        }));

        setRefLap({
          id: `${bestMatch.session.id}_L${lap.lapNumber}`,
          label: `PB L${lap.lapNumber}`,
          trackName: bestMatch.session.trackName,
          carName: bestMatch.session.carName,
          lapTimeMs: lap.lapTimeMs,
          trackLengthM: estimateTrackLengthM(samples),
          samples,
        });
      } catch {
        setRefLap(null);
      }
    };

    // Slight delay when lap increments so the async recorder finishes writing to disk.
    const timer = window.setTimeout(() => void load(), currentLap > 1 ? 350 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [source, trackName, carName, currentLap]);

  return refLap;
}
