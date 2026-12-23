import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { fmtTime, useOptionalReferenceLap, useT } from '@pitwall/ui';
import {
  AnalysisDialog,
  optimalPace,
  cornerLabel,
  downloadSessionJson,
  paceLaps,
  sessionWeather,
  type RecordedLap,
  type RecordedSession,
  type RecordedSessionSummary,
} from '@pitwall/analysis';
import { comboKey, personalLap } from './driverMetrics';
import {
  choiceId,
  eligible,
  referenceKey,
  usePreference,
} from './referenceChoice';
import {
  aiPin,
  aiForGain,
  adaptivePrefix,
  compatibleBest,
  externalPin,
  idealPin,
  importKey,
  importedLibrary,
  matchingImports,
  removeImport,
  importTarget,
  loadTarget,
  rankAi,
  sameModel,
  type AiRow,
  type Context,
} from './challenge';
import { personalReference, type LiveReference } from './useReferenceLapLoader';
import { ReferenceComparison } from './ReferenceComparison';
import { memoryKey, progressKey, readProgress } from './coachMemory';
import './reference.css';

function CoachStatus({
  context,
  target,
  session,
  personal,
  pinned,
}: {
  context: Context;
  target?: LiveReference | null;
  session?: RecordedSession;
  personal?: RecordedLap;
  pinned: boolean;
}) {
  const { t, locale, intlLocale } = useT();
  const live = useOptionalReferenceLap();
  const [raw] = usePreference(memoryKey);
  const saved = useMemo(
    () =>
      raw && session && personal
        ? personalReference(session, personal, pinned)
        : null,
    [raw, session, personal, pinned],
  );
  const ref = session ? (target ?? saved) : live;
  if (!ref || !('corners' in ref) || !Array.isArray(ref.corners)) return null;
  const focus = readProgress(
    progressKey(context, context.weather, ref),
    raw,
  )?.focus;
  const zone = focus && ref.corners.find((c) => c.index === focus.index);
  if (!focus || !zone) return null;
  const seconds = (n: number) =>
    n.toLocaleString(intlLocale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  return (
    <div className="pw-ref-row">
      <div>
        <small>{t('voice.focus')}</small>
        <strong>{cornerLabel(ref, zone, ref.corners.length, locale)}</strong>
      </div>
      <div className="mono">
        <p>
          {t('voice.splits', {
            initial: seconds(focus.initial),
            latest: seconds(focus.latest),
          })}
        </p>
        <p>
          {t('voice.goal', {
            goal: seconds(focus.initial / 2),
            n: focus.consecutive,
          })}
        </p>
      </div>
    </div>
  );
}

export function useChallenge(c: Context) {
  const [pin] = usePreference(referenceKey(comboKey(c)));
  const [loaded, setLoaded] = useState<{
    key: string;
    lap: LiveReference | null;
  }>();
  const {
    trackName,
    carName,
    gameVersion,
    weather,
    sessionType,
    source,
    carClass,
  } = c;
  const key = JSON.stringify([
    pin,
    trackName,
    carName,
    gameVersion,
    weather,
    sessionType,
    source,
    carClass,
  ]);
  useEffect(() => {
    if (!externalPin(pin)) return;
    let active = true;
    void loadTarget(pin, {
      trackName,
      carName,
      gameVersion,
      weather,
      sessionType,
      source,
      carClass,
    })
      .catch(() => null)
      .then((lap) => {
        if (active) setLoaded({ key, lap });
      });
    return () => {
      active = false;
    };
  }, [
    pin,
    key,
    trackName,
    carName,
    gameVersion,
    weather,
    sessionType,
    source,
    carClass,
  ]);
  return loaded?.key === key ? loaded.lap : undefined;
}

export const ReferencePicker = memo(function ReferencePicker({
  session,
  live,
  expanded = false,
}: {
  session?: RecordedSession;
  live?: Context;
  expanded?: boolean;
}) {
  const { t, intlLocale } = useT();
  const context = useMemo(
    () =>
      live ??
      (session ? { ...session, weather: sessionWeather(session) } : null),
    [live, session],
  );
  if (!context) throw Error('Missing reference context');
  const track = context.trackName;
  const [pin, select] = usePreference(referenceKey(comboKey(context)));
  const adaptive = pin.startsWith(adaptivePrefix);
  const adaptivePin = adaptive ? pin : '';
  const [rows, setRows] = useState<AiRow[]>([]);
  const [history, setHistory] = useState<RecordedSessionSummary[]>([]);
  const [refresh, reload] = useState(0);
  const [error, setError] = useState(false);
  const [badImport, setBadImport] = useState(false);
  const [full, setFull] = useState(false);
  const [gain, setGain] = useState(500);
  const [alias, setAlias] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const lmu = context.source === 'lmu';
  const ready =
    lmu &&
    !!context.gameVersion &&
    context.sessionType !== 'unknown' &&
    (context.weather === 'dry' || context.weather === 'wet');
  const active = useChallenge(context);
  const laps = useMemo(
    () =>
      session
        ? session.laps
            .map((lap, i) => ({ lap, id: choiceId(session, i) }))
            .filter(({ lap }) => eligible(lap))
        : [],
    [session],
  );
  const best = useMemo(
    () => (session ? personalLap(session) : undefined),
    [session],
  );
  const pace = useMemo(() => paceLaps(session?.laps ?? []), [session]);
  const optimal = useMemo(
    () => (ready && session ? optimalPace(session.laps) : null),
    [ready, session],
  );
  const [imported] = usePreference(importKey(context));
  const library = useMemo(() => {
    try {
      return importedLibrary(imported);
    } catch {
      return null;
    }
  }, [imported]);
  const files = useMemo(
    () => matchingImports(library ?? [], context),
    [library, context],
  );
  const hasRivals = rows.length > 0 || files.length > 0;
  useEffect(() => {
    if (!ready || !hasRivals || !('__TAURI_INTERNALS__' in window)) return;
    let active = true;
    void invoke<RecordedSessionSummary[]>('list_sessions')
      .then((list) => {
        if (active && Array.isArray(list)) setHistory(list);
      })
      .catch(() => {
        if (active) setHistory([]);
      });
    return () => {
      active = false;
    };
  }, [ready, track, session, refresh, adaptivePin, hasRivals]);
  useEffect(() => {
    if (!ready || !('__TAURI_INTERNALS__' in window)) return;
    let mounted = true;
    const update = async () => {
      try {
        const list = await invoke<AiRow[]>('list_ai_laps', { track });
        if (mounted && Array.isArray(list)) {
          setRows(list);
          setError(false);
        }
      } catch {
        if (mounted) setError(true);
      }
    };
    void update();
    const timer = window.setInterval(() => void update(), 15000);
    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, [track, refresh, ready]);
  const recordedBest = compatibleBest(history, context);
  const pb =
    best && best.weather === context.weather
      ? Math.min(best.lapTimeMs, recordedBest ?? Infinity)
      : recordedBest;
  const { pool, fastest, near, intermediate, suggested } = rankAi(
    rows,
    context,
    pb,
  );
  const human = files.filter((s) => pb && s.laps[0].lapTimeMs < pb).at(-1);
  const goal = best && aiForGain(pool, context, best.lapTimeMs, gain);
  const selected = pool.find((row) => aiPin(row) === pin);
  const other =
    pin &&
    !adaptive &&
    !laps.some((l) => l.id === pin) &&
    !selected &&
    !files.some((f) => f.id === pin) &&
    !(session && optimal && pin === idealPin(session));
  const remove = async () => {
    if (!window.confirm(t('ai.confirm'))) return;
    try {
      if (selected) await invoke('delete_ai_lap', { track, id: selected.id });
      if (pin.startsWith('import:')) {
        removeImport(context, pin);
      }
      select('');
      reload((n) => n + 1);
    } catch {
      setError(true);
    }
  };
  return (
    <section className="card pw-ref">
      <div className="pw-ref-row">
        <div>
          <div className="pw-ref-label">
            {lmu ? t('ai.heading') : t('ref.title')}
          </div>
          <strong>{context.carName}</strong> · {track}
        </div>
        {ready && (
          <button
            type="button"
            className="btn ghost"
            aria-label={t('ai.autoRefresh')}
            onClick={() => reload((v) => v + 1)}
          >
            ↻ {t('ai.found', { n: pool.length })}
          </button>
        )}
      </div>
      <div className="pw-ref-row pw-ref-choices">
        <select
          aria-label={t('ref.title')}
          value={adaptive ? adaptivePrefix : pin}
          onChange={(e) => {
            const value = e.currentTarget.value;
            select(
              value === adaptivePrefix
                ? adaptivePrefix + (suggested?.id ?? '')
                : value,
            );
          }}
        >
          <option value="">{t('ai.auto')}</option>
          {(ready || adaptive) && (
            <option value={adaptivePrefix}>{t('ai.adaptive')}</option>
          )}
          {other && (
            <option disabled value={pin}>
              {active
                ? active.label + ' · ' + fmtTime(active.lapTimeMs / 1000)
                : t('ref.other')}
            </option>
          )}
          {laps.length > 0 && (
            <optgroup label={t('ai.own')}>
              {laps.map(({ lap, id }) => (
                <option key={id} value={id}>
                  {t('ref.lap', { n: lap.lapNumber })} ·{' '}
                  {fmtTime(lap.lapTimeMs / 1000)}
                </option>
              ))}
              {session && optimal && (
                <option value={idealPin(session)}>
                  {t('ai.optimal')} · {fmtTime(optimal.lapTimeMs / 1000)}
                </option>
              )}
            </optgroup>
          )}
          {[true, false].map((exact) => {
            const choices = pool.filter((x) => sameModel(x, context) === exact);
            return choices.length ? (
              <optgroup
                key={String(exact)}
                label={t('ai.name') + ' · ' + t(exact ? 'ai.same' : 'ai.class')}
              >
                {choices.map((r) => (
                  <option key={r.id} value={aiPin(r)}>
                    {t('ai.name')} · {r.carName} · {fmtTime(r.lapTimeMs / 1000)}{' '}
                    · {r.trackTempC.toFixed(0)} °C
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
          {files.length > 0 && (
            <optgroup label={t('ai.human')}>
              {files.map((file) => (
                <option key={file.id} value={file.id}>
                  {file.alias || t('ai.human')} ·{' '}
                  {fmtTime(file.laps[0].lapTimeMs / 1000)}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        {near && (
          <button
            className={'btn ' + (pin === aiPin(near) ? 'primary' : 'ghost')}
            type="button"
            onClick={() => select(aiPin(near))}
          >
            {t('ai.near')}
          </button>
        )}
        {intermediate && (
          <button
            className={
              'btn ' + (pin === aiPin(intermediate) ? 'primary' : 'ghost')
            }
            type="button"
            onClick={() => select(aiPin(intermediate))}
          >
            {t('ai.intermediate')}
          </button>
        )}
        {fastest && (
          <button
            className={
              'btn ' +
              (pin === aiPin(fastest) && fastest !== near ? 'primary' : 'ghost')
            }
            type="button"
            onClick={() => select(aiPin(fastest))}
          >
            {t('ai.fast')}
          </button>
        )}
      </div>
      {ready && (suggested || adaptive || human) && (
        <div className="pw-ref-row pw-goal">
          {suggested && pb && !adaptive && (
            <button
              type="button"
              className="btn ghost"
              onClick={() => select(adaptivePrefix + suggested.id)}
            >
              {t('ai.adaptive')} · {suggested.carName} · −
              {((pb - suggested.lapTimeMs) / 1000).toLocaleString(intlLocale, {
                minimumFractionDigits: 3,
                maximumFractionDigits: 3,
              })}{' '}
              s
            </button>
          )}
          {adaptive && (
            <span>{t(active === null ? 'ai.waitAdaptive' : 'ai.follow')}</span>
          )}
          {human && (
            <button
              type="button"
              className="btn ghost"
              aria-pressed={pin === human.id}
              onClick={() => select(human.id)}
            >
              {t('ai.nextHuman')} · {fmtTime(human.laps[0].lapTimeMs / 1000)}
            </button>
          )}
        </div>
      )}
      {ready && goal && best && (
        <div className="pw-ref-row pw-goal">
          <label>
            {t('rival.goal')}
            <select
              aria-label={t('rival.goal')}
              value={gain}
              onChange={(e) => setGain(Number(e.currentTarget.value))}
            >
              {[250, 500, 1000, 1500, 2000].map((ms) => (
                <option key={ms} value={ms}>
                  −{(ms / 1000).toLocaleString(intlLocale)} s
                </option>
              ))}
            </select>
          </label>
          <span>
            {goal.carName} ·{' '}
            <b className="mono">{fmtTime(goal.lapTimeMs / 1000)}</b> ·{' '}
            {t('rival.actual', {
              n: ((best.lapTimeMs - goal.lapTimeMs) / 1000).toLocaleString(
                intlLocale,
                { minimumFractionDigits: 3, maximumFractionDigits: 3 },
              ),
            })}
          </span>
          <button
            type="button"
            className="btn ghost"
            aria-pressed={pin === aiPin(goal)}
            onClick={() => select(aiPin(goal))}
          >
            {t(pin === aiPin(goal) ? 'rival.active' : 'rival.choose')}
          </button>
        </div>
      )}
      {lmu && (
        <CoachStatus
          context={context}
          target={active}
          session={live ? undefined : session}
          personal={pin ? laps.find((item) => item.id === pin)?.lap : best}
          pinned={!!pin}
        />
      )}
      {pin.startsWith('import:') && active && <p>{t('ai.human')}</p>}
      {error && <p role="status">{t('ai.error')}</p>}
      {lmu && !ready && <p>{t('ai.version')}</p>}
      {ready && !pool.length && !error && <p>{t('ai.none')}</p>}
      {externalPin(pin) && (!adaptive || !ready) && active === null && (
        <p role="status" className="pw-ref-warn">
          {t('ai.unavailable')}
        </p>
      )}
      {active && (
        <>
          {active.kind === 'ai' && <p>{t('ai.physics')}</p>}
          {active.kind === 'ai' && !sameModel(active, context) && (
            <p className="pw-ref-warn">{t('ai.changed')}</p>
          )}
          <ReferenceComparison
            key={active.id + session?.id}
            session={session}
            reference={active}
            expanded={expanded}
          />
        </>
      )}
      {lmu && (
        <details>
          <summary>{t('ai.help')}</summary>
          {ready && (
            <div className="pw-ref-row pw-library">
              <input
                type="text"
                maxLength={48}
                aria-label={t('rival.name')}
                placeholder={t('rival.name')}
                value={alias}
                onChange={(e) => setAlias(e.currentTarget.value)}
              />
              <button
                type="button"
                className="btn ghost"
                onClick={() => input.current?.click()}
              >
                {t('ai.upload')}
              </button>
              {session && best && best.weather === context.weather && (
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() =>
                    downloadSessionJson({ ...session, laps: [best] })
                  }
                >
                  {t('rival.export')}
                </button>
              )}
            </div>
          )}
          {(!library || full) && (
            <p role="status" className="pw-ref-warn">
              {t(!library ? 'rival.damaged' : 'rival.full')}
            </p>
          )}
          <p>
            {t('ai.guide')} {t('ai.hint')}
          </p>
          {session && (
            <p>
              {t('ai.sample', { n: pace.length })}{' '}
              {pace.length < 3 ? t('ai.small') : ''}
            </p>
          )}
          <p>{t('ai.data')}</p>
          <div className="pw-ref-row">
            {ready && (
              <>
                <input
                  ref={input}
                  hidden
                  type="file"
                  accept=".json,application/json"
                  onChange={async (e) => {
                    const f = e.currentTarget.files?.[0];
                    e.currentTarget.value = '';
                    if (!f) return;
                    try {
                      if (f.size > 30000000) throw Error();
                      select(
                        importTarget(
                          await f.text(),
                          context,
                          alias.trim() || f.name.replace(/\.json$/i, ''),
                        ),
                      );
                      setAlias('');
                      setBadImport(false);
                      setFull(false);
                    } catch (reason) {
                      const quota =
                        reason instanceof DOMException &&
                        reason.name === 'QuotaExceededError';
                      setFull(quota);
                      setBadImport(!quota);
                    }
                  }}
                />
              </>
            )}
            {(selected || pin.startsWith('import:')) && (
              <button
                type="button"
                className="btn ghost"
                onClick={() => void remove()}
              >
                {t('ai.remove')}
              </button>
            )}
          </div>
          {badImport && <p role="status">{t('ai.badImport')}</p>}
        </details>
      )}
    </section>
  );
});

export function ReferenceButton(props: {
  session?: RecordedSession;
  live?: Context;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="btn ghost"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        {t('analysis.hud')}
      </button>
      {open && (
        <AnalysisDialog
          wide
          title={t('analysis.hud')}
          onClose={() => setOpen(false)}
        >
          <p className="pw-note">{t('analysis.hudHelp')}</p>
          <ReferencePicker {...props} expanded={!!props.session} />
        </AnalysisDialog>
      )}
    </>
  );
}
