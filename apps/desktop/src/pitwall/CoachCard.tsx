import { useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { t as translate, type Locale } from '@pitwall/core';
import { fmtTime, useT } from '@pitwall/ui';
import {
  buildCoaching,
  sameConditions,
  summarizeSession,
  evaluateGoal,
  type Coaching,
  type RecordedSession,
  type RecordedSessionSummary as Row,
} from '@pitwall/analysis';
import { comboKey } from './driverMetrics';
import './coach.css';

function objective(goal: Coaching, locale: Locale) {
  if (goal.exercise)
    return translate(
      'coach.cornerObjective',
      {
        corner: goal.exercise.corner.place ? goal.exercise.corner.place.turn+' · '+goal.exercise.corner.place.name : goal.exercise.corner.index,
        sec: (goal.exercise.targetMs / 1000).toFixed(3),
      },
      locale,
    );
  return goal.targetLapMs == null
    ? translate('coach.completeThreeClean', undefined, locale)
    : translate(
        'coach.lapTimeUnder',
        { time: fmtTime(goal.targetLapMs / 1000) },
        locale,
      );
}
function instruction(goal: Coaching, locale: Locale) {
  const corner = goal.exercise?.corner;
  if (!corner)
    return goal.targetLapMs == null
      ? translate('coach.instr.baseline', undefined, locale)
      : translate('coach.instr.stayWithin1', undefined, locale);
  if (corner.focus === 'braking')
    return translate('coach.instr.braking', undefined, locale);
  if (corner.focus === 'apex')
    return translate('coach.instr.apex', undefined, locale);
  if ((corner.throttleDelayM ?? 0) >= 5)
    return translate('coach.instr.throttle', undefined, locale);
  if (corner.exitSpeedDeltaKmh <= -4)
    return translate('coach.instr.exit', undefined, locale);
  return translate('coach.instr.default', undefined, locale);
}
interface Props {
  session: RecordedSession;
  history: Row[];
  demo?: boolean;
  replay?: (ref: number, cmp: number, corner: number) => void;
}
export function CoachCard({ session, history, demo = false, replay }: Props) {
  const { locale, intlLocale, t } = useT();
  const goal = useMemo(() => buildCoaching(session, locale), [session, locale]);
  const context = useMemo(() => summarizeSession(session), [session]);
  const previous = demo
    ? undefined
    : history
        .filter(
          (row) =>
            row.startedAtMs < session.startedAtMs &&
            row.id !== session.id &&
            sameConditions(context, row),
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
          comboKey(record) === comboKey(session) &&
          sameConditions(context, summarizeSession(record));
        setLoaded({
          row: previous,
          goal: matches ? buildCoaching(record, locale) : null,
        });
      })
      .catch(() => {
        if (active) setLoaded({ row: previous, goal: null });
      });
    return () => {
      active = false;
    };
  }, [previous, session, locale, context]);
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
    <section className="card stint-coach" aria-label={t('coach.aria')}>
      <div className="coach-line">
        <strong className="coach-label">
          {t('coach.label')}
          {demo ? t('coach.demoSuffix') : ''}
        </strong>
        {goal.score != null && (
          <strong className="mono">
            {t('coach.stintScore', { score: goal.score })}{' '}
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
                {t('coach.pts', { delta: `${delta > 0 ? '+' : ''}${delta}` })}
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
                ? t('coach.goalReached')
                : progress.measured
                  ? t('coach.previousGoal')
                  : t('coach.noComparableLaps')}{' '}
              · {objective(prior, locale)}
            </strong>
            <span>
              {new Date(previous.startedAtMs).toLocaleDateString(intlLocale)}
            </span>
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
              {t('coach.bestRun', {
                bestRun: progress.bestRun,
                reps: prior.repetitions,
                hits: progress.hits,
                measured: progress.measured,
              })}
            </span>
            {pace != null && (
              <span className="mono">
                {t('coach.bestLapDelta', {
                  delta: `${pace > 0 ? '+' : ''}${pace.toFixed(3)}`,
                })}
              </span>
            )}
          </div>
        </div>
      )}
      {prior === null && <span>{t('coach.prevUnavailable')}</span>}
      {goal.score == null ? (
        <p>{t('local.insufficient')}</p>
      ) : (
        <>
          <div className="coach-line">
            <div>
              <div className="coach-label">
                {t('coach.nextSessionReps', { reps: goal.repetitions })}
              </div>
              <h3>{objective(goal, locale)}</h3>
            </div>
            {drill && replay && (
              <button
                className="btn primary"
                onClick={() =>
                  replay(drill.refIndex, drill.exampleIndex, drill.corner.index)
                }
              >
                {t('coach.replayCorner', { corner: drill.corner.place?.turn ?? drill.corner.index })}
              </button>
            )}
          </div>
          {drill && (
            <p>
              {t('coach.drillSummary', {
                count: drill.occurrences,
                refLap: session.laps[drill.refIndex].lapNumber,
                exampleLap: session.laps[drill.exampleIndex].lapNumber,
                loss: (drill.typicalLossMs / 1000).toFixed(3),
                summary: drill.corner.summary,
              })}
            </p>
          )}
          <p>{instruction(goal, locale)}</p>
          {drill && <p>{t('local.scope')}</p>}
        </>
      )}
    </section>
  );
}
