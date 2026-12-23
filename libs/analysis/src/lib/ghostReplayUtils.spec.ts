import {
  buildSmoothSvgPath,
  generateDemoSession,
  sanitizeLapSamples,
  type LapSample,
} from './analysisUtils';
import {
  buildTrackSpline,
  carDistanceMetres,
  detectCornerSegments,
  evaluateSplineSegment,
  hasTrackCoordinates,
  interpolateSampleByTime,
  sampleCarPose,
  sampleCarPoseOnSpline,
} from './ghostReplayUtils';

function makeCircleLap(count: number, radiusM = 120, includeEndpoint = false): LapSample[] {
  const total = includeEndpoint ? count + 1 : count;
  const out: LapSample[] = [];
  for (let i = 0; i < total; i++) {
    const frac = includeEndpoint ? i / count : i / count;
    const angle = frac * Math.PI * 2;
    out.push({
      d: frac * 0.99,
      t: frac * 60,
      spd: 140,
      rpm: 6500,
      g: 3,
      thr: 0.9,
      brk: 0,
      steer: 25,
      fuel: 40,
      tFl: 85,
      tFr: 85,
      tRl: 85,
      tRr: 85,
      x: Math.cos(angle) * radiusM,
      z: Math.sin(angle) * radiusM,
    });
  }
  return out;
}

describe('ghostReplayUtils', () => {
  it('separates slowdowns during sustained steering and localizes the loss', () => {
    const ref = makeCircleLap(500).map((p, i) => ({
      ...p,
      steer: i > 140 && i < 310 ? 60 : 0,
      spd: Math.min(165, 80 + 6 * Math.min(Math.abs(i - 170), Math.abs(i - 280))),
    }));
    const other = ref.map((p, i) => ({ ...p, t: p.t + (i >= 278 ? 0.4 : 0) }));
    const corners = detectCornerSegments(ref, other);
    expect(corners).toHaveLength(2);
    expect(corners[0].deltaS).toBeCloseTo(0);
    expect(corners[1].deltaS).toBeCloseTo(0.4);
    expect(detectCornerSegments(ref, other.slice(0, 271))[1].deltaS).toBeNull();
  });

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

  it('builds a closed Centripetal Catmull-Rom spline with C1-continuous car heading across vertices', () => {
    // Coarse 16-sample circle (22.5 deg per segment) to verify rounded curve interpolation
    const samples = makeCircleLap(16, 120, false);
    const spline = buildTrackSpline(samples);
    expect(spline).not.toBeNull();
    if (!spline) return;
    expect(spline.isClosed).toBe(true);
    expect(spline.telemetrySegCount).toBe(15);
    // Includes 1 synthetic S/F loop-closing visual Bezier segment
    expect(spline.segments.length).toBe(16);
    expect(spline.segments[15].isClosing).toBe(true);

    // Midpoint of a curved segment should lie near the true circle radius (120m), NOT on the chord (~117.7m)
    const midPt = evaluateSplineSegment(spline.segments[2], 0.5);
    const midRadius = Math.hypot(midPt.x, midPt.z);
    expect(midRadius).toBeGreaterThan(119.5);
    expect(midRadius).toBeLessThan(120.5);

    // Heading must stay C1-continuous across a sample vertex boundary
    const boundaryT = samples[4].t;
    const before = sampleCarPoseOnSpline(spline, samples, 'time', boundaryT - 0.001);
    const after = sampleCarPoseOnSpline(spline, samples, 'time', boundaryT + 0.001);
    expect(before).not.toBeNull();
    expect(after).not.toBeNull();
    if (!before || !after) return;
    const angleDiff = Math.abs(
      Math.atan2(
        Math.sin(after.headingRad - before.headingRad),
        Math.cos(after.headingRad - before.headingRad),
      ),
    );
    expect(angleDiff).toBeLessThan(0.01);
  });

  it('builds smooth SVG cubic Bezier paths for track outlines', () => {
    const pts = Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      return { x: 50 + Math.cos(a) * 30, y: 50 + Math.sin(a) * 30 };
    });
    const path = buildSmoothSvgPath(pts, true);
    expect(path.startsWith('M')).toBe(true);
    expect(path).toContain(' C');
    expect(path.endsWith('Z')).toBe(true);
  });
});
