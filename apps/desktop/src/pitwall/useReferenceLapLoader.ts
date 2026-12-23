/** Load a pinned clean lap or the fastest clean lap for this sim, car and track. */
import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { ReferenceLap } from '@pitwall/ui';
import {
  detectCornerSegments,
  estimateTrackLengthMetres,
  sanitizeLapSamples,
  type RecordedLap,
  type CornerSegment,
  type RecordedSession,
  type RecordedSessionSummary,
} from '@pitwall/analysis';
import {
  adaptiveChoice,
  adaptivePrefix,
  compatibleBest,
  externalPin,
  loadTarget,
  type AiRow,
} from './challenge';
import { trackConditions } from './coachMemory';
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

export function personalReference(
  record: RecordedSession,
  lap: RecordedLap,
  pinned: boolean,
): LiveReference {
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
  return {
    id: record.id + '_L' + lap.lapNumber,
    label: (pinned ? 'REF' : 'PB') + ' L' + lap.lapNumber,
    pinned,
    trackName: record.trackName,
    carName: record.carName,
    lapTimeMs: lap.lapTimeMs,
    trackLengthM: estimateTrackLengthMetres(clean),
    corners: detectCornerSegments(clean),
    samples,
  };
}

export function useReferenceLapLoader(
  overlay = false,
): LiveReference | null | undefined {
  const session = useTelemetryStore((s) => s.session);
  const combo = session ? comboKey(session) : '';
  const version = session?.gameVersion;
  const mode = session?.sessionType;
  const weather = useTelemetryStore((s) => trackConditions(s.frame));
  const carClass = useTelemetryStore(
    (s) => s.frame.field?.find((row) => row.isPlayer)?.carClass,
  );
  const context = JSON.stringify([combo, mode, version, weather, carClass]);
  const [pin, select] = usePreference(referenceKey(combo));
  const adaptive = !overlay && pin.startsWith(adaptivePrefix);
  const inGarage = useTelemetryStore((s) => adaptive && s.status === 'garage');
  const currentLap = useTelemetryStore((s) =>
    !pin || adaptive ? s.frame.lap.current : 0,
  );
  const pbLap = pin ? 0 : currentLap;
  const demo = !('__TAURI_INTERNALS__' in window) || session?.source === 'mock';
  const [loaded, setLoaded] = useState<{
    context: string;
    pin: string;
    lap: LiveReference;
  } | null>(null);

  useEffect(() => {
    if (!adaptive || demo || session?.source !== 'lmu' || !weather || !version)
      return;
    let active = true;
    const c = { ...session, weather, carClass } as const;
    const timer = window.setTimeout(
      async () => {
        try {
          const [history, library] = await Promise.all([
            invoke<RecordedSessionSummary[]>('list_sessions'),
            invoke<AiRow[]>('list_ai_laps', { track: c.trackName }),
          ]);
          if (!active) return;
          const current = localStorage.getItem(referenceKey(combo));
          if (!current?.startsWith(adaptivePrefix)) return;
          const next = adaptiveChoice(
            library,
            c,
            compatibleBest(history, c),
            current,
          );
          if (current !== next) select(next);
        } catch {
          // A transient read failure must not overwrite an existing selection.
        }
      },
      currentLap > 1 ? 350 : 0,
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    adaptive,
    inGarage,
    demo,
    session,
    weather,
    version,
    carClass,
    currentLap,
    combo,
    select,
  ]);

  useEffect(() => {
    if (demo || !combo) {
      setLoaded(null);
      return;
    }
    let cancelled = false;
    const load = async () => {
      try {
        if (externalPin(pin) && session) {
          const lap = await loadTarget(pin, { ...session, weather, carClass });
          if (!cancelled) setLoaded(lap ? { context, pin, lap } : null);
          return;
        }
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
          const best = referenceCandidates(rows, combo).find(
            (row) =>
              row.sessionType === mode &&
              row.gameVersion === version &&
              (row.weather ?? undefined) === weather,
          );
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
        // Explicit pins may be legacy recordings. Never override a known mismatch.
        if (
          !lap ||
          !eligible(lap) ||
          comboKey(record) !== combo ||
          record.sessionType !== mode ||
          (record.gameVersion != null &&
            version != null &&
            record.gameVersion !== version) ||
          lap.weather === 'mixed' ||
          (lap.weather && weather && lap.weather !== weather)
        ) {
          setLoaded(null);
          return;
        }
        setLoaded({
          context,
          pin,
          lap: personalReference(record, lap, !!pin),
        });
      } catch {
        if (!cancelled) setLoaded(null);
      }
    };
    const timer = window.setTimeout(() => void load(), pbLap > 1 ? 350 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    demo,
    combo,
    context,
    mode,
    version,
    weather,
    pin,
    pbLap,
    session,
    carClass,
  ]);
  if (demo) return undefined;
  return loaded?.context === context && loaded.pin === pin ? loaded.lap : null;
}
