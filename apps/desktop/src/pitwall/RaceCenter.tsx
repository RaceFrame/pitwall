import { useMemo, useState } from 'react';
import { fmtTime } from '@pitwall/ui';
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
          <div className="dp-label">Practice target · local personal best</div>
          <h3>{session.trackName}</h3>
          <p>
            {session.carName} · {session.trackTempC}°C track /{' '}
            {session.airTempC}°C air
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
              <p>Run three consecutive clean laps at or below</p>
              <b className="mono dp-time">{fmtTime(limit / 1000)}</b>
              <p>
                {target - 100}% slower than your personal best of{' '}
                {fmtTime(pbMs / 1000)}.
              </p>
              <div className="dp-track">
                <div
                  style={{
                    width: (laps.length ? (met / laps.length) * 100 : 0) + '%',
                  }}
                />
              </div>
              <p>
                {met} of {laps.length} valid laps within target in this session.
              </p>
              <div className="dp-row">
                <strong>Best streak</strong>
                <b>
                  {longest} consecutive {longest === 1 ? 'lap' : 'laps'}
                </b>
              </div>
              {longest >= 3 && (
                <p>
                  {target > 101
                    ? 'Target reached. Try the next faster pace.'
                    : 'Target reached. Aim to repeat it over a full stint.'}
                </p>
              )}
            </>
          ) : (
            <p>Complete a valid lap to set a personal pace target.</p>
          )}
        </section>
        <LmuBenchmark session={session} pbMs={pbMs} demo={demo} />
      </div>
      <section className="card">
        <h3>
          {plannedRace
            ? plannedRace.name + ' · ' + plannedRace.minutes + ' min'
            : 'Race estimate'}
        </h3>
        {plannedRace && duration !== plannedRace.minutes && (
          <p>Custom duration overrides the scheduled race length.</p>
        )}
        {baseline ? (
          <>
            <p>Based on valid laps with fuel readings in this session.</p>
            {[
              ['Average lap', fmtTime(baseline.lapTimeSec)],
              ['Fuel per lap', baseline.fuelPerLapL.toFixed(2) + ' L'],
              [
                'Virtual Energy per lap',
                baseline.vePerLapPct
                  ? baseline.vePerLapPct.toFixed(1) + '%'
                  : 'Unavailable',
              ],
            ].map(([label, value]) => (
              <div key={label} className="dp-row dp-axis">
                <span>{label}</span>
                <strong className="mono">{value}</strong>
              </div>
            ))}
            <div className="race-fields">
              <label>
                Duration (min)
                <input
                  type="number"
                  min="1"
                  max="1440"
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                />
              </label>
              <label>
                Reserve (laps)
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
                Tank (L)
                <input
                  type="number"
                  min="5"
                  max="250"
                  placeholder="Optional"
                  value={tank}
                  onChange={(e) => setTank(e.target.value)}
                />
              </label>
            </div>
            {estimate ? (
              <div aria-live="polite">
                <div className="dp-label">
                  Estimated fuel · {estimate.estimatedLaps} laps + {extra}{' '}
                  reserve
                </div>
                <b className="mono dp-time">
                  {estimate.totalFuelL.toFixed(1)} L
                </b>
                {validTank ? (
                  <>
                    <div className="dp-row dp-axis">
                      <strong>Start fuel</strong>
                      <b className="mono">
                        {estimate.startingFuelL.toFixed(1)} L
                      </b>
                    </div>
                    <div className="dp-row dp-axis">
                      <strong>Estimated stops</strong>
                      <b className="mono">{estimate.pitStops}</b>
                    </div>
                    {estimate.pitStops > 0 && (
                      <p>
                        Up to {estimate.effectiveStintLaps} laps per stint,
                        limited by{' '}
                        {estimate.limitingFactor === 'virtualEnergy'
                          ? 'Virtual Energy'
                          : 'tank capacity'}
                        .
                      </p>
                    )}
                  </>
                ) : (
                  <p>
                    Enter tank capacity (5–250 L) to estimate start fuel and
                    stops.
                  </p>
                )}
                <p>
                  Check your race rules and formation lap allowance. Pit time
                  and mandatory stops are excluded.
                </p>
              </div>
            ) : (
              <p>Enter 1–1,440 whole minutes and 0–5 reserve laps.</p>
            )}
          </>
        ) : (
          <p>
            Record a complete, valid lap with fuel consumption to estimate race
            distance and fuel.
          </p>
        )}
      </section>
    </div>
  );
}
