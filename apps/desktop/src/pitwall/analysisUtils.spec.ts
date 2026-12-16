import {
  computeDeltaCurve,
  findBestLapIndex,
  generateDemoSession,
  interpolateSample,
  sanitizeLapSamples,
  type LapSample,
  type RecordedLap,
} from './analysisUtils';

const mkSample = (d: number, t: number, spd: number): LapSample => ({
  d,
  t,
  spd,
  rpm: 6000,
  g: 4,
  thr: 1,
  brk: 0,
  steer: 0,
  fuel: 50,
  tFl: 85,
  tFr: 85,
  tRl: 88,
  tRr: 88,
  ve: 80,
  soc: 60,
});

describe('analysisUtils', () => {
  it('interpolates samples linearly by normalized distance', () => {
    const samples = [mkSample(0.0, 0, 100), mkSample(0.5, 50, 200), mkSample(1.0, 100, 300)];
    const mid = interpolateSample(samples, 0.25);
    expect(mid).not.toBeNull();
    expect(mid!.t).toBeCloseTo(25, 4);
    expect(mid!.spd).toBeCloseTo(150, 4);
  });

  it('computes cumulative time delta (negative = compare lap is faster)', () => {
    const ref: RecordedLap = {
      lapNumber: 1,
      lapTimeMs: 100_000,
      valid: true,
      fuelUsedL: 3,
      maxSpeedKmh: 280,
      samples: [mkSample(0, 0, 200), mkSample(0.5, 50, 200), mkSample(1, 100, 200)],
    };
    const cmp: RecordedLap = {
      lapNumber: 2,
      lapTimeMs: 98_000,
      valid: true,
      fuelUsedL: 3,
      maxSpeedKmh: 285,
      samples: [mkSample(0, 0, 205), mkSample(0.5, 49, 205), mkSample(1, 98, 205)],
    };
    const curve = computeDeltaCurve(ref, cmp, 10);
    expect(curve).toHaveLength(11);
    expect(curve[0].deltaS).toBeCloseTo(0, 4);
    expect(curve[5].deltaS).toBeCloseTo(-1, 4);
    expect(curve[10].deltaS).toBeCloseTo(-2, 4);
  });

  it('selects the fastest valid lap over a faster invalid lap', () => {
    const demo = generateDemoSession();
    expect(demo.laps.length).toBeGreaterThanOrEqual(3);
    const bestIdx = findBestLapIndex(demo.laps);
    expect(demo.laps[bestIdx].valid).toBe(true);
    expect(demo.laps[bestIdx].lapNumber).toBe(3);
  });

  it('strips pit-exit backward wraps to keep samples strictly monotonic', () => {
    const raw = [
      mkSample(0.92, 1, 80),
      mkSample(0.98, 2, 90),
      mkSample(0.02, 3, 120),
      mkSample(0.25, 20, 210),
      mkSample(0.22, 21, 200), // minor jitter dropped
      mkSample(0.6, 50, 260),
    ];
    const clean = sanitizeLapSamples(raw);
    expect(clean.map((s) => s.d)).toEqual([0.02, 0.25, 0.6]);
  });
});
