import { invoke } from '@tauri-apps/api/core';
import { t } from '@pitwall/core';
import {
  estimateTrackLengthMetres,
  optimalPace,
  paceZones,
  parseRecordedSessionJson,
  sanitizeLapSamples,
  usableLap,
  type Conditions,
  type RecordedSession,
  type RecordedSessionSummary,
} from '@pitwall/analysis';
import type { VehicleClass } from '@pitwall/telemetry';
import type { ReferenceSample } from '@pitwall/ui';
import { comboKey, personalLap } from './driverMetrics';
import type { LiveReference } from './useReferenceLapLoader';

export type Context = Pick<
  RecordedSessionSummary,
  'trackName' | 'carName' | 'source' | 'gameVersion' | 'sessionType' | 'weather'
> & { carClass?: VehicleClass };
export type AiRow = Omit<Context, 'source'> & {
  id: string;
  carClass: VehicleClass;
  weather: Conditions;
  capturedAtMs: number;
  lapTimeMs: number;
  trackTempC: number;
  trackLengthM: number;
};
type AiTrace = AiRow & { samples: ReferenceSample[] };
const norm = (s: string) => s.toLowerCase().trim();
export const sameModel = (
  a: Pick<Context, 'carName'>,
  b: Pick<Context, 'carName'>,
) => norm(a.carName) === norm(b.carName);
function carClass(c: Context) {
  if (c.carClass && c.carClass !== 'other') return c.carClass;
  const name = norm(c.carName);
  return (['gt3', 'lmp2', 'lmp3', 'gte', 'hypercar'] as const).find((v) =>
    name.includes(v),
  );
}
export function fitsAi(row: AiRow, c: Context) {
  const category = carClass(c);
  return (
    c.source === 'lmu' &&
    row.trackName === c.trackName &&
    c.gameVersion != null &&
    c.gameVersion > 0 &&
    row.gameVersion === c.gameVersion &&
    c.sessionType === row.sessionType &&
    c.sessionType !== 'unknown' &&
    (c.weather === 'dry' || c.weather === 'wet') &&
    row.weather === c.weather &&
    row.carClass !== 'other' &&
    (category ? category === row.carClass : sameModel(row, c)) &&
    Number.isFinite(row.trackTempC) &&
    row.trackLengthM >= 800 &&
    row.trackLengthM <= 35000 &&
    Number.isFinite(row.lapTimeMs) &&
    row.lapTimeMs >= 15000 &&
    row.lapTimeMs <= 1800000
  );
}
export function rankAi(rows: AiRow[], context: Context, ms?: number) {
  const matches = rows
    .filter((r) => fitsAi(r, context))
    .sort((a, b) => a.lapTimeMs - b.lapTimeMs || a.id.localeCompare(b.id));
  // A slow incident or a spurious fast lap should not set the difficulty scale.
  // Keep the files untouched, including any previously pinned lap.
  let pool = matches;
  if (matches.length >= 5) {
    const mid = Math.floor(matches.length / 2);
    const median =
      (matches[mid].lapTimeMs +
        matches[Math.floor((matches.length - 1) / 2)].lapTimeMs) /
      2;
    pool = matches.filter(
      (r) => Math.abs(r.lapTimeMs - median) <= median * 0.12,
    );
  }
  const exact = pool.filter((x) => sameModel(x, context));
  const fastest = pool[0];
  const next = (items: AiRow[]) =>
    items.filter((x) => ms && x.lapTimeMs < ms).at(-1);
  const near = next(exact) ?? next(pool);
  const closest = next(pool);
  const suggested =
    ms && closest && closest.lapTimeMs >= ms * 0.99
      ? near?.lapTimeMs === closest.lapTimeMs
        ? near
        : closest
      : undefined;
  const steps = pool.filter(
    (r) =>
      near && r.lapTimeMs < near.lapTimeMs && r.lapTimeMs > fastest.lapTimeMs,
  );
  const intermediate = steps[Math.floor(steps.length / 2)];
  return { pool, fastest, near, suggested, intermediate };
}
export function compatibleBest(
  rows: RecordedSessionSummary[],
  context: Context,
) {
  const combo = comboKey(context);
  const times = rows.flatMap((s) =>
    comboKey(s) === combo &&
    s.gameVersion === context.gameVersion &&
    s.weather === context.weather &&
    s.sessionType === context.sessionType &&
    s.referenceLapMs != null &&
    s.referenceLapMs >= 15000 &&
    Number.isFinite(s.referenceLapMs)
      ? [s.referenceLapMs]
      : [],
  );
  return times.length ? Math.min(...times) : undefined;
}

