import { useMemo, useState } from 'react';
import { fmtTime, useT } from '@pitwall/ui';
import { isCompleteLap, type RecordedSession } from '@pitwall/analysis';
import {
  calculateFuelStrategy,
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
  const [minutes, setMinutes] = useState(String(plannedRace?.minutes ?? 30));
  const [tank, setTank] = useState('');
  const [margin, setMargin] = useState('1');
  const [target, setTarget] = useState(103);
  const { laps, baseline } = useMemo(() => {
    const laps = session.laps.filter(
      (l) => l.valid && l.lapTimeMs >= 15000 && isCompleteLap(l),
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
  const duration = Number(minutes),
    capacity = Number(tank),
    extra = Number(margin);
  const validRace =
    Number.isInteger(duration) &&
    duration >= 1 &&
    duration <= 1440 &&
    margin !== '' &&
    extra >= 0 &&
    extra <= 5;
  const validTank =
    capacity >= 5 &&
    capacity <= 250 &&
    capacity >= (baseline?.fuelPerLapL ?? 0);
  const estimate =
    baseline && validRace
      ? calculateFuelStrategy({
          mode: 'timed',
          raceMinutes: duration,
          raceLaps: 1,
          lapTimeSec: baseline.lapTimeSec,
          fuelPerLapL: baseline.fuelPerLapL,
          vePerLapPct: baseline.vePerLapPct,
          tankCapacityL: validTank ? capacity : 250,
          marginLaps: extra,
          baselineLabel: baseline.label,
        })
      : null;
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
              <p>
                {t('race.lapsWithinTarget', { met, total: laps.length })}
              </p>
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
      <section className="card">
        <h3>
          {plannedRace
            ? plannedRace.name + ' · ' + plannedRace.minutes + ' min'
            : t('race.estimateTitle')}
        </h3>
        {plannedRace && duration !== plannedRace.minutes && (
          <p>{t('race.customDurationNotice')}</p>
        )}
        {baseline ? (
          <>
            <p>{t('race.basedOnValid')}</p>
            {[
              [t('race.avgLap'), fmtTime(baseline.lapTimeSec)],
              [t('race.fuelPerLap'), baseline.fuelPerLapL.toFixed(2) + ' L'],
              [
                t('race.vePerLap'),
                baseline.vePerLapPct
                  ? baseline.vePerLapPct.toFixed(1) + '%'
                  : t('common.unavailable'),
              ],
            ].map(([label, value]) => (
              <div key={label} className="dp-row dp-axis">
                <span>{label}</span>
                <strong className="mono">{value}</strong>
              </div>
            ))}
            <div className="race-fields">
              <label>
                {t('race.durationMin')}
                <input
                  type="number"
                  min="1"
                  max="1440"
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                />
              </label>
              <label>
                {t('race.reserveLaps')}
                <input
                  type="number"
                  min="0"
                  max="5"
                  step="0.5"
                  value={margin}
                  onChange={(e) => setMargin(e.target.value)}
                />
              </label>
              <label>
                {t('race.tankL')}
                <input
                  type="number"
                  min="5"
                  max="250"
                  placeholder={t('common.optional')}
                  value={tank}
                  onChange={(e) => setTank(e.target.value)}
                />
              </label>
            </div>
            {estimate ? (
              <div aria-live="polite">
                <div className="dp-label">
                  {t('race.estimatedFuelHeader', {
                    laps: estimate.estimatedLaps,
                    reserve: extra,
                  })}
                </div>
                <b className="mono dp-time">
                  {estimate.totalFuelL.toFixed(1)} L
                </b>
                {validTank ? (
                  <>
                    <div className="dp-row dp-axis">
                      <strong>{t('race.startFuel')}</strong>
                      <b className="mono">
                        {estimate.startingFuelL.toFixed(1)} L
                      </b>
                    </div>
                    <div className="dp-row dp-axis">
                      <strong>{t('race.estimatedStops')}</strong>
                      <b className="mono">{estimate.pitStops}</b>
                    </div>
                    {estimate.pitStops > 0 && (
                      <p>
                        {estimate.limitingFactor === 'virtualEnergy'
                          ? t('race.stintLimitVe', { laps: estimate.effectiveStintLaps })
                          : t('race.stintLimitTank', { laps: estimate.effectiveStintLaps })}
                      </p>
                    )}
                  </>
                ) : (
                  <p>{t('race.enterTankHint')}</p>
                )}
                <p>{t('race.rulesDisclaimer')}</p>
              </div>
            ) : (
              <p>{t('race.invalidInputs')}</p>
            )}
          </>
        ) : (
          <p>{t('race.needFuelLap')}</p>
        )}
      </section>
    </div>
  );
}
