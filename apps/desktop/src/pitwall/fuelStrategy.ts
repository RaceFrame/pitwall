/**
 * Pre-race fuel & LMU Virtual Energy stint strategy calculator + localStorage
 * persistence shared between the Dashboard and the Pre-Race Overlay HUD.
 */
import { formatSessionTypeLower, t as translate, type Locale } from '@pitwall/core';
import { paceLaps, type RecordedSession, type RecordedSessionSummary } from '@pitwall/analysis';
import type { SessionFrame } from '@pitwall/telemetry';

export type RaceLengthMode = 'timed' | 'laps';

export interface FuelStrategyConfig {
  mode: RaceLengthMode;
  /** Race duration in minutes (used when `mode === 'timed'`). */
  raceMinutes: number;
  /** Race distance in laps (used when `mode === 'laps'`). */
  raceLaps: number;
  /** Representative lap time in seconds (e.g. 97.7 for 1:37.7). */
  lapTimeSec: number;
  /** Average fuel burned per lap in litres. */
  fuelPerLapL: number;
  /** Optional LMU Virtual Energy burned per lap in percent (0 = disabled/non-LMU). */
  vePerLapPct: number;
  /** Maximum fuel tank capacity in litres. */
  tankCapacityL: number;
  /** Extra safety margin in laps (formation + cooldown/final lap). */
  marginLaps: number;
  /** Human-readable origin of the baseline (e.g. "Valkyrie LMH · Interlagos"). */
  baselineLabel: string;
}

export interface FuelStrategyResult {
  estimatedLaps: number;
  totalLapsWithMargin: number;
  totalFuelL: number;
  stintLapsByFuel: number;
  stintLapsByVe: number | null;
  effectiveStintLaps: number;
  pitStops: number;
  /** Recommended fuel (litres) to put in the car at race start. */
  startingFuelL: number;
  limitingFactor: 'none' | 'fuel' | 'virtualEnergy';
}

const STORAGE_KEY = 'pitwall.prerace.v1';

export const DEFAULT_FUEL_CONFIG: FuelStrategyConfig = {
  mode: 'timed',
  raceMinutes: 40,
  raceLaps: 20,
  lapTimeSec: 100,
  fuelPerLapL: 2.4,
  vePerLapPct: 0,
  tankCapacityL: 90,
  marginLaps: 1.5,
  baselineLabel: 'Manual estimate',
};

export function loadFuelConfig(): FuelStrategyConfig {
  if (typeof localStorage === 'undefined') return DEFAULT_FUEL_CONFIG;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_FUEL_CONFIG;
    const parsed = JSON.parse(raw) as Partial<FuelStrategyConfig>;
    const candidate={ ...DEFAULT_FUEL_CONFIG, ...parsed };
    return calculateFuelStrategy(candidate) ? candidate : DEFAULT_FUEL_CONFIG;
  } catch {
    return DEFAULT_FUEL_CONFIG;
  }
}

export function saveFuelConfig(cfg: FuelStrategyConfig): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    /* ignore storage quota errors */
  }
}

/**
 * Compute race laps, total fuel, pit stops, and recommended starting fuel load
 * (accounting for LMU Virtual Energy stint limits when `vePerLapPct > 0`).
 */
type StrategyInput=Omit<FuelStrategyConfig,'lapTimeSec'> & {lapTimeSec?:number};
export function raceDemand(cfg: Omit<StrategyInput,'tankCapacityL'>) {
  const {mode, raceMinutes, raceLaps, lapTimeSec=0, fuelPerLapL, vePerLapPct, marginLaps}=cfg;
  const length=mode==='timed'?raceMinutes:raceLaps;
  if ((mode!=='timed' && mode!=='laps') || !Number.isInteger(length) || length < 1 ||
    length > (mode==='timed'?1440:10000) || (mode==="timed" && (!Number.isFinite(lapTimeSec) || lapTimeSec<10 || lapTimeSec>86400)) ||
    !Number.isFinite(fuelPerLapL) || fuelPerLapL<0.1 || fuelPerLapL>250 ||
    !Number.isFinite(vePerLapPct) || vePerLapPct<0 || vePerLapPct>100 ||
    !Number.isFinite(marginLaps) || marginLaps<0 || marginLaps>5) return null;
  const estimatedLaps=mode==='timed'?Math.ceil(raceMinutes*60/lapTimeSec):raceLaps;
  const totalLapsWithMargin=estimatedLaps+marginLaps;
  return {estimatedLaps,totalLapsWithMargin,totalFuelL:totalLapsWithMargin*fuelPerLapL};
}