// The control window resolves this pin at lap boundaries. The overlay and
// analysis screens only load that exact lap. An empty id means no close match.
export const adaptivePrefix = 'adaptive:';
export function adaptiveChoice(
  rows: AiRow[],
  c: Context,
  ms?: number,
  current?: string,
) {
  const { pool, suggested } = rankAi(rows, c, ms);
  // Keep the drill comparable while new AI cars are completing laps.
  const existing = pool.find((r) => adaptivePrefix + r.id === current);
  if (
    existing &&
    ms &&
    existing.lapTimeMs < ms &&
    existing.lapTimeMs >= ms * 0.99
  )
    return adaptivePrefix + existing.id;
  return adaptivePrefix + (suggested?.id ?? '');
}
// Select a recorded lap. Never scale a trace or claim an exact requested gain.
export function aiForGain(
  pool: AiRow[],
  context: Context,
  bestMs: number,
  gainMs: number,
) {
  const distance = (r: AiRow) => Math.abs(bestMs - r.lapTimeMs - gainMs);
  return pool
    .filter((r) => fitsAi(r, context) && r.lapTimeMs < bestMs)
    .sort(
      (a, b) =>
        distance(a) - distance(b) ||
        Number(sameModel(b, context)) - Number(sameModel(a, context)),
    )[0];
}
export const aiPin = (row: AiRow) => 'ai:' + row.id;
export const idealPin = (s: RecordedSession) => 'optimal:' + s.id;
export const importKey = (context: Context) =>
  'pitwall.importedLap.v1.' + comboKey(context);
export const externalPin = (pin: string) =>
  pin.startsWith(adaptivePrefix) ||
  pin.startsWith('ai:') ||
  pin.startsWith('optimal:') ||
  pin.startsWith('import:');

function compatible(s: RecordedSession, c: Context, weather?: Conditions) {
  return (
    comboKey(s) === comboKey(c) &&
    c.source === 'lmu' &&
    s.sessionType === c.sessionType &&
    c.sessionType !== 'unknown' &&
    c.gameVersion != null &&
    s.gameVersion === c.gameVersion &&
    !!weather &&
    weather === c.weather &&
    weather !== 'mixed'
  );
}
type ImportedSession = RecordedSession & { alias?: string };

