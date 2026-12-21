import { memo, useMemo, useState } from 'react';
import {
  buildSmoothSvgPath,
  formatRelativeTime,
  generateDemoSession,
  isCompleteLap,
  projectTrackPoints,
  sanitizeLapSamples,
  summarizeSession,
  type RecordedSession,
  type RecordedSessionSummary as Row,
} from '@pitwall/analysis';
import { fmtTime, Icon } from '@pitwall/ui';
import { CoachCard } from './CoachCard';
import { comboHistory, driverMetrics } from './driverMetrics';
import './driverHome.css';

const time = (ms?: number | null) => (ms == null ? '—' : fmtTime(ms / 1000));
export interface Recording {
  session: RecordedSession;
  history: Row[];
}
function Pace({
  laps,
  times,
}: {
  laps: RecordedSession['laps'];
  times: Row[];
}) {
  const [mode, setMode] = useState<'laps' | 'sessions'>(
    times.length >= 2 ? 'sessions' : 'laps',
  );
  const [hover, setHover] = useState<number | null>(null);
  const values =
    mode === 'laps'
      ? laps
          .slice(-16)
          .map((l) => ({ ms: l.lapTimeMs, label: 'L' + l.lapNumber }))
      : times
          .slice(-12)
          .map((t) => ({
            ms: t.referenceLapMs!,
            label: new Date(t.startedAtMs).toLocaleDateString(undefined, {
              day: 'numeric',
              month: 'short',
            }),
          }));
  const low = Math.min(...values.map((v) => v.ms)),
    high = Math.max(...values.map((v) => v.ms));
  const points = values.map(({ ms }, i) => ({
    x: values.length === 1 ? 245 : 14 + (i * 462) / (values.length - 1),
    y: high === low ? 57 : 15 + (84 * (ms - low)) / (high - low),
  }));
  const line = points.map((p) => p.x + ',' + p.y).join(' ');
  const selected =
    hover != null && values[hover]
      ? hover
      : values.findIndex((v) => v.ms === low);
  return (
    <section className="card home-pace">
      <div className="home-heading">
        <h3>Pace trend</h3>
        <div className="home-tabs">
          {(['laps', 'sessions'] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={mode === key}
              onClick={() => {
                setHover(null);
                setMode(key);
              }}
            >
              {key === 'laps' ? 'Laps' : 'Sessions'}
            </button>
          ))}
        </div>
      </div>
      {values.length < 2 ? (
        <p>
          {mode === 'laps'
            ? 'Complete two valid laps to compare your pace.'
            : 'Save two sessions with valid laps in this car at this track to see your progress.'}
        </p>
      ) : (
        <>
          <div className="home-caption">
            {mode === 'laps' ? 'Valid laps' : 'Session bests'} · faster times at
            the top
          </div>
          <div className="home-plot" onMouseLeave={() => setHover(null)}>
            <svg
              viewBox="0 0 490 114"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="home-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor="var(--accent)" stopOpacity=".24" />
                  <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[15, 57, 99].map((y) => (
                <path
                  key={y}
                  d={'M0 ' + y + 'h490'}
                  stroke="var(--line-2)"
                  strokeDasharray="4 5"
                />
              ))}
              <polygon
                points={'14,114 ' + line + ' 476,114'}
                fill="url(#home-fill)"
              />
              <polyline
                points={line}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="2.5"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {points.map(({ x, y }, i) => (
              <button
                type="button"
                key={i}
                style={{ left: x / 4.9 + '%', top: y / 1.14 + '%' }}
                data-active={i === selected}
                aria-label={values[i].label + ' ' + time(values[i].ms)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                onMouseEnter={() => setHover(i)}
                onClick={() => setHover(i)}
              />
            ))}
          </div>
          <div className="home-heading mono">
            <span>{values[0].label}</span>
            <b>
              {selected >= 0 && values[selected].ms === low ? 'Best · ' : ''}
              {values[selected].label}　{time(values[selected].ms)}
            </b>
            <span>{values[values.length - 1].label}</span>
          </div>
        </>
      )}
    </section>
  );
}

