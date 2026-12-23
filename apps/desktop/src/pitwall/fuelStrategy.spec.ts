import {
  calculateFuelStrategy,
  DEFAULT_FUEL_CONFIG,
  deriveBaselineFromSession,
  deriveRaceLengthFromSession,
  findMatchingSessionSummary,
  formatLiveSessionLength,
} from './fuelStrategy';
import { buildStintReport, buildCoaching, summarizeSession, usableLap, generateDemoSession, type RecordedSessionSummary } from '@pitwall/analysis';

describe('fuelStrategy', () => {
  it('rejects the stale garage clock even in legacy Interlagos recordings', () => {
    const session = generateDemoSession();
    const make = (lapNumber:number, duration:number, offset=0) => ({
      ...session.laps[0], valid:true, lapNumber, lapTimeMs:duration*1000, fuelUsedL:2.67,
      samples:session.laps[0].samples.map(s=>({...s,t:offset+s.d*(duration-offset)})),
    });
    const pit=make(22,6035.229,5915.689), a=make(23,97.844), b=make(25,97.532);
    const laps=[pit,a,make(24,105.969),b];
    const record={...session,laps};
    expect(usableLap(pit)).toBe(false);
    expect(summarizeSession({...session,laps:[pit]}).referenceLapMs).toBeNull();
    expect(deriveBaselineFromSession({...session,laps:[pit]})).toBeNull();
    const baseline=deriveBaselineFromSession(record);
    expect(baseline?.lapTimeSec).toBe(97.7);
    expect(calculateFuelStrategy({...DEFAULT_FUEL_CONFIG,...baseline,raceMinutes:30,marginLaps:1})?.totalFuelL).toBeCloseTo(53.4);
    expect(buildStintReport(record,b,a).avgValidLapMs).toBeCloseTo(97688);
    expect(buildCoaching(record).exercise).toBeNull();
  });
  it('excludes a mid-lap fuel reset even when net consumption is positive', () => {
    const session = generateDemoSession();
    const clean = session.laps[0];
    const reset = {
      ...clean, valid: true, fuelUsedL: 0.1777,
      samples: clean.samples.map((s) => ({
        ...s, fuel: s.d < 0.5 ? 10.69 : 13.44 - (s.d - 0.5) * 5.84,
      })),
    };
    expect(deriveBaselineFromSession({ ...session, laps: [reset] })).toBeNull();
    expect(deriveBaselineFromSession({ ...session, laps: [reset, clean] })?.fuelPerLapL)
      .toBe(clean.fuelUsedL);
  });

  it('computes sprint race fuel with zero pit stops', () => {
    // Interlagos LMH example: 97.7s lap, 1.8 L/lap, 40-min race
    const res = calculateFuelStrategy({
      ...DEFAULT_FUEL_CONFIG,
      mode: 'timed',
      raceMinutes: 40,
      lapTimeSec: 97.7,
      fuelPerLapL: 1.8,
      vePerLapPct: 0,
      tankCapacityL: 90,
      marginLaps: 1.5,
    });
    if (!res) throw new Error("Missing estimate");
    expect(res.estimatedLaps).toBe(25); // ceil(2400 / 97.7) = 25
    expect(res.pitStops).toBe(0);
    expect(res.startingFuelL).toBeCloseTo(26.5 * 1.8, 2);
    expect(res.limitingFactor).toBe('none');
  });

  it('caps starting fuel to a single LMU Virtual Energy stint when VE limits before tank', () => {
    // 60-min race at Le Mans: 205s/lap (18 laps), 4.1 L/lap, 8% VE/lap → 12 laps/stint by VE
    const res = calculateFuelStrategy({
      ...DEFAULT_FUEL_CONFIG,
      mode: 'timed',
      raceMinutes: 60,
      lapTimeSec: 205,
      fuelPerLapL: 4.1,
      vePerLapPct: 8.0,
      tankCapacityL: 90, // 21 laps by fuel, but VE limits to 12 laps!
      marginLaps: 1,
    });
    if (!res) throw new Error("Missing estimate");
    expect(res.stintLapsByVe).toBe(12);
    expect(res.effectiveStintLaps).toBe(12);
    expect(res.pitStops).toBe(1);
    expect(res.limitingFactor).toBe('virtualEnergy');
    // Only loads ~12.5 laps of fuel instead of full 90L tank
    expect(res.startingFuelL).toBeCloseTo(12.5 * 4.1, 2);
  });

  it('derives realistic lap time, fuel/lap and VE/lap from a recorded session', () => {
    const demo = generateDemoSession();
    const base = deriveBaselineFromSession(demo);
    expect(base).not.toBeNull();
    expect(base!.fuelPerLapL).toBeCloseTo(4.1, 1);
    expect(base!.vePerLapPct).toBeGreaterThan(5);
    expect(base!.lapTimeSec).toBeGreaterThan(100);
  });

  it('matches exact car+track first, falls back to same-track estimate, and avoids stale car mismatch', () => {
    const summaries: RecordedSessionSummary[] = [
      {
        id: '1',
        source: 'lmu',
        trackName: 'Autódromo José Carlos Pace',
        carName: 'Porsche 911 GT3 R LMGT3',
        sessionType: 'practice',
        startedAtMs: 2000,
        lapCount: 5,
        bestLapMs: 97_383,
      },
      {
        id: '2',
        source: 'lmu',
        trackName: 'Spa-Francorchamps',
        carName: 'BMW M4 LMGT3',
        sessionType: 'race',
        startedAtMs: 1000,
        lapCount: 8,
        bestLapMs: 138_200,
      },
    ];

    const exact = findMatchingSessionSummary(summaries, {
      carName: 'Porsche 911 GT3 R LMGT3',
      trackName: 'Autódromo José Carlos Pace',
    });
    expect(exact?.kind).toBe('exact');
    expect(exact?.summary.id).toBe('1');

    const trackFallback = findMatchingSessionSummary(summaries, {
      carName: 'BMW M4 LMGT3',
      trackName: 'Autódromo José Carlos Pace',
    });
    expect(trackFallback?.kind).toBe('track');
    expect(trackFallback?.summary.id).toBe('1');

    const none = findMatchingSessionSummary(summaries, {
      carName: 'Ferrari 296 LMGT3',
      trackName: 'Monza',
    });
    expect(none).toBeNull();
  });

  it('auto-derives timed or lap race length only from active Race sessions', () => {
    expect(
      deriveRaceLengthFromSession({
        sessionType: 'race',
        totalLaps: null,
        sessionDurationSec: 1_800,
      }),
    ).toEqual({ mode: 'timed', raceMinutes: 30 });

    expect(
      deriveRaceLengthFromSession({
        sessionType: 'race',
        totalLaps: 25,
        sessionDurationSec: undefined,
      }),
    ).toEqual({ mode: 'laps', raceLaps: 25 });

    // Practice/Qualifying clocks must never clobber the configured race duration.
    expect(
      deriveRaceLengthFromSession({
        sessionType: 'qualifying',
        totalLaps: null,
        sessionDurationSec: 600,
      }),
    ).toBeNull();
    expect(
      deriveRaceLengthFromSession({
        sessionType: 'practice',
        totalLaps: null,
        sessionDurationSec: 900,
      }),
    ).toBeNull();
  });

  it('formats live session length for any session type without inventing defaults', () => {
    expect(
      formatLiveSessionLength({
        sessionType: 'practice',
        totalLaps: null,
        sessionDurationSec: 21_605,
      }),
    ).toBe('6h practice');

    expect(
      formatLiveSessionLength({
        sessionType: 'race',
        totalLaps: null,
        sessionDurationSec: 1_800,
      }),
    ).toBe('30m race');

    expect(
      formatLiveSessionLength({
        sessionType: 'qualifying',
        totalLaps: null,
        sessionDurationSec: 900,
      }),
    ).toBe('15m qualifying');

    expect(
      formatLiveSessionLength({
        sessionType: 'race',
        totalLaps: 25,
        sessionDurationSec: undefined,
      }),
    ).toBe('25 laps');

    expect(
      formatLiveSessionLength({
        sessionType: 'practice',
        totalLaps: null,
        sessionDurationSec: undefined,
      }),
    ).toBeNull();
  });
});
