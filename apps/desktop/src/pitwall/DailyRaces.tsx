import { useEffect, useMemo, useState } from 'react';
import { useT } from '@pitwall/ui';
import type { RecordedSessionSummary as Row } from '@pitwall/analysis';
import {
  cacheKey,
  customKey,
  matches,
  readCustom,
  readSchedule,
  starts,
  validSchedule,
  type Start,
} from './dailySchedule';
import './driverProfile.css';

const stamp = (at: number, intlLocale: string) =>
  new Date(at).toLocaleString(intlLocale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
const id = (s: Start) => JSON.stringify([s.name, s.track, s.at, s.custom]);
export type Plan = { race: Start; sessionId: string };
export function DailyRaces({
  rows,
  plan,
  onPlan,
}: {
  rows: Row[];
  plan: Plan | null;
  onPlan: (plan: Plan | null) => void;
}) {
  const { intlLocale, t } = useT();
  const [schedule, setSchedule] = useState(readSchedule);
  const [custom, setCustom] = useState(readCustom);
  const [now, setNow] = useState(Date.now);
  const [choice, setChoice] = useState(plan ? id(plan.race) : '');
  const [series, setSeries] = useState('');
  const [record, setRecord] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);
  const all = useMemo(
    () =>
      [...starts(schedule, now), ...custom.filter((s) => s.at > now)].sort(
        (a, b) => a.at - b.at,
      ),
    [schedule, custom, now],
  );
  const names = [...new Set(all.map((s) => s.name))].sort();
  const filter = names.includes(series) ? series : '';
  const options = filter ? all.filter((s) => s.name === filter) : all;
  const race = options.find((s) => id(s) === choice) ?? options[0];
  const candidates = race ? rows.filter((row) => matches(row, race)) : [];
  const selected = candidates.find((s) => s.id === record) ?? candidates[0];
  function choose(key: string) {
    setChoice(key);
    setRecord('');
    onPlan(null);
  }
  async function refresh() {
    setBusy(true);
    try {
      const res = await fetch('https://pitwalloverlay.com/lmu-daily.json', {
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw Error();
      const data = await res.json();
      if (
        !validSchedule(data) ||
        data.from < schedule.from ||
        Date.parse(data.until) <= Date.now() ||
        Date.parse(data.from) > Date.now()
      )
        throw Error();
      localStorage.setItem(cacheKey, JSON.stringify(data));
      setSchedule(data);
      setSeries('');
      choose('');
      setMessage(t('daily.calendarChecked'));
    } catch {
      setMessage(t('daily.noVerifiedUpdate'));
    } finally {
      setBusy(false);
    }
  }
  function save(list: Start[]) {
    setCustom(list);
    try {
      localStorage.setItem(customKey, JSON.stringify(list));
      setMessage('');
    } catch {
      setMessage(t('daily.storageUnavailable'));
    }
  }
  return (
    <section className="card dp daily">
      <div className="dp-row">
        <h3>{t('daily.title')}</h3>
        <button className="btn ghost" onClick={refresh} disabled={busy}>
          {busy ? t('daily.checking') : t('daily.checkUpdates')}
        </button>
      </div>
      <span>
        {t('daily.scheduleNote', {
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
        })}
      </span>
      {Date.parse(schedule.until) <= now && (
        <span role="status">{t('daily.expired')}</span>
      )}
      {race && (
        <>
          <div className="dp-select">
            <select
              aria-label={t('daily.filterSeriesAria')}
              value={filter}
              onChange={(e) => {
                setSeries(e.target.value);
                choose('');
              }}
            >
              <option value="">{t('daily.allSeries')}</option>
              {names.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
            <select
              aria-label={t('daily.dailyRaceAria')}
              value={id(race)}
              onChange={(e) => choose(e.target.value)}
            >
              {options.map((s) => (
                <option key={id(s)} value={id(s)}>
                  {stamp(s.at, intlLocale)} · {s.name} · {s.track} ({s.layout}) ·{' '}
                  {s.minutes} min{s.custom ? t('daily.savedTag') : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="dp-row">
            <div>
              <div className="dp-label">
                {race.track} · {race.layout} · {race.cars}
              </div>
              <h3>{race.name}</h3>
            </div>
            <b className="mono">
              {t('daily.startsInMin', {
                min: Math.ceil((race.at - now) / 60000),
              })}
            </b>
          </div>
          {selected ? (
            <>
              <span>{t('daily.chooseRecording')}</span>
              <select
                aria-label={t('daily.practiceRecordingAria')}
                value={selected.id}
                onChange={(e) => {
                  setRecord(e.target.value);
                  onPlan(null);
                }}
              >
                {candidates.map((s) => (
                  <option value={s.id} key={s.id}>
                    {s.carName} · {s.trackName} · {stamp(s.startedAtMs, intlLocale)}
                  </option>
                ))}
              </select>
              <button
                className="btn primary"
                onClick={() => {
                  if (race.at > Date.now()) {
                    setChoice(id(race));
                    onPlan({ race, sessionId: selected.id });
                  } else setNow(Date.now());
                }}
              >
                {t('daily.prepareRace', { min: race.minutes })}
              </button>
            </>
          ) : (
            <span>{t('daily.recordToPersonalize', { track: race.track })}</span>
          )}
          {race.custom && (
            <button
              className="btn ghost"
              onClick={() => {
                save(custom.filter((s) => id(s) !== id(race)));
                choose('');
              }}
            >
              {t('daily.removeSaved')}
            </button>
          )}
        </>
      )}
      <details>
        <summary>{t('daily.addFromRaceControl')}</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const fields = new FormData(form);
            const field = (k: string) => String(fields.get(k) ?? '').trim();
            const entry: Start = {
              name: field('name'),
              track: field('track'),
              layout: field('layout'),
              cars: field('cars'),
              minutes: Number(field('minutes')),
              at: new Date(field('time')).getTime(),
              offset: 0,
              interval: 1440,
              custom: true,
            };
            if (
              !(entry.at > Date.now()) ||
              !entry.name ||
              !entry.track ||
              !entry.cars ||
              !entry.layout
            ) {
              setMessage(t('daily.fillAllFields'));
              return;
            }
            const list = custom.filter(
              (s) => s.at > Date.now() && id(s) !== id(entry),
            );
            if (list.length >= 50) {
              setMessage(t('daily.removeFirst'));
              return;
            }
            save([...list, entry]);
            setSeries('');
            choose(id(entry));
            form.reset();
            form.closest('details')?.removeAttribute('open');
          }}
        >
          <div className="race-fields">
            <label>
              {t('daily.field.series')}
              <input name="name" required maxLength={100} />
            </label>
            <label>
              {t('daily.field.track')}
              <input list="dailyTracks" name="track" required maxLength={100} />
            </label>
            <datalist id="dailyTracks">
              {[...new Set(rows.map((s) => s.trackName))].map((tr) => (
                <option value={tr} key={tr} />
              ))}
            </datalist>
            <label>
              {t('daily.field.layout')}
              <input name="layout" placeholder="WEC" required maxLength={100} />
            </label>
            <label>
              {t('daily.field.classes')}
              <input name="cars" required maxLength={100} />
            </label>
            <label>
              {t('daily.field.minutes')}
              <input name="minutes" type="number" min={1} max={1440} required />
            </label>
          </div>
          <div className="race-fields">
            <label>
              {t('daily.field.start')}
              <input type="datetime-local" name="time" required />
            </label>
          </div>
          <button className="btn primary" type="submit">
            {t('daily.saveLocally')}
          </button>
        </form>
      </details>
      {message && <span role="status">{message}</span>}
      {plan && (
        <div className="dp-row">
          <strong>
            {t('daily.planPrefix', {
              name: plan.race.name,
              time: stamp(plan.race.at, intlLocale),
            })}
            {plan.race.at <= now ? t('daily.startedTag') : ''}
          </strong>
          <button className="btn ghost" onClick={() => onPlan(null)}>
            {t('daily.clearPlan')}
          </button>
        </div>
      )}
    </section>
  );
}