interface Props {
  recording: Recording | null;
  onAnalysis: (id: string) => void;
  onProfile: (id: string) => void;
  onRace: (id: string) => void;
}
export const DriverHome = memo(function DriverHome({
  recording,
  onAnalysis,
  onProfile,
  onRace,
}: Props) {
  const demo = !recording;
  const { session, history } = useMemo(() => {
    if (recording) return recording;
    const sample = generateDemoSession();
    return { session: sample, history: [summarizeSession(sample)] };
  }, [recording]);
  const {
    history: matching,
    times,
    pb,
  } = useMemo(() => comboHistory(session, history), [session, history]);
  const { axes, best } = useMemo(
    () => driverMetrics(session, pb?.referenceLapMs ?? null),
    [session, pb],
  );
  const complete = useMemo(() => session.laps.filter(isCompleteLap), [session]);
  const valid = complete.filter((l) => l.valid && l.lapTimeMs >= 5000);
  const points = useMemo(
    () =>
      projectTrackPoints(
        sanitizeLapSamples((best ?? complete[0])?.samples ?? []),
        360,
        196,
        16,
      ),
    [best, complete],
  );
  const route = useMemo(() => buildSmoothSvgPath(points), [points]);
  return (
    <div className="driver-home">
      <section className="card home-hero">
        <div className="home-intro">
          <div className="home-eyebrow">
            <i />
            {demo ? 'Demo session' : 'Latest stint'} <span> / </span>{' '}
            {demo
              ? 'Sample telemetry'
              : formatRelativeTime(session.startedAtMs)}
          </div>
          <h2>{session.trackName.replace(/ \(Demo\)$/, '')}</h2>
          <div className="home-car">
            {session.carName} <span>·</span> {session.sessionType}
          </div>
          <div className="home-actions">
            <button
              className="btn primary"
              onClick={() => onAnalysis(session.id)}
            >
              <Icon name="inputs" size={16} />
              {demo ? 'Explore demo report' : 'Review stint'}
            </button>
            <button className="btn" onClick={() => onRace(session.id)}>
              Plan a race
              <Icon name="chevron" size={15} />
            </button>
          </div>
        </div>
        {points.length > 2 && (
          <svg
            className="home-track"
            viewBox="0 0 360 196"
            role="img"
            aria-label="Recorded racing line"
          >
            <path
              d={route}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="10"
              opacity=".14"
            />
            <path
              d={route}
              fill="none"
              stroke="var(--accent)"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="3.5"
            />
            <circle
              cx={points[0].x}
              cy={points[0].y}
              r="5"
              fill="white"
              stroke="#092230"
              strokeWidth="2"
            />
          </svg>
        )}
        <div className="home-stats">
          {[
            [demo ? 'Demo best' : 'Personal best', time(pb?.referenceLapMs)],
            ['Stint best', time(best?.lapTimeMs)],
            ['Valid laps', valid.length + ' / ' + complete.length],
            ['Sessions', String(matching.length)],
          ].map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <strong className="mono">{value}</strong>
            </div>
          ))}
        </div>
      </section>
      <div className="home-panels">
        <CoachCard session={session} history={history} demo={demo} />
        <Pace key={session.id} laps={valid} times={times} />
      </div>
      <section className="card home-skills">
        <div className="home-heading">
          <h3>Driving skills</h3>
          <button className="btn ghost" onClick={() => onProfile(session.id)}>
            Driver Profile <Icon name="chevron" size={15} />
          </button>
        </div>
        <div className="home-axes">
          {axes.map((a) => (
            <div key={a.label} title={a.detail}>
              <div className="home-heading">
                <span>{a.label}</span>
                <b className="mono">{a.score ?? '—'}</b>
              </div>
              <div className="home-bar">
                <div
                  style={{
                    width: (a.score ?? 0) + '%',
                    background:
                      a.score != null && a.score < 65
                        ? 'var(--warn)'
                        : 'var(--accent)',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
});
