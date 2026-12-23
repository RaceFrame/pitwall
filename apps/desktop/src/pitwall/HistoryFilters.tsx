import { formatSessionTypeLower } from '@pitwall/core';
import { fmtTime, useT } from '@pitwall/ui';
import type { RecordedSessionSummary as Row } from '@pitwall/analysis';

const keys = [
  'source',
  'trackName',
  'carName',
  'gameVersion',
  'sessionType',
  'weather',
] as const;
type Key = (typeof keys)[number];
export type Filters = Partial<Record<Key, string>>;
const raw = (s: Row, key: Key) => String(s[key] ?? 'unknown');

export function filteredHistory(rows: Row[], filters: Filters) {
  return rows.filter((s) =>
    keys.every((key) => !filters[key] || filters[key] === raw(s, key)),
  );
}

export function HistoryFilters({
  rows,
  filters,
  onChange,
  count,
}: {
  rows: Row[];
  count?: number;
  filters: Filters;
  onChange: (filters: Filters) => void;
}) {
  const { t, locale } = useT();
  return (
    <details
      className="card history-filters"
      open={Object.values(filters).some(Boolean) || undefined}
    >
      <summary>
        {t('local.filters')} · {count ?? filteredHistory(rows, filters).length} /{' '}
        {rows.length}
      </summary>
      <div>
        {keys.map((key) => (
          <label key={key}>
            {t(`local.${key}`)}
            <select
              value={filters[key] || ''}
              onChange={(e) => onChange({ ...filters, [key]: e.target.value })}
            >
              <option value="">{t('local.all')}</option>
              {[...new Map(rows.map((s) => [raw(s, key), s]))]
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([value, s]) => (
                  <option key={value} value={value}>
                    {value === 'unknown'
                      ? t('local.unknown')
                      : key === 'weather'
                        ? t(`local.${s.weather ?? 'unknown'}`)
                        : key === 'sessionType'
                          ? formatSessionTypeLower(s.sessionType, locale)
                          : key === 'source'
                            ? value.toUpperCase()
                            : value}
                  </option>
                ))}
            </select>
          </label>
        ))}
        <button className="btn ghost" onClick={() => onChange({})}>
          {t('local.reset')}
        </button>
      </div>
    </details>
  );
}

export function HistoryTrend({
  times,
  excluded,
}: {
  times: Row[];
  excluded: number;
}) {
  const { t } = useT();
  const first = times[0]?.referenceLapMs;
  const last = times.at(-1)?.referenceLapMs;
  return (
    <div className="history-trend">
      {times.length > 1 && first && last ? (
        <strong>
          {t('local.trend')}{' '}
          <span className="mono">
            {fmtTime(first / 1000)} → {fmtTime(last / 1000)} (
            {last > first ? '+' : ''}
            {((last - first) / 1000).toFixed(3)} s)
          </span>
        </strong>
      ) : null}
      {excluded > 0 && <strong>{t('local.excluded', { n: excluded })}</strong>}
      <span>{t('local.limits')}</span>
    </div>
  );
}
