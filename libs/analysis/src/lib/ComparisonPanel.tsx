import { formatSessionTypeLower } from '@pitwall/core';
import { useT } from '@pitwall/ui';
import type {
  RecordedLap,
  RecordedSessionSummary as Row,
} from './analysisUtils';
import type { CornerBreakdown } from './stintReport';

export function ComparisonPanel({
  a,
  b,
  isDemo,
  reference,
  cmp,
  loss,
  reason,
  inspect,
  compact,
  single,
  replay,
}: {
  a?: RecordedLap;
  b?: RecordedLap;
  isDemo: boolean;
  reference: Row;
  cmp: Row;
  loss?: CornerBreakdown;
  reason: 'blocked' | 'need' | null;
  inspect: (d: number) => void;
  compact?: boolean;
  single?: boolean;
  replay: (index: number) => void;
}) {
  const { locale, intlLocale, t } = useT();
  function context(side: 'A' | 'B', lap: RecordedLap, row: Row) {
    return (
      <div className="pair-line">
        <b>{t('local.choice', { side, lap: lap.lapNumber })}</b>
        <span>
          {row.source.toUpperCase()} · {row.trackName} · {row.carName} ·{' '}
          {formatSessionTypeLower(row.sessionType, locale)}
        </span>
        <span>
          {new Date(lap.startedAtMs ?? row.startedAtMs).toLocaleString(
            intlLocale,
            { dateStyle: 'short', timeStyle: 'short' },
          )}{' '}
          {!isDemo && (
            <>
              · {t('local.gameVersion')} {row.gameVersion ?? '—'} ·{' '}
              {t('local.weather')} {t(`local.${lap.weather ?? 'unknown'}`)}
            </>
          )}
          {' · '}
          {row.trackTempC != null &&
            row.airTempC != null &&
            t('analysis.trackAirTemps', {
              track: Math.round(row.trackTempC),
              air: Math.round(row.airTempC),
            })}
        </span>
      </div>
    );
  }
  const details = (
    <>
      <strong>{t('local.pair')}</strong>
      <div className="pair-context">
        {a && context('A', a, reference)}
        {b && b !== a && context('B', b, cmp)}
      </div>
      {compact && <span>{t('local.scope')}</span>}
    </>
  );
  return (
    <section className={'card pair-panel' + (compact ? ' compact' : '')}>
      {!compact && details}
      {reason ? (
        <span role="status" className="pair-warning">
          {compact && single ? t('analysis.single') : t(`local.${reason}`)}
        </span>
      ) : (
        <>
          {!isDemo &&
            (!a?.weather ||
              !b?.weather ||
              !reference.gameVersion ||
              !cmp.gameVersion) && (
              <span className="pair-warning">{t('local.gaps')}</span>
            )}
          {loss ? (
            <div className="pair-action">
              <div>
                <strong>
                  {t(
                    compact
                      ? reference.id === cmp.id
                        ? 'analysis.loss'
                        : 'analysis.pastLoss'
                      : 'local.evidence',
                    {
                      a: a?.lapNumber ?? '',
                      b: b?.lapNumber ?? '',
                      n: loss.place
                        ? loss.place.turn + ' · ' + loss.place.name
                        : loss.index,
                      loss: loss.deltaS.toFixed(3),
                    },
                  )}
                </strong>
                <div>{loss.summary}</div>
                {t(
                  loss.focus === 'braking'
                    ? 'coach.instr.braking'
                    : loss.focus === 'apex'
                      ? 'coach.instr.apex'
                      : (loss.throttleDelayM ?? 0) >= 5
                        ? 'coach.instr.throttle'
                        : 'coach.instr.exit',
                )}
              </div>
              <div className="pair-buttons">
                <button
                  className="btn primary"
                  onClick={() =>
                    inspect(
                      loss.focus === 'braking'
                        ? (loss.refBrakeD ?? loss.apexD)
                        : loss.apexD,
                    )
                  }
                >
                  {t('local.inspect', { n: loss.place?.turn ?? loss.index })}
                </button>
                {compact && (
                  <button className="btn" onClick={() => replay(loss.index)}>
                    {t('analysis.watch', { n: loss.place?.turn ?? loss.index })}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <span>{t('local.noAdvice')}</span>
          )}
          {!compact && <span>{t('local.scope')}</span>}
        </>
      )}
      {compact && (
        <details className="pair-conditions">
          <summary>{t('analysis.details')}</summary>
          {details}
        </details>
      )}
    </section>
  );
}
