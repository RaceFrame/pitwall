import { useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { fmtTime } from '@pitwall/ui';
import {
  buildCoaching,
  evaluateGoal,
  type Coaching,
  type RecordedSession,
  type RecordedSessionSummary as Row,
} from '@pitwall/analysis';
import { comboKey } from './driverMetrics';
import './coach.css';

function objective(goal: Coaching) {
  if (goal.exercise)
    return (
      'T' +
      goal.exercise.corner.index +
      ' in ' +
      (goal.exercise.targetMs / 1000).toFixed(3) +
      ' s or less'
    );
  return goal.targetLapMs == null
    ? 'Complete three clean laps'
    : 'Lap time ≤ ' + fmtTime(goal.targetLapMs / 1000);
}
function instruction(goal: Coaching) {
  const corner = goal.exercise?.corner;
  if (!corner)
    return goal.targetLapMs == null
      ? 'Set a baseline before working on individual corners.'
      : 'Stay within 1% of your best lap from this session.';
  if (corner.focus === 'braking')
    return 'Compare brake onset in the replay. Use the same trackside marker each lap.';
  if (corner.focus === 'apex')
    return 'Compare the line at turn-in and the minimum speed at the apex.';
  if ((corner.throttleDelayM ?? 0) >= 5)
    return 'Check when you unwind the steering and return to full throttle.';
  if (corner.exitSpeedDeltaKmh <= -4)
    return 'Compare your exit line and speed as the steering straightens.';
  return 'Compare the entry and exit lines in the replay. Aim to halve the gap.';
}
interface Props {
  session: RecordedSession;
  history: Row[];
  demo?: boolean;
  replay?: (ref: number, cmp: number, corner: number) => void;
}
export function CoachCard({ session, history, demo = false, replay }: Props) {
  const goal = useMemo(() => buildCoaching(session), [session]);
  const previous = demo
    ? undefined
    : history
        .filter(
          (row) =>
            row.startedAtMs < session.startedAtMs &&
            row.id !== session.id &&
            comboKey(row) === comboKey(session),
        )
        .reduce<
          Row | undefined
        >((last, row) => (!last || last.startedAtMs < row.startedAtMs ? row : last), undefined);
  const [loaded, setLoaded] = useState<{ row: Row; goal: Coaching | null }>();
  useEffect(() => {
    if (!previous || !('__TAURI_INTERNALS__' in window)) return;
    let active = true;
    void invoke<RecordedSession>('load_session', { id: previous.id })
      .then((record) => {
        if (!active) return;
        const matches =
          record.id === previous.id &&
          record.startedAtMs === previous.startedAtMs &&
          comboKey(record) === comboKey(session);
        setLoaded({
          row: previous,
          goal: matches ? buildCoaching(record) : null,
        });
      })
      .catch(() => {
        if (active) setLoaded({ row: previous, goal: null });
      });
    return () => {
      active = false;
    };
  }, [previous, session]);
  const prior = previous && loaded?.row === previous ? loaded.goal : undefined;
  const progress = useMemo(
    () => (prior ? evaluateGoal(prior, session) : null),
    [prior, session],
  );
  const delta =
    prior?.score != null && goal.score != null
      ? goal.score - prior.score
      : null;
  const pace =
    prior?.bestMs != null && goal.bestMs != null
      ? (goal.bestMs - prior.bestMs) / 1000
      : null;
  const drill = goal.exercise;
  return (
    <section className="card stint-coach" aria-label="PITWALL Coach">
      <div className="coach-line">
        <strong className="coach-label">
          PITWALL COACH{demo ? ' · DEMO' : ''}
        </strong>
        {goal.score != null && (
          <strong className="mono">
            Stint {goal.score}/100{' '}
            {delta != null && (
              <span
                style={{
                  color:
                    delta > 0
                      ? 'var(--good)'
                      : delta < 0
                        ? 'var(--warn)'
                        : 'var(--tx-1)',
                }}
              >
                {delta > 0 ? '+' : ''}
                {delta} pts
              </span>
            )}
          </strong>
        )}
      </div>
      {prior && progress && previous && (
        <div className="coach-progress">
          <div className="coach-line">
            <strong>
              {progress.achieved
                ? 'Goal reached'
                : progress.measured
                  ? 'Previous goal'
                  : 'No comparable laps'}{' '}
              · {objective(prior)}
            </strong>
            <span>{new Date(previous.startedAtMs).toLocaleDateString()}</span>
          </div>
          <div className="coach-track">
            <div
              style={{
                width:
                  Math.min(100, (progress.bestRun / prior.repetitions) * 100) +
                  '%',
              }}
            />
          </div>
          <div className="coach-line">
            <span>
              Best run {progress.bestRun} / {prior.repetitions} consecutive laps
              · {progress.hits} of {progress.measured} measured laps on target
            </span>
            {pace != null && (
              <span className="mono">
                Best lap {pace > 0 ? '+' : ''}
                {pace.toFixed(3)} s
              </span>
            )}
          </div>
        </div>
      )}
      {prior === null && <span>Previous recording unavailable.</span>}
      <div className="coach-line">
        <div>
          <div className="coach-label">
            Next session · {goal.repetitions} consecutive valid laps
          </div>
          <h3>{objective(goal)}</h3>
        </div>
        {drill && replay && (
          <button
            className="btn primary"
            onClick={() =>
              replay(drill.refIndex, drill.exampleIndex, drill.corner.index)
            }
          >
            Replay T{drill.corner.index}
          </button>
        )}
      </div>
      {drill && (
        <p>
          Lost at least 0.050 s on {drill.occurrences} laps versus this
          session’s best (L{session.laps[drill.refIndex].lapNumber}). Example L
          {session.laps[drill.exampleIndex].lapNumber} · +
          {(drill.typicalLossMs / 1000).toFixed(3)} s · {drill.corner.summary}
        </p>
      )}
      <p>{instruction(goal)}</p>
    </section>
  );
}
