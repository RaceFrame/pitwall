/** Load a pinned clean lap or the fastest clean lap for this sim, car and track. */
import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { ReferenceLap, ReferenceSample } from '@pitwall/ui';
import {
  detectCornerSegments,
  sanitizeLapSamples,
  type CornerSegment,
  type RecordedSession,
  type RecordedSessionSummary,
} from '@pitwall/analysis';
import { useTelemetryStore } from '../store/telemetry';
import { comboKey, personalLap } from './driverMetrics';
import {
  referenceKey,
  referenceCandidates,
  choiceId,
  eligible,
  usePreference,
} from './referenceChoice';

export type LiveReference = ReferenceLap & { corners: CornerSegment[] };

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

export function useReferenceLapLoader(): LiveReference | null | undefined {
  const session = useTelemetryStore((s) => s.session);
  const combo = session ? comboKey(session) : '';
  const [pin] = usePreference(referenceKey(combo));
  const currentLap = useTelemetryStore((s) => s.frame.lap.current);
  const demo = !('__TAURI_INTERNALS__' in window) || session?.source === 'mock';
  const [loaded, setLoaded] = useState<{
    combo: string;
    pin: string;
    lap: LiveReference;
  } | null>(null);

  useEffect(() => {
    if (demo || !combo) {
      setLoaded(null);
      return;
    }
    let cancelled = false;
    const load = async () => {
      try {
        let record: RecordedSession;
        let lap;
        if (pin) {
          const [id, index] = JSON.parse(pin);
          record = await invoke<RecordedSession>('load_session', { id });
          lap = record.laps[index];
          if (!lap || choiceId(record, index) !== pin || !eligible(lap))
            lap = undefined;
        } else {
          const rows = await invoke<RecordedSessionSummary[]>('list_sessions');
          if (cancelled) return;
          const best = referenceCandidates(rows, combo)[0];
          if (!best) {
            setLoaded(null);
            return;
          }
          record = await invoke<RecordedSession>('load_session', {
            id: best.id,
          });
          lap = personalLap(record);
        }
        if (cancelled) return;
        if (!lap || comboKey(record) !== combo) {
          setLoaded(null);
          return;
        }
        const clean = sanitizeLapSamples(lap.samples);
        const samples = clean.map((s) => ({
          d: s.d,
          t: s.t,
          spd: s.spd,
          g: s.g,
          thr: s.thr,
          brk: s.brk,
          steer: Math.max(-1, Math.min(1, s.steer / 180)),
          x: s.x,
          z: s.z,
        }));
        setLoaded({
          combo,
          pin,
          lap: {
            id: record.id + '_L' + lap.lapNumber,
            label: (pin ? 'REF' : 'PB') + ' L' + lap.lapNumber,
            pinned: !!pin,
            trackName: record.trackName,
            carName: record.carName,
            lapTimeMs: lap.lapTimeMs,
            trackLengthM: estimateTrackLengthM(samples),
            corners: detectCornerSegments(clean),
            samples,
          },
        });
      } catch {
        if (!cancelled) setLoaded(null);
      }
    };
    const timer = window.setTimeout(
      () => void load(),
      !pin && currentLap > 1 ? 350 : 0,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [demo, combo, pin, currentLap]);
  if (demo) return undefined;
  return loaded?.combo === combo && loaded.pin === pin ? loaded.lap : null;
}
