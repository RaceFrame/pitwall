import { useMemo, useState } from 'react';
import { fmtTime, useT } from '@pitwall/ui';
import { usableLap, type RecordedSession } from '@pitwall/analysis';
import {
  calculateFuelStrategy,
  raceDemand,
  type SessionBaseline,
  deriveBaselineFromSession,
} from './fuelStrategy';
import { LmuBenchmark } from './LmuBenchmark';

export function RaceCenter({
  plannedRace,
  session,
  pbMs,
  demo,
}: {
  plannedRace?: import('./dailySchedule').Start;
  session: RecordedSession;
  pbMs: number | null;
  demo: boolean;
}) {
  const { t } = useT();

  const [target, setTarget] = useState(103);
  const { laps, baseline } = useMemo(() => {
    const laps = session.laps.filter(
      (l) => l.lapTimeMs >= 15000 && usableLap(l),
    );
    const baseline = deriveBaselineFromSession({
      ...session,
      laps: laps.filter((l) => l.fuelUsedL < 40),
    });
    return { laps, baseline };
  }, [session]);
  const limit = pbMs == null ? null : Math.round((pbMs * target) / 100);
  const within = new Set(
    laps.filter((l) => limit != null && l.lapTimeMs <= limit),
  );
  const met = within.size;
  let streak = 0,
    longest = 0;
  for (const [index, lap] of session.laps.entries()) {
    if (!within.has(lap)) {
      streak = 0;
      continue;
    }
    streak =
      lap.lapNumber === session.laps[index - 1]?.lapNumber + 1 ? streak + 1 : 1;
    longest = Math.max(longest, streak);
  }
  return (
    <div className="dp-grid">
      <div className="dp-stack">
        <section className="card dp-coach">
          <div className="dp-label">{t('race.practiceTarget')}</div>
          <h3>{session.trackName}</h3>
          <p>
            {t('race.tempSummary', {
              car: session.carName,
              trackTemp: session.trackTempC,
              airTemp: session.airTempC,
            })}
          </p>
          {limit != null && pbMs != null ? (
            <>
              <div className="dp-row">
                {[101, 103, 105].map((percent) => (
                  <button
                    key={percent}
                    className={
                      'btn ' + (target === percent ? 'primary' : 'ghost')
                    }
                    aria-pressed={target === percent}
                    onClick={() => setTarget(percent)}
                  >
                    {percent}%
                  </button>
                ))}
              </div>
              <p>{t('race.runThreeClean')}</p>
              <b className="mono dp-time">{fmtTime(limit / 1000)}</b>
              <p>
                {t('race.slowerThanPb', {
                  pct: target - 100,
                  pb: fmtTime(pbMs / 1000),
                })}
              </p>
              <div className="dp-track">
                <div
                  style={{
                    width: (laps.length ? (met / laps.length) * 100 : 0) + '%',
                  }}
                />
              </div>
              <p>{t('race.lapsWithinTarget', { met, total: laps.length })}</p>
              <div className="dp-row">
                <strong>{t('race.bestStreak')}</strong>
                <b>
                  {longest === 1
                    ? t('race.consecutiveLap', { n: longest })
                    : t('race.consecutiveLaps', { n: longest })}
                </b>
              </div>
              {longest >= 3 && (
                <p>
                  {target > 101
                    ? t('race.targetNextPace')
                    : t('race.targetFullStint')}
                </p>
              )}
            </>
          ) : (
            <p>{t('race.completeValidTarget')}</p>
          )}
        </section>
        <LmuBenchmark session={session} pbMs={pbMs} demo={demo} />
      </div>
      <RacePlan plannedRace={plannedRace} baseline={baseline} />
    </div>
  );
}

