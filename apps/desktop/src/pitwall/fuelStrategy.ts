/**
 * Pre-race fuel & LMU Virtual Energy stint strategy calculator + localStorage
 * persistence shared between the Dashboard and the Pre-Race Overlay HUD.
 */
import { isCompleteLap, type RecordedSession, type RecordedSessionSummary } from '@pitwall/analysis';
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
    return { ...DEFAULT_FUEL_CONFIG, ...parsed };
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
export function calculateFuelStrategy(cfg: FuelStrategyConfig): FuelStrategyResult {
  const lapTime = Math.max(10, cfg.lapTimeSec);
  const fuelPerLap = Math.max(0.1, cfg.fuelPerLapL);
  const tank = Math.max(5, cfg.tankCapacityL);
  const margin = Math.max(0, cfg.marginLaps);

  const estimatedLaps =
    cfg.mode === 'timed'
      ? Math.max(1, Math.ceil((Math.max(1, cfg.raceMinutes) * 60) / lapTime))
      : Math.max(1, Math.round(cfg.raceLaps));

  const totalLapsWithMargin = estimatedLaps + margin;
  const totalFuelL = totalLapsWithMargin * fuelPerLap;

  const stintLapsByFuel = Math.max(1, Math.floor(tank / fuelPerLap));
  const stintLapsByVe =
    cfg.vePerLapPct > 0.1 ? Math.max(1, Math.floor(100 / cfg.vePerLapPct)) : null;

  const effectiveStintLaps =
    stintLapsByVe !== null ? Math.min(stintLapsByFuel, stintLapsByVe) : stintLapsByFuel;

  const pitStops = Math.max(0, Math.ceil(totalLapsWithMargin / effectiveStintLaps) - 1);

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
  const usable = session.laps.filter((lap) => {
    if (lap.lapTimeMs < 15_000 || !Number.isFinite(lap.fuelUsedL) ||
        lap.fuelUsedL <= 0.05 || !isCompleteLap(lap)) return false;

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

  const valid = usable.filter((l) => l.valid);
  const pool = valid.length ? valid : usable;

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

const normName = (v: string) => v.trim().toLowerCase();

/**
 * Pick the best local recorded stint to seed the fuel strategy for the active
 * sim session without ever mislabeling a new car as an old one.
 */
export function findMatchingSessionSummary(
  summaries: readonly RecordedSessionSummary[],
  activeSession: Pick<SessionFrame, 'carName' | 'trackName'> | null,
): SessionBaselineMatch | null {
  if (!summaries.length) return null;
  if (!activeSession) {
    return { summary: summaries[0], kind: 'recent' };
  }

  const targetCar = normName(activeSession.carName);
  const targetTrack = normName(activeSession.trackName);

  const exact = summaries.find(
    (s) => normName(s.carName) === targetCar && normName(s.trackName) === targetTrack,
  );
  if (exact) return { summary: exact, kind: 'exact' };

  const sameTrack = summaries.find((s) => normName(s.trackName) === targetTrack);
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
): string | null {
  if (!session) return null;

  if (
    typeof session.totalLaps === 'number' &&
    Number.isFinite(session.totalLaps) &&
    session.totalLaps > 0
  ) {
    return `${Math.round(session.totalLaps)} laps`;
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
    const suffix =
      session.sessionType === 'race'
        ? 'race'
        : session.sessionType === 'qualifying'
          ? 'qualifying'
          : session.sessionType === 'practice'
            ? 'practice'
            : 'session';
    return `${dur} ${suffix}`;
  }

  return null;
}
