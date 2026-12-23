import { useMemo } from 'react';
import { formatSessionTypeLower } from '@pitwall/core';
import { fmtTime, useT } from '@pitwall/ui';
import type {
  RecordedSession,
  RecordedSessionSummary as Row,
} from '@pitwall/analysis';
import { comboKey, driverMetrics } from './driverMetrics';
import { ReferencePicker, useChallenge } from './ReferencePicker';
import { sessionWeather } from '@pitwall/analysis';
import { LmuBenchmark } from './LmuBenchmark';
import { CoachCard } from './CoachCard';
import { DriverTrends } from './DriverTrends';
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
  const { intlLocale, t } = useT();
  if (times.length < 2)
    return (
      <p>
        {t('driverHome.needTwoSessions')}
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
        aria-label={t('driverProfile.bestValidAria')}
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
              {new Date(s.startedAtMs).toLocaleString(intlLocale)} ·{' '}
              {time(s.referenceLapMs)}
            </title>
          </circle>
        ))}
      </svg>
      <div className="dp-row">
        <span>{new Date(times[0].startedAtMs).toLocaleDateString(intlLocale)}</span>
        <span>
          {new Date(times[times.length - 1].startedAtMs).toLocaleDateString(intlLocale)}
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
  const { locale, intlLocale, t } = useT();
  const target = useChallenge({...session,weather:sessionWeather(session)});
  const { axes, strong, focus, best } = useMemo(
    () => driverMetrics(session, pbMs, locale,demo?undefined:target?.lapTimeMs),
    [session, pbMs, locale,demo,target],
  );
  const combos = new Map(summaries.map((row) => [comboKey(row), row]));
  return (
    <div className="dp">
      <div className="dp-row">
        <div className="dp-label">
          {demo ? t('driverProfile.demoSource') : t('driverProfile.localSource')} ·{' '}
          {session.source.toUpperCase()}
        </div>
        <button className="btn primary" onClick={onAnalyze}>
          {t('driverProfile.analyzeSession')}
        </button>
      </div>
      <div className="dp-select">
        <select
          aria-label={t('driverProfile.selectComboAria')}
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
          aria-label={t('driverProfile.selectSessionAria')}
          value={session.id}
          onChange={(e) => onSelect(e.target.value)}
        >
          {[...history].reverse().map((s) => (
            <option key={s.id} value={s.id}>
              {new Date(s.startedAtMs).toLocaleString(intlLocale)} ·{' '}
              {formatSessionTypeLower(s.sessionType, locale)} ·{' '}
              {time(s.referenceLapMs)}
            </option>
          ))}
        </select>
      </div>
      {!demo && !race && session.source === 'lmu' && (
        <>
          <ReferencePicker session={session} expanded />
          <DriverTrends
            key={session.id + '-' + target?.id}
            session={session}
            target={target}
            history={history}
          />
        </>
      )}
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
              <h3>{t('driverHome.drivingSkills')}</h3>
              <span>{t('driverProfile.selectedSessionScore')}</span>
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
              <summary>{t('driverProfile.howScoresWork')}</summary>
              <p>{t('driverProfile.scoresExplain1')}</p>
              <p>{t('driverProfile.scoresExplain2')}</p>
            </details>
          </section>
          <div className="dp-stack">
            <section className="card dp-row">
              <div>
                <div className="dp-label">{t(demo ? 'driverHome.demoBest' : 'driverHome.personalBest')}</div>
                <b className="mono dp-time">{time(pbMs)}</b>
              </div>
              <div>
                <div className="dp-label">{t('driverProfile.sessionBest')}</div>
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
                    {t('driverProfile.strength', { label: strong.label })}{' '}
                    <b className="mono">{strong.score}/100</b>
                  </span>
                )}
              </>
            ) : (
              <section className="card dp-coach">
                <div className="dp-label">{t('driverProfile.nextSession')}</div>
                <h3>
                  {focus && focus.score! < 95
                    ? t('driverProfile.focusOn', { axis: focus.label.toLowerCase() })
                    : t('driverProfile.buildLongerStint')}
                </h3>
                <p>
                  {!focus || axes.filter((a) => a.score != null).length < 3
                    ? t('driverProfile.recordThreeLaps')
                    : focus.score! < 95
                      ? focus.goal
                      : t('driverProfile.holdPaceFive')}
                </p>
                {strong && strong.score! >= 75 && (
                  <span>
                    {t('driverProfile.strength', { label: strong.label })}{' '}
                    <b className="mono">{strong.score}/100</b>
                  </span>
                )}
              </section>
            )}
            <section className="card">
              <div className="dp-row">
                <h3>{t('driverProfile.lapTimeHistory')}</h3>
                <span>
                  {t('driverProfile.sessionsRatio', {
                    times: times.length,
                    total: history.length,
                  })}
                </span>
              </div>
              <p>{t('driverProfile.bestValidCaption')}</p>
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
