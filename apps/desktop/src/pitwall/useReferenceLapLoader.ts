/**
 * Automatically loads the fastest locally recorded lap matching the active
 * sim/track/car as a live {@link ReferenceLap} for Ghost Look-Ahead and the
 * Brake Point Indicator overlay.
 *
 * Returns `null` when outside Tauri or when no recorded laps exist yet so
 * `ReferenceLapProvider` gracefully falls back to the built-in demo reference.
 */
import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { ReferenceLap, ReferenceSample } from '@pitwall/ui';
import {
  findBestLapIndex,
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

export function useReferenceLapLoader(): ReferenceLap | null {
  const trackName = useTelemetryStore((s) => s.session?.trackName ?? '');
  const carName = useTelemetryStore((s) => s.session?.carName ?? '');
  const [refLap, setRefLap] = useState<ReferenceLap | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;

    const load = async () => {
      try {
        const summaries = await invoke<RecordedSessionSummary[]>('list_sessions');
        if (cancelled || !summaries.length) return;

        const norm = (s: string) => s.trim().toLowerCase();
        const tNorm = norm(trackName);
        const cNorm = norm(carName);

        // Prefer fastest session matching same track + car, then same track, else latest.
        const matchingTrack = tNorm
          ? summaries.filter((s) => norm(s.trackName) === tNorm && s.bestLapMs != null)
          : [];
        const matchingCar = cNorm
          ? matchingTrack.filter((s) => norm(s.carName) === cNorm)
          : [];
        const pool = matchingCar.length
          ? matchingCar
          : matchingTrack.length
            ? matchingTrack
            : summaries;

        const bestSessionSummary = [...pool].sort((a, b) => {
          const at = a.bestLapMs ?? Number.MAX_SAFE_INTEGER;
          const bt = b.bestLapMs ?? Number.MAX_SAFE_INTEGER;
          return at - bt;
        })[0];

        if (!bestSessionSummary) return;
        const session = await invoke<RecordedSession>('load_session', {
          id: bestSessionSummary.id,
        });
        if (cancelled || !session.laps.length) return;

        const bestIdx = findBestLapIndex(session.laps);
        const lap = session.laps[bestIdx] ?? session.laps[0];
        const clean = sanitizeLapSamples(lap.samples);
        if (clean.length < 10) return;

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
          id: `${session.id}_L${lap.lapNumber}`,
          label: `PB L${lap.lapNumber}`,
          trackName: session.trackName,
          carName: session.carName,
          lapTimeMs: lap.lapTimeMs,
          trackLengthM: estimateTrackLengthM(samples),
          samples,
        });
      } catch {
        // Leave fallback synthetic reference active
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [trackName, carName]);

  return refLap;
}