export function calculateFuelStrategy(cfg: StrategyInput): FuelStrategyResult | null {
  const demand=raceDemand(cfg);
  const {fuelPerLapL:fuelPerLap,tankCapacityL:tank}=cfg;
  if (!demand || !Number.isFinite(tank) || tank<5 || tank>250 || tank<fuelPerLap) return null;
  const {estimatedLaps,totalLapsWithMargin,totalFuelL}=demand;
  // Avoid losing a lap on an exact decimal boundary, e.g. 58 / 2.9.
  const stintLapsByFuel = Math.floor(tank / fuelPerLap + 1e-9);
  const stintLapsByVe = cfg.vePerLapPct > 0 ? Math.floor(100 / cfg.vePerLapPct + 1e-9) : null;

  const effectiveStintLaps =
    stintLapsByVe !== null ? Math.min(stintLapsByFuel, stintLapsByVe) : stintLapsByFuel;

  // A fractional reserve can fit in the last tank even when another full lap cannot.
  const finalCapacity = Math.min(tank / fuelPerLap, cfg.vePerLapPct ? 100 / cfg.vePerLapPct : Infinity);
  const pitStops = Math.max(0, Math.ceil((totalLapsWithMargin - finalCapacity - 1e-9) / effectiveStintLaps));

  let limitingFactor: FuelStrategyResult['limitingFactor'] = 'none';
  if (pitStops > 0) {
    limitingFactor =
      stintLapsByVe !== null && stintLapsByVe < stintLapsByFuel ? 'virtualEnergy' : 'fuel';
  }

  // If no pit stop is needed, load the exact race fuel (clamped to tank).
  // If pit stops are needed and Virtual Energy limits the stint before the tank
  // runs dry, only load enough fuel for one VE stint (+0.5 lap buffer) so the
  // car isn't carrying dead fuel weight.
  const startingFuelL =
    pitStops === 0
      ? Math.min(tank, totalFuelL)
      : limitingFactor === 'virtualEnergy'
        ? Math.min(tank, (effectiveStintLaps + 0.5) * fuelPerLap)
        : tank;

  return {
    estimatedLaps,
    totalLapsWithMargin,
    totalFuelL,
    stintLapsByFuel,
    stintLapsByVe,
    effectiveStintLaps,
    pitStops,
    startingFuelL,
    limitingFactor,
  };
}

export interface SessionBaseline {
  lapTimeSec: number;
  fuelPerLapL: number;
  vePerLapPct: number;
  label: string;
}

/**
 * Derive real lap time, fuel/lap, and LMU VE/lap averages from a recorded
 * session (ignoring 0-fuel out-laps and implausible laps).
 */
export function deriveBaselineFromSession(session: RecordedSession): SessionBaseline | null {
  const usable = paceLaps(session.laps).filter((lap) => {
    if (!lap.valid || !Number.isFinite(lap.lapTimeMs) || lap.lapTimeMs < 15_000 || !Number.isFinite(lap.fuelUsedL) ||
        lap.fuelUsedL <= 0.05 || lap.fuelUsedL >= 40) return false;

    // A garage reset or refuel can leave a small positive net fuel drop.
    // Compare against the running minimum to catch gradual fills too.
    let minimum = Infinity;
    for (const { fuel } of lap.samples) {
      if (!Number.isFinite(fuel) || fuel > minimum + 0.1) return false;
      minimum = Math.min(minimum, fuel);
    }
    return true;
  });
  if (!usable.length) return null;

  const pool = usable;

  const lapTimeSec =
    pool.reduce((sum, l) => sum + l.lapTimeMs / 1_000, 0) / pool.length;
  const fuelPerLapL =
    pool.reduce((sum, l) => sum + l.fuelUsedL, 0) / pool.length;

  const veDrops: number[] = [];
  for (const lap of pool) {
    const withVe = lap.samples.filter((s) => s.ve != null);
    if (withVe.length >= 2) {
      const drop = (withVe[0].ve ?? 0) - (withVe[withVe.length - 1].ve ?? 0);
      if (drop > 0.2 && drop < 50) veDrops.push(drop);
    }
  }
  const vePerLapPct = veDrops.length
    ? veDrops.reduce((a, b) => a + b, 0) / veDrops.length
    : 0;

  return {
    lapTimeSec: Math.round(lapTimeSec * 10) / 10,
    fuelPerLapL: Math.round(fuelPerLapL * 100) / 100,
    vePerLapPct: Math.round(vePerLapPct * 10) / 10,
    label: `${session.carName} · ${session.trackName}`,
  };
}

export interface SessionBaselineMatch {
  summary: RecordedSessionSummary;
  /**
   * `'exact'` = same car & track as the active session;
   * `'track'` = same track with another car (approximate reference);
   * `'recent'` = no active session loaded, most recent saved stint.
   */
  kind: 'exact' | 'track' | 'recent';
}

