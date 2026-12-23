import { usableLap, type RecordedSession } from '@pitwall/analysis';

export function bestContribution(
  s: RecordedSession,
  since: number,
  sessionKey: string,
) {
  if (s.source !== 'lmu') return null;
  const best = s.laps
    .filter(
      (l) =>
        (l.startedAtMs ?? s.startedAtMs) > since &&
        usableLap(l) &&
        l.lapTimeMs >= 5000 &&
        l.samples.length >= 30 &&
        l.samples[0].d <= 0.12 &&
        l.samples[l.samples.length - 1].d >= 0.88,
    )
    .sort((a, b) => a.lapTimeMs - b.lapTimeMs)[0];
  if (!best) return null;
  const { source, trackName, carName, sessionType, trackTempC, airTempC } = s;
  return {
    version: 1,
    source,
    sessionKey,
    trackName,
    carName,
    sessionType,
    trackTempC,
    airTempC,
    valid: true,
    lapTimeMs: best.lapTimeMs,
    samples: best.samples.map(
      ({
        d,
        t,
        spd,
        rpm,
        g,
        thr,
        brk,
        steer,
        fuel,
        tFl,
        tFr,
        tRl,
        tRr,
        ve,
        soc,
        x,
        z,
      }) => ({
        d,
        t,
        spd,
        rpm,
        g,
        thr,
        brk,
        steer,
        fuel,
        tFl,
        tFr,
        tRl,
        tRr,
        ve,
        soc,
        x,
        z,
      }),
    ),
  };
}
