import type { NearbyCar, StandingsCar } from '@pitwall/telemetry';
import {
  computeRelativeRows,
  evaluateBlindSpots,
  formatStandingsGap,
  signedTrackDist,
} from './multicarUtils';

const mkCar = (
  id: number,
  place: number,
  lapDistPct: number,
  totalLaps = 5,
  isPlayer = false,
): StandingsCar => ({
  id,
  place,
  classPlace: place,
  driverName: isPlayer ? 'YOU' : `Driver ${id}`,
  carName: 'Ferrari 499P',
  carClass: 'hypercar',
  lapDistPct,
  totalLaps,
  gapToLeaderS: (place - 1) * 1.5,
  lapsBehindLeader: 0,
  inPits: false,
  isPlayer,
});

describe('multicarUtils', () => {
  it('computes signed shortest distance around a closed lap loop', () => {
    expect(signedTrackDist(0.95, 0.05)).toBeCloseTo(0.1, 4);
    expect(signedTrackDist(0.05, 0.95)).toBeCloseTo(-0.1, 4);
    expect(signedTrackDist(0.4, 0.5)).toBeCloseTo(0.1, 4);
  });

  it('orders Relative rows with closest ahead on top, YOU in the middle, and closest behind below', () => {
    const field: StandingsCar[] = [
      mkCar(1, 1, 0.12, 6), // ahead_lap & 0.12 ahead
      mkCar(2, 2, 0.03, 5), // same_lap, closest ahead
      mkCar(3, 3, 0.0, 5, true), // player at S/F
      mkCar(4, 4, 0.98, 5), // closest behind (-0.02)
      mkCar(5, 5, 0.91, 4), // behind_lap (-0.09)
    ];

    const rows = computeRelativeRows(field, 0.0, 100, 2, 2);
    expect(rows.map((r) => r.car.id)).toEqual([1, 2, 3, 4, 5]);
    expect(rows[0].lapRelation).toBe('ahead_lap');
    expect(rows[1].gapSeconds).toBeCloseTo(-3.0, 2);
    expect(rows[2].car.isPlayer).toBe(true);
    expect(rows[3].gapSeconds).toBeCloseTo(2.0, 2);
    expect(rows[4].lapRelation).toBe('behind_lap');
  });

  it('triggers left/right danger and warn blind-spot alerts accurately', () => {
    const radar: NearbyCar[] = [
      { id: 2, dx: 2.5, dz: 1.0, relYaw: 0, carClass: 'hypercar' }, // danger right
      { id: 3, dx: -4.5, dz: -5.2, relYaw: 0, carClass: 'gt3' }, // warn left
    ];
    const alerts = evaluateBlindSpots(radar);
    expect(alerts.right).toBe('danger');
    expect(alerts.left).toBe('warn');
    expect(alerts.closestMetres).toBeCloseTo(Math.hypot(2.5, 1.0), 4);
  });

  it('formats standings gaps cleanly', () => {
    expect(formatStandingsGap(mkCar(1, 1, 0.5))).toBe('LEAD');
    expect(formatStandingsGap(mkCar(2, 2, 0.4))).toBe('+1.5s');
    expect(formatStandingsGap({ ...mkCar(3, 3, 0.3), lapsBehindLeader: 2 })).toBe('+2L');
    expect(formatStandingsGap({ ...mkCar(4, 4, 0.2), inPits: true })).toBe('PIT');
  });
});
