/* ============================================================
   PITWALL — Pure multi-car math helpers for Proximity Radar,
   Multiclass Relative, Standings, and Live Track Map.
   ============================================================ */
import { t as translate, type Locale } from '@pitwall/core';
import type { NearbyCar, StandingsCar, VehicleClass } from '@pitwall/telemetry';

export interface ClassBadgeMeta {
  short: string;
  color: string;
  bg: string;
}

export const CLASS_META: Record<VehicleClass, ClassBadgeMeta> = {
  hypercar: { short: 'HYP', color: '#ff3b46', bg: 'rgba(255,59,70,0.20)' },
  lmp2: { short: 'P2', color: '#3898ff', bg: 'rgba(56,152,255,0.20)' },
  lmp3: { short: 'P3', color: '#a855f7', bg: 'rgba(168,85,247,0.20)' },
  gt3: { short: 'GT3', color: '#f5b700', bg: 'rgba(245,183,0,0.20)' },
  gte: { short: 'GTE', color: '#2ee6a0', bg: 'rgba(46,230,160,0.20)' },
  other: { short: 'CAR', color: '#94a3b8', bg: 'rgba(148,163,184,0.16)' },
};

export interface RelativeRow {
  car: StandingsCar;
  /** Signed distance in the selected direction, including across the line. */
  relDistPct: number;
  /** Estimated signed time gap in seconds (`-` = ahead of player, `+` = behind player). */
  gapSeconds: number;
  estimated?: boolean;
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

    if (car.inPits || !Number.isFinite(car.lapDistPct)) continue;
    const relDist = signedTrackDist(refDist, car.lapDistPct);
    // A car just across the line is still on the same racing lap.
    const lapDiff = car.totalLaps - playerLaps + Math.round(car.lapDistPct - refDist - relDist);
    const lapRelation: RelativeRow['lapRelation'] =
      lapDiff > 0 ? 'ahead_lap' : lapDiff < 0 ? 'behind_lap' : 'same_lap';

    const row: RelativeRow = {
      car,
      relDistPct: relDist,
      // Convention: car ahead on track is negative (-1.2s), car behind is positive (+0.8s)
      gapSeconds: -relDist * lapSec,
      estimated: true,
      lapRelation,
    };

    if (relDist >= 0) ahead.push(row);
    else behind.push(row);
  }

  // Closest cars ahead first, then reverse so farthest ahead is at the top of the table
  ahead.sort((a, b) => a.relDistPct - b.relDistPct);
  const topAhead = ahead.slice(0, aheadCount);

  // Closest cars behind first (most negative least -> closest to 0)
  behind.sort((a, b) => b.relDistPct - a.relDistPct);
  const topBehind = behind.slice(0, behindCount);

  // On a sparse track the third car behind can be more than half a lap
  // away. Continue around the circuit without showing the same driver twice.
  const wrap = (row: RelativeRow, direction: number): RelativeRow => ({
    ...row,
    relDistPct: row.relDistPct + direction,
    gapSeconds: row.gapSeconds - direction * lapSec,
  });
  for (let i = ahead.length - 1; i >= aheadCount && topBehind.length < behindCount; i--) {
    topBehind.push(wrap(ahead[i], -1));
  }
  for (let i = behind.length - 1; i >= behindCount && topAhead.length < aheadCount; i--) {
    topAhead.push(wrap(behind[i], 1));
  }

  const rows = [...topAhead.reverse(), ...(playerRow ? [playerRow] : []), ...topBehind];
  const duration = player?.estimatedLapS;
  const into = player?.timeIntoLapS;
  if (duration && duration > 20 && into != null && into >= 0 && into <= duration) {
    for (const row of rows) {
      const { timeIntoLapS: other, estimatedLapS: lap } = row.car;
      if (row.car.isPlayer || !lap || lap <= 20 || other == null || !(other >= 0 && other <= lap)) continue;
      // Use LMU's timing curve through each corner. Select the same crossing
      // of the start line as the physical track order, not the shortest time.
      const crossings = Math.round(refDist + row.relDistPct - row.car.lapDistPct);
      const gap = into - (other / lap + crossings) * duration;
      if (!Number.isFinite(gap) || gap * row.relDistPct > 0) continue;
      row.gapSeconds = gap;
      row.estimated = false;
    }
  }
  return rows;
}

