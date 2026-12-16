import { generateDemoSession, sanitizeLapSamples } from './analysisUtils';
import {
  carDistanceMetres,
  detectCornerSegments,
  hasTrackCoordinates,
  interpolateSampleByTime,
  sampleCarPose,
} from './ghostReplayUtils';

describe('ghostReplayUtils', () => {
  it('interpolates telemetry cleanly by elapsed lap time', () => {
    const demo = generateDemoSession();
    const samples = sanitizeLapSamples(demo.laps[0].samples);
    const totalT = samples[samples.length - 1].t;
    const mid = interpolateSampleByTime(samples, totalT * 0.5);
    expect(mid).not.toBeNull();
    expect(mid!.t).toBeCloseTo(totalT * 0.5, 4);
    expect(mid!.d).toBeGreaterThan(0.2);
    expect(mid!.d).toBeLessThan(0.8);
  });

  it('computes car world pose and positive separation in Time-sync mode', () => {
    const demo = generateDemoSession();
    const refSamples = sanitizeLapSamples(demo.laps[2].samples); // fastest lap (L3)
    const cmpSamples = sanitizeLapSamples(demo.laps[0].samples); // slower lap (L1)
    expect(hasTrackCoordinates(refSamples)).toBe(true);

    const t = 45;
    const poseA = sampleCarPose(refSamples, 'time', t);
    const poseB = sampleCarPose(cmpSamples, 'time', t);
    expect(poseA).not.toBeNull();
    expect(poseB).not.toBeNull();
    expect(Number.isFinite(poseA!.headingRad)).toBe(true);
    // At t = 45s, the faster lap should be physically separated from the slower lap
    expect(carDistanceMetres(poseA!, poseB!)).toBeGreaterThan(5);
  });

  it('segments Le Mans demo into numbered corners with per-corner time deltas', () => {
    const demo = generateDemoSession();
    const refSamples = sanitizeLapSamples(demo.laps[2].samples);
    const cmpSamples = sanitizeLapSamples(demo.laps[0].samples);
    const corners = detectCornerSegments(refSamples, cmpSamples);

    expect(corners.length).toBeGreaterThanOrEqual(5);
    expect(corners[0].index).toBe(1);
    for (const c of corners) {
      expect(c.endD).toBeGreaterThanOrEqual(c.startD);
      expect(c.deltaS).not.toBeNull();
      expect(c.refMinSpeedKmh).toBeGreaterThan(0);
    }
  });
});
