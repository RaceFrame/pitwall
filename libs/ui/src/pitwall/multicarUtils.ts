/* ============================================================
   PITWALL — Pure multi-car math helpers for Proximity Radar,
   Multiclass Relative, Standings, and Live Track Map.
   ============================================================ */
import type { NearbyCar, StandingsCar, VehicleClass } from '@pitwall/telemetry';

export interface ClassBadgeMeta {
  short: string;
  color: string;
  bg: string;
}

export const CLASS_META: Record<VehicleClass, ClassBadgeMeta> = {
  hypercar: { short: 'HYP', color: '#ff3b46', bg: 'rgba(255,59,70,0.20)' },
  lmp2: { short: 'P2', color: '#3898ff', bg: 'rgba(56,152,255,0.20)' },
  gt3: { short: 'GT3', color: '#f5b700', bg: 'rgba(245,183,0,0.20)' },
  gte: { short: 'GTE', color: '#2ee6a0', bg: 'rgba(46,230,160,0.20)' },
  other: { short: 'CAR', color: '#94a3b8', bg: 'rgba(148,163,184,0.16)' },
};

export interface RelativeRow {
  car: StandingsCar;
  /** Signed wrap-around distance fraction `(-0.5 .. +0.5)` (`+` = ahead on track, `-` = behind). */
  relDistPct: number;
  /** Estimated signed time gap in seconds (`-` = ahead of player, `+` = behind player). */
  gapSeconds: number;
  /** Lap relationship relative to the player (`ahead_lap`, `behind_lap`, `same_lap`). */
  lapRelation: 'ahead_lap' | 'behind_lap' | 'same_lap';
}

/**
 * Signed shortest distance on a closed `[0, 1)` circuit from `fromD` to `toD`:
 * positive = `toD` is ahead on track, negative = `toD` is behind.
 */
export function signedTrackDist(fromD: number, toD: number): number {
  let diff = ((toD - fromD) % 1 + 1) % 1;
  if (diff > 0.5) diff -= 1;
  return diff;
}

/**
 * Build the Relative overlay rows: up to `aheadCount` closest cars ahead on track,
 * the player, and up to `behindCount` closest cars behind on track.
 */
export function computeRelativeRows(
  field: readonly StandingsCar[],
  playerLapDistPct: number,
  estLapSeconds = 110,
  aheadCount = 3,
  behindCount = 3,
): RelativeRow[] {
  if (!field.length) return [];

  const player = field.find((c) => c.isPlayer);
  const refDist = player ? player.lapDistPct : playerLapDistPct;
  const playerLaps = player?.totalLaps ?? 1;
  const lapSec = Math.max(30, estLapSeconds);

  const ahead: RelativeRow[] = [];
  const behind: RelativeRow[] = [];
  let playerRow: RelativeRow | null = null;

  for (const car of field) {
    if (car.isPlayer) {
      playerRow = {
        car,
        relDistPct: 0,
        gapSeconds: 0,
        lapRelation: 'same_lap',
      };
      continue;
    }

    const relDist = signedTrackDist(refDist, car.lapDistPct);
    const lapDiff = car.totalLaps - playerLaps;
    const lapRelation: RelativeRow['lapRelation'] =
      lapDiff > 0 ? 'ahead_lap' : lapDiff < 0 ? 'behind_lap' : 'same_lap';

    const row: RelativeRow = {
      car,
      relDistPct: relDist,
      // Convention: car ahead on track is negative (-1.2s), car behind is positive (+0.8s)
      gapSeconds: -relDist * lapSec,
      lapRelation,
    };

    if (relDist >= 0) ahead.push(row);
    else behind.push(row);
  }

  // Closest cars ahead first, then reverse so farthest ahead is at the top of the table
  ahead.sort((a, b) => a.relDistPct - b.relDistPct);
  const topAhead = ahead.slice(0, aheadCount).reverse();

  // Closest cars behind first (most negative least -> closest to 0)
  behind.sort((a, b) => b.relDistPct - a.relDistPct);
  const topBehind = behind.slice(0, behindCount);

  return [...topAhead, ...(playerRow ? [playerRow] : []), ...topBehind];
}

export interface BlindSpotAlert {
  left: 'none' | 'warn' | 'danger';
  right: 'none' | 'warn' | 'danger';
  closestMetres: number | null;
}

/**
 * Evaluate left/right blind-spot alerts from nearby cars in the player's local frame
 * (`dx < 0` = left, `dx > 0` = right, `dz > 0` = ahead).
 */
export function evaluateBlindSpots(radar: readonly NearbyCar[]): BlindSpotAlert {
  let left: BlindSpotAlert['left'] = 'none';
  let right: BlindSpotAlert['right'] = 'none';
  let closest = Infinity;

  const escalate = (cur: BlindSpotAlert['left'], next: BlindSpotAlert['left']) =>
    cur === 'danger' || next === 'danger'
      ? 'danger'
      : cur === 'warn' || next === 'warn'
        ? 'warn'
        : 'none';

  for (const c of radar) {
    const dist = Math.hypot(c.dx, c.dz);
    if (dist < closest) closest = dist;

    // Side-by-side / overlapping longitudinal envelope
    const absZ = Math.abs(c.dz);
    const absX = Math.abs(c.dx);
    if (absZ <= 6.2 && absX <= 5.5) {
      const level = absZ <= 4.8 && absX <= 3.6 ? 'danger' : 'warn';
      if (c.dx < -0.5) left = escalate(left, level);
      else if (c.dx > 0.5) right = escalate(right, level);
    }
  }

  return {
    left,
    right,
    closestMetres: Number.isFinite(closest) ? closest : null,
  };
}

/** Format a race standings gap (`LEADER`, `+2.4s`, `+1L`). */
export function formatStandingsGap(car: StandingsCar): string {
  if (car.inPits) return 'PIT';
  if (car.place === 1) return 'LEAD';
  if (car.lapsBehindLeader > 0) return `+${car.lapsBehindLeader}L`;
  if (car.gapToLeaderS > 0.05) return `+${car.gapToLeaderS.toFixed(1)}s`;
  return '—';
}
