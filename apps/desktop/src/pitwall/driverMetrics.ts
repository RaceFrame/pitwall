import {
  buildStintReport,
  isCompleteLap,
  type RecordedSession,
  type RecordedSessionSummary,
} from '@pitwall/analysis';

export function comboKey(
  s: Pick<RecordedSession, 'source' | 'trackName' | 'carName'>,
) {
  return JSON.stringify([
    s.source,
    s.trackName.trim().toLowerCase(),
    s.carName.trim().toLowerCase(),
  ]);
}

export function personalLap(s: RecordedSession) {
  return s.laps
    .filter((l) => l.valid && l.lapTimeMs >= 5000 && isCompleteLap(l))
    .sort((a, b) => a.lapTimeMs - b.lapTimeMs)[0];
}

export function comboHistory(
  s: RecordedSession,
  list: RecordedSessionSummary[],
) {
  const key = comboKey(s);
  const history = list
    .filter((row) => comboKey(row) === key)
    .sort((a, b) => a.startedAtMs - b.startedAtMs);
  const times = history.filter(
    (row) => row.referenceLapMs != null && row.referenceLapMs >= 5000,
  );
  const pb = times.reduce<RecordedSessionSummary | undefined>(
    (best, row) =>
      !best || row.referenceLapMs! < best.referenceLapMs! ? row : best,
    undefined,
  );
  return { history, times, pb };
}

function variation(values: number[]) {
  if (values.length < 2) return null;
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  return (
    (Math.sqrt(
      values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length,
    ) /
      mean) *
    100
  );
}

export function driverMetrics(session: RecordedSession, pbMs: number | null) {
  const best = personalLap(session);
  const report = buildStintReport(session, best, undefined);
  const valid = session.laps.filter(
    (l) => l.valid && l.lapTimeMs >= 5000 && isCompleteLap(l),
  );
  const fuel = variation(
    valid.map((l) => l.fuelUsedL).filter((n) => n > 0.05 && n < 40),
  );
  const energy = variation(
    valid
      .map((l) => (l.samples[0]?.ve ?? NaN) - (l.samples.at(-1)?.ve ?? NaN))
      .filter((n) => n > 0 && n <= 100),
  );
  const burn = energy ?? fuel;
  const tyres = valid
    .map((l) => l.samples.at(-1)!)
    .map((s) => [s.tFl, s.tFr, s.tRl, s.tRr])
    .filter((t) => t.every((n) => n > 0 && n < 200))
    .map((t) => t.reduce((a, b) => a + b) / 4);
  const temp = variation(tyres);
  const management = [burn, temp].filter((v): v is number => v != null);
  const score = (n: number) => Math.round(Math.max(0, Math.min(100, n)));
  const axis = (id: string) => report.axes.find((a) => a.id === id)!;
  const gap =
    best && pbMs ? (Math.max(0, best.lapTimeMs - pbMs) / pbMs) * 100 : null;
  const axes = [
    {
      label: 'Pace',
      score: gap == null ? null : score(100 - gap * 10),
      detail:
        gap == null
          ? 'Set a valid lap'
          : '+' + gap.toFixed(2) + '% vs personal best',
      goal: 'Aim for three clean laps within 1% of your personal best.',
    },
    {
      label: 'Braking',
      score: report.brakeSpreadM == null ? null : axis('braking').score,
      detail:
        report.brakeSpreadM == null
          ? 'Repeat a braking zone'
          : axis('braking').detail,
      goal: 'Use one fixed brake marker for three laps. Aim for less than 5 m of spread.',
    },
    {
      label: 'Consistency',
      score: report.stdDevMs == null ? null : axis('consistency').score,
      detail:
        report.stdDevMs == null
          ? 'Record two valid laps'
          : axis('consistency').detail,
      goal: 'Run a five-lap stint and keep the lap time spread below 0.5 s.',
    },
    {
      label: 'Management',
      score: management.length
        ? score(
            100 - (5 * management.reduce((a, b) => a + b)) / management.length,
          )
        : null,
      detail:
        [
          burn != null &&
            (energy != null ? 'VE' : 'Fuel') + ' ±' + burn.toFixed(1) + '%',
          temp != null && 'Tyre temp ±' + temp.toFixed(1) + '%',
        ]
          .filter(Boolean)
          .join(' · ') || 'Need repeated sensor readings',
      goal: 'Repeat the same lift points for three laps and compare consumption and tyre temperatures.',
    },
    {
      label: 'Clean laps',
      score: report.completeLapCount
        ? score((100 * valid.length) / report.completeLapCount)
        : null,
      detail:
        valid.length + ' / ' + report.completeLapCount + ' complete laps valid',
      goal: 'Bank three valid laps in a row before pushing the limits.',
    },
  ];
  const ranked = axes
    .filter((a) => a.score != null)
    .sort((a, b) => a.score! - b.score!);
  return {
    axes,
    strong: ranked.length > 1 ? ranked.at(-1) : undefined,
    focus: ranked[0],
    best,
  };
}