// A warm-up or a discarded out-lap may be newer than the useful practice
// run. A new session must not hide a matching measured baseline.
export async function loadFuelBaseline(
  summaries: readonly RecordedSessionSummary[],
  session: SessionFrame | null,
  load: (id: string) => Promise<RecordedSession>,
  cancelled: () => boolean,
) {
  let remaining = [...summaries];
  const first = findMatchingSessionSummary(remaining, session);
  let match = first;
  while (match && !cancelled() && match.kind === first?.kind) {
    const row = match.summary;
    if (row.referenceLapMs !== null) {
      try {
        const record = await load(row.id);
        const base = record.id === row.id && record.source === row.source &&
          record.carName === row.carName && record.trackName === row.trackName &&
          record.gameVersion === row.gameVersion ? deriveBaselineFromSession(record) : null;
        if (base) return { match, base };
      } catch {
        // A file can be deleted after listing. Continue with the next match.
      }
    }
    remaining = remaining.filter(s => s.id !== row.id);
    match = findMatchingSessionSummary(remaining, session);
  }
  return { match: first, base: null };
}

const normName = (v: string) => v.trim().toLowerCase();

/**
 * Pick the best local recorded stint to seed the fuel strategy for the active
 * sim session without ever mislabeling a new car as an old one.
 */
export function findMatchingSessionSummary(
  summaries: readonly RecordedSessionSummary[],
  activeSession: Pick<SessionFrame, 'carName' | 'trackName' | 'gameVersion'> & Partial<Pick<SessionFrame,'source'>> | null,
): SessionBaselineMatch | null {
  const candidates = summaries.filter(row=>row.source!=='mock' &&
    (!activeSession?.source || row.source===activeSession.source) &&
    (!activeSession?.gameVersion || !row.gameVersion || row.gameVersion===activeSession.gameVersion));
  if (!candidates.length) return null;
  if (!activeSession) {
    return { summary: candidates[0], kind: 'recent' };
  }

  const targetCar = normName(activeSession.carName);
  const targetTrack = normName(activeSession.trackName);

  const exact = candidates.find(
    (s) => normName(s.carName) === targetCar && normName(s.trackName) === targetTrack,
  );
  if (exact) return { summary: exact, kind: 'exact' };

  const sameTrack = candidates.find((s) => normName(s.trackName) === targetTrack);
  if (sameTrack) return { summary: sameTrack, kind: 'track' };

  return null;
}

export type RaceLengthPatch =
  | { mode: 'timed'; raceMinutes: number }
  | { mode: 'laps'; raceLaps: number };

/**
 * Derive the race distance/duration from the live simulator session when it is
 * a Race with a known lap count or timed duration.
 *
 * Practice and Qualifying sessions return `null` so a short quali/practice
 * clock never overwrites the driver's configured race strategy.
 */
export function deriveRaceLengthFromSession(
  session: Pick<SessionFrame, 'sessionType' | 'totalLaps' | 'sessionDurationSec'> | null,
): RaceLengthPatch | null {
  if (!session || session.sessionType !== 'race') return null;

  if (
    typeof session.totalLaps === 'number' &&
    Number.isFinite(session.totalLaps) &&
    session.totalLaps > 0
  ) {
    return { mode: 'laps', raceLaps: Math.round(session.totalLaps) };
  }

  if (
    typeof session.sessionDurationSec === 'number' &&
    Number.isFinite(session.sessionDurationSec) &&
    session.sessionDurationSec >= 60
  ) {
    return {
      mode: 'timed',
      raceMinutes: Math.max(1, Math.round(session.sessionDurationSec / 60)),
    };
  }

  return null;
}

/**
 * Format the live simulator's reported session length (e.g. `"30m race"`,
 * `"6h practice"`, `"25 laps"`), or `null` when the sim did not report one.
 * Never invents a fallback duration.
 */
export function formatLiveSessionLength(
  session: Pick<SessionFrame, 'sessionType' | 'totalLaps' | 'sessionDurationSec'> | null,
  locale?: Locale,
): string | null {
  if (!session) return null;

  if (
    typeof session.totalLaps === 'number' &&
    Number.isFinite(session.totalLaps) &&
    session.totalLaps > 0
  ) {
    return translate('overlay.raceLaps', { laps: Math.round(session.totalLaps) }, locale);
  }

  if (
    typeof session.sessionDurationSec === 'number' &&
    Number.isFinite(session.sessionDurationSec) &&
    session.sessionDurationSec >= 60
  ) {
    const mins = Math.max(1, Math.round(session.sessionDurationSec / 60));
    const dur =
      mins >= 120
        ? `${(mins / 60).toFixed(mins % 60 === 0 ? 0 : 1)}h`
        : `${mins}m`;
    const suffix = formatSessionTypeLower(session.sessionType, locale);
    return `${dur} ${suffix}`;
  }

  return null;
}
