import { useMemo } from 'react';
import { fmtTime } from '@pitwall/ui';
import type {
  RecordedSession,
  RecordedSessionSummary as Row,
} from '@pitwall/analysis';
import { comboKey, driverMetrics } from './driverMetrics';
import { LmuBenchmark } from './LmuBenchmark';
import { CoachCard } from './CoachCard';
import { RaceCenter } from './RaceCenter';
import './driverProfile.css';

const time = (ms?: number | null) => (ms == null ? '—' : fmtTime(ms / 1000));
function Radar({ axes }: { axes: ReturnType<typeof driverMetrics>['axes'] }) {
  const point = (i: number, r: number) => {
    const a = (i * Math.PI * 2) / 5;
    return [190 + Math.sin(a) * r, 138 - Math.cos(a) * r];
  };
  const ring = (r: number) =>
    axes.map((_, i) => point(i, r).join(',')).join(' ');
  return (
    <svg viewBox="0 0 380 270" aria-hidden="true">
      {[25, 50, 75, 100].map((r) => (
        <polygon
          key={r}
          points={ring(r)}
          fill="var(--accent)"
          fillOpacity=".025"
          stroke="var(--line-2)"
        />
      ))}
      {axes.map((a, i) => (
        <line
          key={a.label}
          x1="190"
          y1="138"
          x2={point(i, 100)[0]}
          y2={point(i, 100)[1]}
          stroke="var(--line-2)"
        />
      ))}
      {axes.every((a) => a.score != null) && (
        <polygon
          points={axes.map((a, i) => point(i, a.score!).join(',')).join(' ')}
          fill="var(--accent)"
          fillOpacity=".17"
          stroke="var(--accent)"
          strokeWidth="2"
        />
      )}
      {axes.map((a, i) => (
        <g key={a.label}>
          {a.score != null && (
            <circle
              cx={point(i, a.score)[0]}
              cy={point(i, a.score)[1]}
              r="4"
              fill="var(--accent)"
            />
          )}
          <text
            x={point(i, 137)[0]}
            y={point(i, 129)[1] + 7}
            textAnchor="middle"
            fill="var(--tx-1)"
            fontSize="13"
            fontWeight="600"
          >
            {a.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

function Progress({ times, id }: { times: Row[]; id: string }) {
  if (times.length < 2)
    return (
      <p>
        Save two sessions with valid laps in this car at this track to see your
        progress.
      </p>
    );
  const values = times.map((s) => s.referenceLapMs!);
  const fastest = Math.min(...values),
    slowest = Math.max(...values);
  const point = (i: number) => [
    10 + (i * 580) / (values.length - 1),
    fastest === slowest
      ? 50
      : 10 + (80 * (values[i] - fastest)) / (slowest - fastest),
  ];
  const delta = (values[values.length - 1] - values[0]) / 1000;
  return (
    <>
      <div className="dp-row">
        <span>
          {time(values[0])} → {time(values[values.length - 1])}
        </span>
        <b
          className="mono"
          style={{ color: delta <= 0 ? 'var(--good)' : 'var(--warn)' }}
        >
          {delta > 0 ? '+' : ''}
          {delta.toFixed(3)} s
        </b>
      </div>
      <svg
        viewBox="0 0 600 100"
        role="img"
        aria-label="Best valid lap per session, fastest at the top"
      >
        {[10, 50, 90].map((y) => (
          <path
            key={y}
            d={'M10 ' + y + 'h580'}
            stroke="var(--line-2)"
            strokeDasharray="4 4"
          />
        ))}
        <polyline
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2"
          points={times.map((_, i) => point(i).join(',')).join(' ')}
        />
        {times.map((s, i) => (
          <circle
            key={s.id}
            cx={point(i)[0]}
            cy={point(i)[1]}
            r={s.id === id ? 6 : 3}
            fill={s.id === id ? 'white' : 'var(--accent)'}
          >
            <title>
              {new Date(s.startedAtMs).toLocaleString()} ·{' '}
              {time(s.referenceLapMs)}
            </title>
          </circle>
        ))}
      </svg>
      <div className="dp-row">
        <span>{new Date(times[0].startedAtMs).toLocaleDateString()}</span>
        <span>
          {new Date(times[times.length - 1].startedAtMs).toLocaleDateString()}
        </span>
      </div>
    </>
  );
}

interface Props {
  race?: boolean;
  plannedRace?: import('./dailySchedule').Start;
  session: RecordedSession;
  history: Row[];
  times: Row[];
  summaries: Row[];
  pbMs: number | null;
  demo: boolean;
  onSelect: (id: string) => void;
  onAnalyze?: () => void;
}
export function DriverProfile({
  race = false,
  plannedRace,
  session,
  history,
  times,
  summaries,
  pbMs,
  demo,
  onSelect,
  onAnalyze,
}: Props) {
  const { axes, strong, focus, best } = useMemo(
    () => driverMetrics(session, pbMs),
    [session, pbMs],
  );
  const combos = new Map(summaries.map((row) => [comboKey(row), row]));
  return (
    <div className="dp">
      <div className="dp-row">
        <div className="dp-label">
          {demo ? 'Demo · sample telemetry' : 'Local recordings'} ·{' '}
          {session.source.toUpperCase()}
        </div>
        <button className="btn primary" onClick={onAnalyze}>
          Analyze session →
        </button>
      </div>
      <div className="dp-select">
        <select
          aria-label="Simulator, track and car"
          value={comboKey(session)}
          onChange={(e) => {
            const key = e.target.value;
            const latest = summaries.find((s) => comboKey(s) === key);
            if (latest) onSelect(latest.id);
          }}
        >
          {[...combos].map(([key, row]) => (
            <option key={key} value={key}>
              {row.source.toUpperCase()} · {row.trackName} / {row.carName}
            </option>
          ))}
        </select>
        <select
          aria-label="Recorded session"
          value={session.id}
          onChange={(e) => onSelect(e.target.value)}
        >
          {[...history].reverse().map((s) => (
            <option key={s.id} value={s.id}>
              {new Date(s.startedAtMs).toLocaleString()} · {s.sessionType} ·{' '}
              {time(s.referenceLapMs)}
            </option>
          ))}
        </select>
      </div>
      {race ? (
        <RaceCenter
          key={JSON.stringify([
            session.id,
            plannedRace?.at,
            plannedRace?.minutes,
          ])}
          plannedRace={plannedRace}
          session={session}
          pbMs={pbMs}
          demo={demo}
        />
      ) : (
        <div className="dp-grid">
          <section className="card">
            <div className="dp-row">
              <h3>Driving skills</h3>
              <span>Selected session · /100</span>
            </div>
            <Radar axes={axes} />
            {axes.map((a) => (
              <div className="dp-axis" key={a.label}>
                <div className="dp-row">
                  <strong>{a.label}</strong>
                  <span>{a.detail}</span>
                  <b className="mono">{a.score ?? '—'}</b>
                </div>
                <div className="dp-track">
                  {a.score != null && <div style={{ width: a.score + '%' }} />}
                </div>
              </div>
            ))}
            <details>
              <summary>How scores work</summary>
              <p>
                These are personal practice targets. Pace loses 10 points per
                percent behind your local best. Braking measures marker spread
                and consistency measures lap time spread. Clean laps shows the
                valid share of complete laps.
              </p>
              <p>
                Management measures variation in energy use (or fuel) and
                average end-of-lap tyre temperature. Each percentage point of
                average relative standard deviation costs 5 points. Conditions
                and warm-up affect this score. Missing readings are skipped.
              </p>
            </details>
          </section>
          <div className="dp-stack">
            <section className="card dp-row">
              <div>
                <div className="dp-label">Personal best</div>
                <b className="mono dp-time">{time(pbMs)}</b>
              </div>
              <div>
                <div className="dp-label">Session best</div>
                <strong className="mono dp-time">
                  {time(best?.lapTimeMs)}
                </strong>
              </div>
            </section>
            {session.source === 'lmu' ? (
              <>
                <CoachCard session={session} history={history} demo={demo} />
                {strong && strong.score! >= 75 && (
                  <span>
                    Strength · {strong.label}{' '}
                    <b className="mono">{strong.score}/100</b>
                  </span>
                )}
              </>
            ) : (
              <section className="card dp-coach">
                <div className="dp-label">Next session</div>
                <h3>
                  {focus && focus.score! < 95
                    ? 'Focus on ' + focus.label.toLowerCase()
                    : 'Build a longer stint'}
                </h3>
                <p>
                  {!focus || axes.filter((a) => a.score != null).length < 3
                    ? 'Record three complete, valid laps to establish your baseline.'
                    : focus.score! < 95
                      ? focus.goal
                      : 'Hold this pace over five consecutive valid laps.'}
                </p>
                {strong && strong.score! >= 75 && (
                  <span>
                    Strength · {strong.label}{' '}
                    <b className="mono">{strong.score}/100</b>
                  </span>
                )}
              </section>
            )}
            <section className="card">
              <div className="dp-row">
                <h3>Lap time history</h3>
                <span>
                  {times.length} / {history.length} sessions
                </span>
              </div>
              <p>Best valid lap per session · faster times at the top</p>
              <Progress times={times} id={session.id} />
            </section>
            <LmuBenchmark
              key={session.id}
              session={session}
              pbMs={pbMs}
              demo={demo}
            />
          </div>
        </div>
      )}
    </div>
  );
}