type Passage = { t: number; d: number };

// Time the leading car at the trailing car's current position. This avoids
// converting metres to seconds using a constant speed through braking zones.
export class RelativeTiming {
  private traces = new Map<number, Passage[]>();
  private previous = new Map<number, number>();
  private playerId?: number;
  private lastTime = -Infinity;

  update(field: readonly StandingsCar[], t: number, lapSeconds: number): RelativeRow[] {
    const player = field.find(c => c.isPlayer);
    if (!player || player.id !== this.playerId || t < this.lastTime || t - this.lastTime > 2) {
      this.traces.clear();
      this.previous.clear();
    }
    this.playerId = player?.id;
    this.lastTime = t;
    if (!player || !Number.isFinite(player.lapDistPct)) return [];

    const active = new Set<number>();
    for (const car of field) {
      if (car.inPits || !Number.isFinite(car.lapDistPct)) continue;
      active.add(car.id);
      const trace = this.traces.get(car.id) ?? [];
      const last = trace[trace.length - 1];
      const step = last ? signedTrackDist(last.d, car.lapDistPct) : 0;
      if (last && (step < -0.001 || step > 0.06 || t - last.t > 2)) {
        trace.length = 0;
        this.previous.delete(car.id);
      }
      if (!trace.length || step > 0) trace.push({ t, d: car.lapDistPct });
      while (trace.length > 1 && trace[1].t < t - 45) trace.shift();
      this.traces.set(car.id, trace);
    }
    for (const id of this.traces.keys()) if (!active.has(id)) this.traces.delete(id);

    const rows = computeRelativeRows(field, player.lapDistPct, lapSeconds);
    const next = new Map<number, number>();
    for (const row of rows) {
      if (row.car.isPlayer || !row.estimated) continue;
      const ahead = row.relDistPct >= 0;
      const trace = this.traces.get(ahead ? row.car.id : player.id);
      const trailing = this.traces.get(ahead ? player.id : row.car.id);
      const target = ahead ? player.lapDistPct : row.car.lapDistPct;
      if (trace && trailing?.length) {
        // LMU can repeat scoring positions across several telemetry frames.
        const observed = trailing[trailing.length - 1].t;
        for (let i = trace.length - 1; i > 0; i--) {
          const a = trace[i - 1], b = trace[i];
          const span = signedTrackDist(a.d, b.d);
          const offset = signedTrackDist(a.d, target);
          if (span <= 0 || offset < 0 || offset > span) continue;
          const passed = a.t + (b.t - a.t) * offset / span;
          if (passed > observed) break;
          row.gapSeconds = (ahead ? -1 : 1) * (observed - passed);
          row.estimated = false;
          break;
        }
      }
      const prev = this.previous.get(row.car.id);
      // Smooth scoring jitter without delaying a change of side on overtakes.
      if (prev !== undefined && prev * row.gapSeconds > 0) {
        row.gapSeconds = prev + 0.35 * (row.gapSeconds - prev);
      }
      next.set(row.car.id, row.gapSeconds);
    }
    this.previous = next;
    return rows;
  }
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
export function formatStandingsGap(car: StandingsCar, timedSession = false, locale?: Locale): string {
  if (car.inPits) return translate('widget.standings.pit', undefined, locale);
  if (car.place === 0) return '—';
  if (car.place === 1) return translate('widget.standings.lead', undefined, locale);
  if (timedSession) {
    return car.gapToLeaderS > 0 ? `+${car.gapToLeaderS.toFixed(3)}s` : '—';
  }
  if (car.lapsBehindLeader > 0) return `+${car.lapsBehindLeader}L`;
  if (car.gapToLeaderS > 0) return `+${car.gapToLeaderS.toFixed(car.gapToLeaderS < 0.1 ? 3 : 1)}s`;
  return '—';
}
