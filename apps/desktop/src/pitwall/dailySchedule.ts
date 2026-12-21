import raw from '../../../landing/public/lmu-daily.json?raw';
import type { RecordedSessionSummary } from '@pitwall/analysis';

export interface Series {
  name: string;
  track: string;
  layout: string;
  cars: string;
  minutes: number;
  offset: number;
  interval: number;
}
export interface Schedule {
  from: string;
  until: string;
  races: Series[];
}
export type Start = Series & { at: number; custom?: boolean };
const minute = 60000;
const day = 1440 * minute;
export const bundled: Schedule = JSON.parse(raw);
if (!validSchedule(bundled)) throw new Error('Invalid bundled daily schedule');
export const cacheKey = 'pitwall.daily.v1';
export const customKey = 'pitwall.daily.custom.v1';

function validSeries(row: Series) {
  return (
    [row?.name, row?.track, row?.layout, row?.cars].every(
      (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 100,
    ) &&
    [row.minutes, row.offset, row.interval].every(Number.isInteger) &&
    row.minutes > 0 &&
    row.minutes <= 1440 &&
    row.interval >= 5 &&
    row.interval <= 1440 &&
    row.offset >= 0 &&
    row.offset < 1440
  );
}
export function validSchedule(data: Schedule) {
  if (
    ![data?.from, data?.until].every(
      (v) =>
        typeof v === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(v) &&
        Number.isFinite(Date.parse(v)) &&
        new Date(v).toISOString().startsWith(v),
    )
  )
    return false;
  const span = Date.parse(data.until) - Date.parse(data.from);
  return (
    span > 0 &&
    span <= 8 * day &&
    Array.isArray(data.races) &&
    data.races.length > 0 &&
    data.races.length <= 50 &&
    data.races.every(validSeries) &&
    (data.races.reduce(
      (total, row) => total + Math.ceil((1440 - row.offset) / row.interval),
      0,
    ) *
      span) /
      day <=
      4000
  );
}
export function readSchedule() {
  try {
    const saved = JSON.parse(localStorage.getItem(cacheKey) ?? 'null');
    if (validSchedule(saved) && saved.from >= bundled.from)
      return saved as Schedule;
  } catch {
    /* Offline bundle remains available. */
  }
  return bundled;
}
export function readCustom(): Start[] {
  try {
    const rows = JSON.parse(localStorage.getItem(customKey) ?? '[]');
    return rows
      .filter(
        (s: Start) =>
          validSeries(s) &&
          s.custom === true &&
          Number.isSafeInteger(s.at) &&
          s.at > Date.now() &&
          s.at < 8.64e15,
      )
      .slice(0, 50);
  } catch {
    return [];
  }
}

// Each interval resets at midnight UTC. Never extend an unverified rotation.
export function starts(schedule: Schedule, now: number) {
  const result: Start[] = [];
  const end = Date.parse(schedule.until);
  for (
    let midnight = Date.parse(schedule.from);
    midnight < end;
    midnight += day
  ) {
    for (const row of schedule.races) {
      for (let m = row.offset; m < 1440; m += row.interval) {
        const at = midnight + m * minute;
        if (at > now) result.push({ ...row, at });
      }
    }
  }
  return result.sort((a, b) => a.at - b.at);
}

const aliases: Record<string, string[]> = {
  spa: ['spa francorchamps', 'circuit de spa francorchamps'],
  'le mans': ['circuit de la sarthe', 'circuit des 24 heures du mans'],
  monza: ['autodromo nazionale monza'],
  fuji: ['fuji speedway'],
  sebring: ['sebring international raceway'],
  indianapolis: ['indianapolis motor speedway'],
  'watkins glen': ['watkins glen international'],
  interlagos: ['autodromo jose carlos pace'],
  barcelona: ['circuit de barcelona catalunya', 'circuit de barcelona'],
  'road atlanta': ['michelin raceway road atlanta'],
};
function normalize(s: string) {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
export function matches(row: RecordedSessionSummary, race: Start) {
  const key = normalize(race.track);
  const name = normalize(row.trackName);
  return (
    row.source === 'lmu' &&
    [
      key,
      ...(Object.prototype.hasOwnProperty.call(aliases, key)
        ? aliases[key]
        : []),
    ].some(
      (label) =>
        name === label || name === label + ' ' + normalize(race.layout),
    )
  );
}
