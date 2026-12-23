import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { StandingsCar } from '@pitwall/telemetry';
import type { TrackOutline } from '@pitwall/ui';
import { useTelemetryStore } from '../store/telemetry';

type Point = [number, number];

// On a new circuit, the field often covers a full lap before the player
// leaves the garage. Use actual positions only, never join gaps across pits.
export function collectOutline(
  points: Map<number, Point>,
  field: StandingsCar[],
) {
  const count = 320;
  for (const { worldPos: p, lapDistPct: d, inPits } of field) {
    if (
      !p ||
      inPits ||
      !(d >= 0 && d < 1) ||
      !p.every(Number.isFinite) ||
      (!p[0] && !p[1])
    )
      continue;
    points.set(Math.floor(d * count), p);
  }
  if (points.size !== count) return;
  const loop = Array.from({ length: count }, (_, i) => points.get(i) as Point);
  let length = 0;
  let previous = loop[count - 1];
  for (const p of loop) {
    const gap = Math.hypot(p[0] - previous[0], p[1] - previous[1]);
    if (gap > 150) return;
    length += gap;
    previous = p;
  }
  return length > 500 ? loop : undefined;
}

export function useTrackOutline(enabled: boolean) {
  const track = useTelemetryStore((s) =>
    enabled && s.session?.source === 'lmu' ? s.session.trackName : undefined,
  );
  const version = useTelemetryStore((s) =>
    enabled ? s.session?.gameVersion : undefined,
  );
  const [cache, setCache] = useState(() => new Map<string, TrackOutline>());
  const key = JSON.stringify([track, version]);
  const cached = cache.get(key);
  useEffect(() => {
    if (!track || !('__TAURI_INTERNALS__' in window) || cached) return;
    let active = true;
    const points = new Map<number, Point>();
    let checkAt = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const done = (outline: TrackOutline) => {
      if (!active) return;
      active = false;
      stop();
      clearTimeout(retry);
      setCache((previous) => new Map(previous).set(key, outline));
    };
    const stop = useTelemetryStore.subscribe(({ frame, session }) => {
      if (
        frame.source !== 'lmu' ||
        session?.trackName !== track ||
        session.gameVersion !== version ||
        !frame.field ||
        frame.timestamp < checkAt
      )
        return;
      checkAt = frame.timestamp + 180;
      const loop = collectOutline(points, frame.field);
      if (loop) done({ points: loop, startsAtLine: true });
    });
    // The local WebUI can be a little later than shared memory at join.
    const load = async (attempt: number) => {
      const outline = await invoke<TrackOutline | null>('lmu_track_outline', {
        track,
        version: version ?? null,
      }).catch(() => null);
      if (!active) return;
      if (outline?.points.length) return done(outline);
      if (attempt < 2)
        retry = setTimeout(() => void load(attempt + 1), 1000 * (attempt + 1));
    };
    void load(0);
    return () => {
      active = false;
      stop();
      clearTimeout(retry);
    };
  }, [key, track, version, cached]);
  return cached;
}
