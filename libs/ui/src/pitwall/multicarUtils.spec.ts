import type { NearbyCar, StandingsCar } from '@pitwall/telemetry';
import {
  computeRelativeRows,
  RelativeTiming,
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
  it('uses LMU timing across the line and fills the third row beyond half a lap', () => {
    const field = [31, 28.8, 20.5, 20, 9.8, 85.5, 48.3].map((time, i) => ({
      ...mkCar(i, i + 1, (time / 100) ** 1.1, 5, i === 3),
      timeIntoLapS: time, estimatedLapS: 100,
    }));
    const expected = [-11, -8.8, -0.5, 0, 10.2, 34.5, 71.7];
    const rows = new RelativeTiming().update(field, 1, 115);
    expect(rows.map(r => r.car.id)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    rows.forEach((row, i) => expect(row.gapSeconds).toBeCloseTo(expected[i], 4));
  });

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
      mkCar(4, 4, 0.98, 4), // closest behind (-0.02)
      mkCar(5, 5, 0.91, 3), // behind_lap (-0.09)
    ];

    const rows = computeRelativeRows(field, 0.0, 100, 2, 2);
    expect(rows.map((r) => r.car.id)).toEqual([1, 2, 3, 4, 5]);
    expect(rows[0].lapRelation).toBe('ahead_lap');
    expect(rows[1].gapSeconds).toBeCloseTo(-3.0, 2);
    expect(rows[2].car.isPlayer).toBe(true);
    expect(rows[3].gapSeconds).toBeCloseTo(2.0, 2);
    expect(rows[4].lapRelation).toBe('behind_lap');
  });

  it('keeps cars on the same lap across the line and ignores pit traffic', () => {
    const rows = computeRelativeRows([
      mkCar(1, 1, 0.01, 6), mkCar(2, 2, 0.99, 5, true),
      { ...mkCar(3, 3, 0.98), inPits: true },
    ], 0, 100);
    expect(rows.map(r => r.car.id)).toEqual([1, 2]);
    expect(rows[0].lapRelation).toBe('same_lap');
  });

  it('times passage through a slow corner across the line in both directions', () => {
    for (const leading of [true, false]) {
      const timing = new RelativeTiming();
      for (let i = 0; i <= 30; i++) {
        const d = (0.99 + i * 0.001) % 1;
        const rows = timing.update([
          mkCar(1, 1, d, 5, leading),
          mkCar(2, 2, (d + 0.995) % 1, 5, !leading),
        ], i * 0.2, 100);
        if (i === 30) expect(rows.find(r => !r.car.isPlayer)?.gapSeconds)
          .toBeCloseTo(leading ? 1 : -1, 2);
      }
    }
  });

  it('resets after a session break and switches sides on an overtake', () => {
    const timing = new RelativeTiming();
    const player = mkCar(1, 1, 0.4, 5, true);
    timing.update([player, mkCar(2, 2, 0.399)], 1, 100);
    expect(timing.update([player, mkCar(2, 1, 0.401)], 1.2, 100)[0].gapSeconds).toBeLessThan(0);
    expect(timing.update([player, mkCar(2, 1, 0.45)], 10, 100)[0].gapSeconds).toBeCloseTo(-5);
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
    const close = { ...mkCar(2, 2, 0.4), gapToLeaderS: 0.012 };
    expect(formatStandingsGap(close, true)).toBe('+0.012s');
    expect(formatStandingsGap(close)).toBe('+0.012s');
    expect(formatStandingsGap({ ...close, gapToLeaderS: 2.443 }, true)).toBe('+2.443s');
    expect(formatStandingsGap(mkCar(1, 1, 0.5))).toBe('LEAD');
    expect(formatStandingsGap(mkCar(2, 2, 0.4))).toBe('+1.5s');
    expect(formatStandingsGap({ ...mkCar(3, 3, 0.3), lapsBehindLeader: 2 })).toBe('+2L');
    expect(formatStandingsGap({ ...mkCar(4, 4, 0.2), inPits: true })).toBe('PIT');
  });
});