// Keep the previous single-lap format readable, including the original pin.
export function importedLibrary(raw: string): ImportedSession[] {
  if (!raw) return [];
  const stored = JSON.parse(raw);
  const rows = Array.isArray(stored) ? stored : [stored];
  if (
    !rows.every(
      (s) =>
        typeof s?.id === 'string' &&
        s.id.startsWith('import:') &&
        s.source === 'lmu' &&
        typeof s.carName === 'string' &&
        typeof s.trackName === 'string' &&
        (s.alias == null || typeof s.alias === 'string') &&
        s.laps?.length === 1 &&
        Array.isArray(s.laps[0]?.samples),
    )
  )
    throw Error('Unreadable reference library');
  return rows;
}
export function matchingImports(rows: ImportedSession[], c: Context) {
  return rows
    .filter((s) => compatible(s, c, s.laps[0].weather) && usableLap(s.laps[0]))
    .sort((a, b) => a.laps[0].lapTimeMs - b.laps[0].lapTimeMs);
}
function saveImports(c: Context, rows: ImportedSession[]) {
  // setItem is atomic. If the quota is reached, preserve all existing references.
  if (rows.length) localStorage.setItem(importKey(c), JSON.stringify(rows));
  else localStorage.removeItem(importKey(c));
  window.dispatchEvent(new Event('pitwall:preference'));
}
export function removeImport(c: Context, id: string) {
  const rows = importedLibrary(localStorage.getItem(importKey(c)) ?? '');
  saveImports(
    c,
    rows.filter((r) => r.id !== id),
  );
}
export function importTarget(json: string, c: Context, alias = '') {
  const raw = JSON.parse(json);
  if (!Array.isArray(raw?.laps) || raw.source !== 'lmu')
    throw Error('Invalid recording');
  const s = parseRecordedSessionJson({
    ...raw,
    laps: raw.laps.filter(
      (l: Partial<RecordedSession['laps'][number]>) =>
        l?.valid === true &&
        l.weather === c.weather &&
        Number.isFinite(l.lapTimeMs) &&
        Array.isArray(l.samples) &&
        l.samples.length >= 50 &&
        l.samples.every(
          (p, i, all) =>
            p &&
            [p.t, p.spd, p.d].every(Number.isFinite) &&
            p.d >= 0 &&
            p.d <= 1 &&
            p.spd > 0 &&
            p.spd < 500 &&
            (!i ||
              (p.d > all[i - 1].d &&
                p.t > all[i - 1].t &&
                p.t - all[i - 1].t <= 5)),
        ),
    ),
  });
  const lap = personalLap(s);
  if (!lap || !compatible(s, c, lap.weather)) throw Error('Incompatible lap');
  const saved = importedLibrary(localStorage.getItem(importKey(c)) ?? '');
  const trace = JSON.stringify(lap.samples);
  const existing = saved.find(
    (r) =>
      compatible(r, c, r.laps[0].weather) &&
      r.laps[0].lapTimeMs === lap.lapTimeMs &&
      JSON.stringify(r.laps[0].samples) === trace,
  );
  if (existing) return existing.id;
  const id = 'import:' + crypto.randomUUID();
  saveImports(c, [
    ...saved,
    { ...s, id, alias: alias.trim().slice(0, 48), laps: [lap] },
  ]);
  return id;
}
export async function loadTarget(
  pin: string,
  c: Context,
): Promise<LiveReference | null> {
  if (pin.startsWith('ai:') || pin.startsWith(adaptivePrefix)) {
    const id = pin.slice(pin.indexOf(':') + 1);
    if (!id) return null;
    const row = await invoke<AiTrace>('load_ai_lap', {
      track: c.trackName,
      id,
    });
    if (!row || row.id !== id || !fitsAi(row, c) || row.samples.length < 50)
      return null;
    return {
      kind: 'ai',
      id,
      pinned: true,
      trackName: row.trackName,
      carName: row.carName,
      lapTimeMs: row.lapTimeMs,
      trackLengthM: row.trackLengthM,
      samples: row.samples,
      label: t('ai.name') + ' · ' + row.carName.split(' ')[0].slice(0, 9),
      corners: paceZones(row.samples),
    };
  }
  const imported = pin.startsWith('import:');
  const id = imported ? pin : pin.slice(8);
  const s: ImportedSession | undefined = imported
    ? importedLibrary(localStorage.getItem(importKey(c)) ?? '').find(
        (r) => r.id === id,
      )
    : await invoke('load_session', { id });
  if (!s || s.id !== id) return null;
  const best = personalLap(s);
  if (!best || !compatible(s, c, best.weather)) return null;
  const target = imported
    ? {
        samples: sanitizeLapSamples(best.samples).map((p) => ({
          ...p,
          steer: p.steer / 180,
        })),
        lapTimeMs: best.lapTimeMs,
      }
    : optimalPace(s.laps);
  if (!target) return null;
  return {
    ...target,
    id: pin,
    kind: imported ? 'import' : 'optimal',
    pinned: true,
    trackName: s.trackName,
    carName: s.carName,
    label: imported ? (s.alias || 'IMPORT').slice(0, 16) : 'OPT',
    trackLengthM: estimateTrackLengthMetres(best.samples),
    corners: paceZones(target.samples),
  };
}