export function RacePlan({
  plannedRace,
  baseline,
}: {
  plannedRace?: import('./dailySchedule').Start;
  baseline?: SessionBaseline | null;
}) {
  const { t } = useT();
  const [mode, setMode] = useState<'timed' | 'laps'>('timed');
  const [minutes, setMinutes] = useState(String(plannedRace?.minutes ?? 30));
  const [laps, setLaps] = useState('20');
  const [tank, setTank] = useState('');
  const [margin, setMargin] = useState('1');
  const [lapTime, setLapTime] = useState(String(baseline?.lapTimeSec ?? ''));
  const [fuel, setFuel] = useState(String(baseline?.fuelPerLapL ?? ''));
  const [energy, setEnergy] = useState(String(baseline?.vePerLapPct ?? 0));
  const cfg = {
    mode,
    raceMinutes: Number(minutes),
    raceLaps: Number(laps),
    lapTimeSec: mode === 'laps' ? undefined : Number(lapTime),
    fuelPerLapL: Number(fuel),
    vePerLapPct: energy === '' ? NaN : Number(energy),
    marginLaps: margin === '' ? NaN : Number(margin),
    baselineLabel: baseline?.label ?? '',
  };
  const demand = raceDemand(cfg);
  const plan = calculateFuelStrategy({ ...cfg, tankCapacityL: Number(tank) });
  const fields = [
    mode === 'timed'
      ? ([t('race.durationMin'), minutes, setMinutes, 1, 1440, 1] as const)
      : ([t('prerace.raceLaps'), laps, setLaps, 1, 10000, 1] as const),
    [t('race.reserveLaps'), margin, setMargin, 0, 5, 0.5],
    [t('race.tankL'), tank, setTank, 5, 250, 0.1],
    [t('prerace.lapTimeSec'), lapTime, setLapTime, 10, 86400, 0.1],
    [t('prerace.fuelPerLap'), fuel, setFuel, 0.1, 250, 0.01],
    [t('prerace.vePerLap'), energy, setEnergy, 0, 100, 0.1],
  ] as const;
  const manual =
    !baseline ||
    Number(lapTime) !== baseline.lapTimeSec ||
    Number(fuel) !== baseline.fuelPerLapL ||
    Number(energy) !== baseline.vePerLapPct;
  return (
    <section className="card race-plan">
      <div className="dp-row">
        <h3>
          {plannedRace
            ? plannedRace.name + ' · ' + plannedRace.minutes + ' min'
            : t('race.estimateTitle')}
        </h3>
        <button
          className="btn ghost"
          onClick={() => setMode(mode === 'timed' ? 'laps' : 'timed')}
        >
          {t(
            mode === 'timed' ? 'prerace.switchToLaps' : 'prerace.switchToTimed',
          )}
        </button>
      </div>
      {plannedRace &&
        (mode === 'laps' || cfg.raceMinutes !== plannedRace.minutes) && (
          <p>{t('race.customDurationNotice')}</p>
        )}
      {!baseline && <p>{t('race.needFuelLap')}</p>}
      <p>{manual ? t('plan.manual') : t('race.basedOnValid')}</p>
      <div className="race-fields">
        {fields.map(([label, value, set, min, max, step]) =>
          set === setLapTime && mode === 'laps' ? null : (
            <label key={label}>
              {label}
              <input
                type="number"
                value={value}
                min={min}
                max={max}
                step={step}
                placeholder={set === setTank ? t('common.optional') : undefined}
                onChange={(e) => set(e.target.value)}
              />
            </label>
          ),
        )}
      </div>
      <div aria-live="polite">
        {demand && (plan || !tank) ? (
          <>
            <div className="dp-label">
              {t('race.estimatedFuelHeader', {
                laps: demand.estimatedLaps,
                reserve: cfg.marginLaps,
              })}
            </div>
            <b className="mono dp-time">{demand.totalFuelL.toFixed(1)} L</b>
            <p className="mono">
              {mode === 'timed'
                ? minutes +
                  ' min × 60 / ' +
                  lapTime +
                  ' s ≈ ' +
                  demand.estimatedLaps +
                  ' · '
                : ''}
              ({demand.estimatedLaps} + {margin}) × {fuel} L
            </p>
            {plan ? (
              <>
                <div className="dp-row dp-axis">
                  <strong>{t('race.startFuel')}</strong>
                  <b className="mono">{plan.startingFuelL.toFixed(1)} L</b>
                </div>
                <div className="dp-row dp-axis">
                  <strong>{t('race.estimatedStops')}</strong>
                  <b className="mono">{plan.pitStops}</b>
                </div>
                <p>
                  {t(
                    plan.stintLapsByVe != null &&
                      plan.stintLapsByVe < plan.stintLapsByFuel
                      ? 'race.stintLimitVe'
                      : 'race.stintLimitTank',
                    { laps: plan.effectiveStintLaps },
                  )}
                </p>
              </>
            ) : (
              <p>{t('race.enterTankHint')}</p>
            )}
          </>
        ) : (
          <p role="status">{t('plan.error')}</p>
        )}
      </div>
      <p>{t('plan.assumptions')}</p>
      <p>{t('race.rulesDisclaimer')}</p>
    </section>
  );
}
