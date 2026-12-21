import {
  buildExportFilename,
  computeDeltaCurve,
  computeTrackDeltaSegments,
  findBestLapIndex,
  findSecondBestLapIndex,
  findNearestTrackPoint,
  generateDemoSession,
  hasVirtualEnergyData,
  interpolateSample,
  interpolateTrackPoint,
  isCompleteLap,
  parseRecordedSessionJson,
  projectTrackPoints,
  sanitizeLapSamples,
  summarizeSession,
  type LapSample,
  type RecordedLap,
} from './analysisUtils';

const mkSample = (d: number, t: number, spd: number, x?: number, z?: number): LapSample => ({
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
  ...(x != null ? { x } : {}),
  ...(z != null ? { z } : {}),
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

  it('projects world (x, z) coordinates preserving aspect ratio within bounds', () => {
    const demo = generateDemoSession();
    const pts = projectTrackPoints(demo.laps[0].samples, 300, 200, 14);
    expect(pts.length).toBe(demo.laps[0].samples.length);
    for (const p of pts) {
      expect(p.x).toBeGreaterThanOrEqual(13.9);
      expect(p.x).toBeLessThanOrEqual(286.1);
      expect(p.y).toBeGreaterThanOrEqual(13.9);
      expect(p.y).toBeLessThanOrEqual(186.1);
    }
    expect(projectTrackPoints([mkSample(0, 0, 100), mkSample(1, 10, 100)], 300, 200)).toEqual([]);
  });

  it('computes per-segment delta heatmap (negative rateS = B gaining, positive = B losing)', () => {
    const ref: LapSample[] = [];
    const cmp: LapSample[] = [];
    for (let i = 0; i <= 20; i++) {
      const d = i / 20;
      const angle = d * Math.PI * 2;
      const x = Math.cos(angle) * 400;
      const z = Math.sin(angle) * 200;
      const refT = d * 100;
      const cmpOffset = d <= 0.5 ? -4 * d : -2 + 8 * (d - 0.5);
      ref.push(mkSample(d, refT, 200, x, z));
      cmp.push(mkSample(d, refT + cmpOffset, 200, x, z));
    }

    const map = computeTrackDeltaSegments(ref, cmp, 280, 200, 16, 20);
    expect(map.segments).toHaveLength(20);
    expect(map.segments[2].rateS).toBeLessThan(0);
    expect(map.segments[15].rateS).toBeGreaterThan(0);
    expect(map.maxAbsRateS).toBeGreaterThan(0);

    const mid = interpolateTrackPoint(map.points, 0.5);
    expect(mid).not.toBeNull();
    const snapped = findNearestTrackPoint(map.points, mid!.x + 1, mid!.y - 1, 20);
    expect(snapped).not.toBeNull();
    expect(snapped!.d).toBeCloseTo(0.5, 1);

    let signedArea = 0;
    for (let i = 0; i < map.points.length - 1; i++) {
      const a = map.points[i];
      const b = map.points[i + 1];
      signedArea += a.x * b.y - b.x * a.y;
    }
    expect(signedArea).toBeLessThan(0);
  });

  it('summarizes, parses, and names exported sessions cleanly', () => {
    const demo = generateDemoSession();
    const summary = summarizeSession(demo);
    expect(summary.lapCount).toBe(demo.laps.length);
    expect(summary.bestLapMs).toBeCloseTo(demo.laps[2].lapTimeMs, 1);

    const roundTripped = parseRecordedSessionJson(JSON.parse(JSON.stringify(demo)));
    expect(roundTripped.trackName).toBe(demo.trackName);
    expect(roundTripped.laps).toHaveLength(demo.laps.length);

    expect(() => parseRecordedSessionJson({ laps: [] })).toThrow(/at least one recorded lap/i);
    expect(buildExportFilename(demo)).toMatch(/^pitwall-lmu-circuit-de-la-sarthe-demo-\d{4}-\d{2}-\d{2}\.json$/);
  });

  it('ignores partial aborted lap fragments when choosing best and compare laps', () => {
    const fullSamples = (totalS: number) =>
      Array.from({ length: 25 }, (_, i) => mkSample(i / 24, (i / 24) * totalS, 200));
    const partialSamples = Array.from({ length: 18 }, (_, i) =>
      mkSample((i / 17) * 0.35, (i / 17) * 36, 180),
    );
    const laps: RecordedLap[] = [
      { lapNumber: 9, lapTimeMs: 443_889, valid: true, fuelUsedL: 2.8, maxSpeedKmh: 240, samples: fullSamples(443.889) },
      { lapNumber: 10, lapTimeMs: 99_215, valid: true, fuelUsedL: 2.4, maxSpeedKmh: 251, samples: fullSamples(99.215) },
      { lapNumber: 11, lapTimeMs: 98_540, valid: true, fuelUsedL: 2.4, maxSpeedKmh: 251, samples: fullSamples(98.54) },
      { lapNumber: 12, lapTimeMs: 36_040, valid: true, fuelUsedL: 0.9, maxSpeedKmh: 210, samples: partialSamples },
    ];

    expect(isCompleteLap(laps[3])).toBe(false);
    expect(isCompleteLap(laps[2])).toBe(true);

    const best = findBestLapIndex(laps);
    expect(laps[best].lapNumber).toBe(11);
    const cmp = findSecondBestLapIndex(laps, best);
    expect(laps[cmp].lapNumber).toBe(10);
  });

  it('detects Virtual Energy only when samples carry real non-zero VE data', () => {
    const gteSamples = [
      { ...mkSample(0.1, 10, 200), ve: 0 },
      { ...mkSample(0.5, 50, 210), ve: 0 },
    ];
    const noVeSamples = [
      { ...mkSample(0.1, 10, 200), ve: undefined },
      { ...mkSample(0.5, 50, 210), ve: undefined },
    ];
    const hypercarSamples = [
      { ...mkSample(0.1, 10, 250), ve: 78.4 },
      { ...mkSample(0.5, 50, 260), ve: 76.9 },
    ];

    expect(hasVirtualEnergyData(gteSamples)).toBe(false);
    expect(hasVirtualEnergyData(noVeSamples)).toBe(false);
    expect(hasVirtualEnergyData(hypercarSamples)).toBe(true);
  });
});
