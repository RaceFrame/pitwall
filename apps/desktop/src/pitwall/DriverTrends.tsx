import { useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  cornerLabel,
  cornerTrends,
  drivingTip,
  estimateTrackLengthMetres,
  sameConditions,
  sanitizeLapSamples,
  sessionWeather,
  summarizeSession,
  type RecordedSession,
  type RecordedSessionSummary,
} from '@pitwall/analysis';
import { fmtTime, useT } from '@pitwall/ui';
import { comboKey, personalLap } from './driverMetrics';
import {
  choiceId,
  eligible,
  referenceKey,
  usePreference,
} from './referenceChoice';
import { instruction } from './voiceCoach';
import type { LiveReference } from './useReferenceLapLoader';

type Props = {
  session: RecordedSession;
  history: RecordedSessionSummary[];
  target?: LiveReference | null;
};

export function DriverTrends({ session, history, target }: Props) {
  const { t, locale, intlLocale } = useT();
  const [pin] = usePreference(referenceKey(comboKey(session)));
  const [multi, setMulti] = useState(false);
  const [focus, pick] = useState<number>();
  const [past, setPast] = useState<{ key: string; items: RecordedSession[] }>();
  const current = useMemo(() => summarizeSession(session), [session]);
  const weather = sessionWeather(session);
  const prior = useMemo(
    () =>
      history
        .filter(
          (s) =>
            s.id !== session.id &&
            s.startedAtMs < session.startedAtMs &&
            s.referenceLapMs != null &&
            sameConditions(s, current),
        )
        .sort((a, b) => b.startedAtMs - a.startedAtMs)
        .slice(0, 2),
    [history, session, current],
  );
  const key = JSON.stringify([session.id, ...prior.map((s) => s.id)]);
  const canCompare =
    !!session.gameVersion &&
    !!weather &&
    weather !== 'mixed' &&
    session.sessionType !== 'unknown';
  const includePast = canCompare && multi && prior.length > 0;
  useEffect(() => {
    if (!includePast || past?.key === key) return;
    let active = true;
    async function read() {
      const items: RecordedSession[] = [];
      for (const row of prior) {
        if (!active) return;
        try {
          const data = await invoke<RecordedSession>('load_session', {
            id: row.id,
          });
          if (
            data.id === row.id &&
            data.startedAtMs === row.startedAtMs &&
            sameConditions(summarizeSession(data), current)
          )
            items.push(data);
        } catch {
          /* Keep the current recording usable if an older file was removed. */
        }
      }
      if (active) setPast({ key, items });
    }
    void read();
    return () => {
      active = false;
    };
  }, [includePast, prior, current, key, past]);
  const ref = useMemo(() => {
    if (target) return target;
    const lap = pin
      ? session.laps.find((l, i) => eligible(l) && choiceId(session, i) === pin)
      : personalLap(session);
    if (!lap || lap.weather === 'mixed') return null;
    const samples = sanitizeLapSamples(lap.samples);
    return {
      trackName: session.trackName,
      samples,
      trackLengthM: estimateTrackLengthMetres(samples),
      lapTimeMs: lap.lapTimeMs,
    };
  }, [target, session, pin]);
  const older = includePast && past?.key === key ? past.items : undefined;
  const report = useMemo(
    () =>
      ref
        ? cornerTrends(
            ref,
            [session, ...(older ?? [])].flatMap((s) =>
              s.laps.filter((l) => l.weather === weather),
            ),
          )
        : null,
    [ref, session, older, weather],
  );
  if (!ref || !report || weather === 'mixed')
    return target === null ? (
      <section className="card dp-trends">
        <h3>{t('trend.title')}</h3>
        <p>{t('trend.emptyTarget')}</p>
      </section>
    ) : null;
  const name =
    target?.kind === 'ai'
      ? t('ai.name') + ' · ' + target.carName
      : target?.kind === 'import'
        ? t('ai.human') + ' · ' + target.label
        : target?.kind === 'optimal'
          ? t('ai.optimal')
          : t(pin ? 'trend.pinned' : 'trend.personal');
  const label = (item: (typeof report.trends)[number]) =>
    cornerLabel(ref, item.zone, report.zones, locale);
  const selected =
    report.trends.find((r) => r.zone.index === focus) ?? report.trends[0];
  const format = (
    num: number | null,
    places: number,
    unit: string,
    signed = false,
  ) =>
    num == null
      ? '—'
      : num.toLocaleString(intlLocale, {
          minimumFractionDigits: places,
          maximumFractionDigits: places,
          signDisplay: signed ? 'exceptZero' : 'auto',
        }) +
        ' ' +
        unit;
  const loading = includePast && !older;
  return (
    <section className="card dp-trends" aria-label={t('trend.title')}>
      <div className="dp-row">
        <h3>{t('trend.title')}</h3>
        {canCompare && prior.length > 0 && (
          <div className="dp-scope">
            {[false, true].map((value) => (
              <button
                type="button"
                className={'btn ' + (multi === value ? 'primary' : 'ghost')}
                key={String(value)}
                aria-pressed={multi === value}
                onClick={() => {
                  setMulti(value);
                  pick(undefined);
                }}
              >
                {t(value ? 'trend.history' : 'trend.session')}
              </button>
            ))}
          </div>
        )}
      </div>
      <p>
        {t('trend.context', {
          laps: report.count,
          sessions: 1 + (older?.length ?? 0),
          ref: name,
        })}{' '}
        · <strong className="mono">{fmtTime(ref.lapTimeMs / 1000)}</strong>
      </p>
      {older && older.length < prior.length && (
        <p role="status">{t('trend.partial')}</p>
      )}
      {loading ? (
        <p role="status">{t('trend.loading')}</p>
      ) : !selected ? (
        <p>{t(report.count < 3 ? 'trend.wait' : 'trend.empty')}</p>
      ) : (
        <div className="dp-trend-grid">
          <div className="dp-patterns">
            {report.trends.map((item) => (
              <button
                type="button"
                key={item.zone.index}
                aria-pressed={item === selected}
                onClick={() => pick(item.zone.index)}
              >
                <div className="dp-row">
                  <strong>{label(item)}</strong>
                  <span>
                    {t('trend.count', { n: item.hits, total: item.measured })}
                  </span>
                  <b className="mono">{format(item.typical, 2, 's', true)}</b>
                </div>
                <div className="dp-track">
                  <div
                    style={{ width: (100 * item.hits) / item.measured + '%' }}
                  />
                </div>
              </button>
            ))}
          </div>
          <div className="dp-action">
            <div className="dp-label">{t('trend.drill')}</div>
            <h3>{label(selected)}</h3>
            <p>
              {instruction(drivingTip(selected.pattern), locale)}{' '}
              {t('trend.goal', {
                n: (selected.typical / 2).toLocaleString(intlLocale, {
                  maximumFractionDigits: 2,
                }),
              })}
            </p>
            <dl>
              {[
                [t('trend.braking'), format(selected.brakeSpread, 1, 'm')],
                [t('trend.minimum'), format(selected.minGap, 0, 'km/h', true)],
                [t('trend.throttle'), format(selected.pickupTime, 1, 's')],
                [t('ai.exit'), format(selected.exitGap, 0, 'km/h', true)],
                [t('trend.variation'), format(selected.variation, 2, 's')],
              ].map(([field, value]) => (
                <div key={field}>
                  <dt>{field}</dt>
                  <dd className="mono">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
      <details>
        <summary>{t('trend.method')}</summary>
        <p>{t('trend.info')}</p>
        <p>{t('trend.measure')}</p>
      </details>
    </section>
  );
}
