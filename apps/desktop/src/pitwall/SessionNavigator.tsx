import { useMemo, useState, type ReactNode } from 'react';
import { formatSessionTypeLower } from '@pitwall/core';
import {
  AnalysisDialog,
  SIM_BADGE_META,
  type RecordedSessionSummary as Row,
} from '@pitwall/analysis';
import { fmtTime, Icon, useT } from '@pitwall/ui';
import {
  filteredHistory,
  HistoryFilters,
  type Filters,
} from './HistoryFilters';
import './sessionNavigator.css';

type Props = {
  rows: Row[];
  currentId: string;
  onSelect: (id: string) => void;
  onRefresh: () => void;
  onDelete: (id: string) => void;
  actions?: ReactNode;
  reference?: ReactNode;
  demo: boolean;
};

const normalize = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function SessionNavigator({
  rows,
  currentId,
  onSelect,
  onRefresh,
  onDelete,
  actions,
  reference,
  demo,
}: Props) {
  const { t, locale, intlLocale } = useT();
  const [dialog, setDialog] = useState<'sessions' | 'actions' | null>(null);
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<Filters>({});
  const date = useMemo(
    () =>
      new Intl.DateTimeFormat(intlLocale, {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
    [intlLocale],
  );
  const index = rows.findIndex((s) => s.id === currentId);
  const current = rows[index];
  const older = index < 0 ? undefined : rows[index + 1];
  const newer = rows[index - 1];
  const describe = (s: Row) =>
    [
      date.format(s.startedAtMs),
      formatSessionTypeLower(s.sessionType, locale),
      s.lapCount + ' ' + t(s.lapCount === 1 ? 'common.lap' : 'common.laps'),
    ].join(' · ');
  function select(row: Row) {
    setDialog(null);
    if (row.id !== currentId) onSelect(row.id);
  }
  function step(row: Row | undefined, back: boolean) {
    const label = t(back ? 'analysis.older' : 'analysis.newer');
    return (
      <button
        type="button"
        className="sn-step"
        disabled={!row}
        aria-label={label}
        title={
          row
            ? label +
              ' · ' +
              row.trackName +
              ' · ' +
              date.format(row.startedAtMs)
            : label
        }
        onClick={() => row && select(row)}
      >
        <Icon
          name="chevron"
          size={17}
          style={back ? { transform: 'rotate(180deg)' } : undefined}
        />
      </button>
    );
  }
  const matches = useMemo(() => {
    if (dialog !== 'sessions') return [];
    const keywords = normalize(query).split(/\s+/);
    return filteredHistory(rows, filters).filter((s) => {
      const text = normalize(
        [
          s.trackName,
          s.carName,
          s.source,
          SIM_BADGE_META[s.source]?.name,
          date.format(s.startedAtMs),
          formatSessionTypeLower(s.sessionType, locale),
        ].join(' '),
      );
      return keywords.every((term) => text.includes(term));
    });
  }, [rows, filters, query, date, locale, dialog]);
  return (
    <div className="sn">
      {!demo && (
        <div className="sn-picker">
          <button
            type="button"
            className="sn-change"
            aria-haspopup="dialog"
            onClick={() => {
              setQuery('');
              setFilters({});
              setDialog('sessions');
            }}
          >
            {t('analysis.change')} <Icon name="chevronD" size={16} />
          </button>
          {rows.length > 1 && (
            <>
              {step(older, true)}
              {step(newer, false)}
            </>
          )}
        </div>
      )}
      <div
        className="sn-identity"
        role="status"
        aria-label={t('analysis.current')}
      >
        {current && (
          <>
            <strong title={current.trackName + ' · ' + current.carName}>
              {current.trackName} <span>· {current.carName}</span>
            </strong>
            <span>
              {demo ? t('analysis.demoData') : current.source.toUpperCase()} ·{' '}
              {describe(current)}
            </span>
          </>
        )}
      </div>
      <div className="sn-tools">
        {reference}
        {actions && (
          <button
            type="button"
            className="btn ghost sn-export"
            title={t('analysis.actions')}
            aria-label={t('analysis.actions')}
            aria-haspopup="dialog"
            onClick={() => setDialog('actions')}
          >
            <Icon name="link" size={16} />
            <span>{t('analysis.actions')}</span>
          </button>
        )}
      </div>
      {dialog === 'actions' && (
        <AnalysisDialog
          title={t('analysis.actions')}
          onClose={() => setDialog(null)}
        >
          <div className="sn-options">
            {current && (
              <strong>
                {current.trackName} · {date.format(current.startedAtMs)}
              </strong>
            )}
            <div
              className="sn-actions"
              onClick={(e) => {
                if ((e.target as Element).closest('button')) setDialog(null);
              }}
            >
              {actions}
            </div>
          </div>
        </AnalysisDialog>
      )}
      {dialog === 'sessions' && (
        <AnalysisDialog
          title={t('analysis.sessionsTitle')}
          wide
          onClose={() => setDialog(null)}
        >
          <div className="sn-library">
            <div className="sn-search">
              <label>
                <Icon name="search" size={17} />
                <input
                  ref={(el) => {
                    if (el) el.autofocus = true;
                  }}
                  type="search"
                  aria-label={t('analysis.search')}
                  placeholder={t('analysis.search')}
                  spellCheck={false}
                  value={query}
                  onChange={(e) => setQuery(e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' &&
                      matches.length === 1 &&
                      !e.nativeEvent.isComposing
                    )
                      select(matches[0]);
                  }}
                />
              </label>
              <button className="btn" onClick={onRefresh}>
                {t('common.refresh')}
              </button>
            </div>
            <HistoryFilters
              rows={rows}
              count={matches.length}
              filters={filters}
              onChange={(next) => {
                setFilters(next);
                if (!Object.keys(next).length) setQuery('');
              }}
            />
            <div className="sn-list">
              {matches.map((s) => (
                <div
                  key={s.id}
                  className={'sn-row' + (s === current ? ' active' : '')}
                >
                  <button
                    type="button"
                    className="pair-record"
                    aria-pressed={s === current}
                    onClick={() => select(s)}
                  >
                    <div>
                      <strong>{s.trackName}</strong> · {s.carName}
                      <span>
                        {s.source.toUpperCase()} · {describe(s)} ·{' '}
                        {t(`local.${s.weather ?? 'unknown'}`)}
                      </span>
                    </div>
                    <b className="mono">
                      {s.referenceLapMs
                        ? fmtTime(s.referenceLapMs / 1000)
                        : '—'}
                    </b>
                    <Icon
                      name={s === current ? 'check' : 'chevron'}
                      size={18}
                    />
                  </button>
                  <button
                    type="button"
                    className="sn-delete"
                    title={t('analysis.deleteSession')}
                    aria-label={
                      t('analysis.deleteSession') +
                      ' · ' +
                      s.trackName +
                      ' · ' +
                      date.format(s.startedAtMs)
                    }
                    onClick={() => {
                      if (
                        window.confirm(
                          s.trackName +
                            ' · ' +
                            s.carName +
                            ' · ' +
                            date.format(s.startedAtMs) +
                            '\n' +
                            t('analysis.confirmDelete'),
                        )
                      ) {
                        setDialog(null);
                        onDelete(s.id);
                      }
                    }}
                  >
                    {t('common.delete')}
                  </button>
                </div>
              ))}
              {!matches.length && (
                <div className="sn-empty" role="status">
                  {t('local.none')}
                  <button
                    className="btn"
                    onClick={() => {
                      setQuery('');
                      setFilters({});
                    }}
                  >
                    {t('local.reset')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </AnalysisDialog>
      )}
    </div>
  );
}
