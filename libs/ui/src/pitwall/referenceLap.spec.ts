import {
  buildSyntheticReferenceLap,
  computeBrakeCue,
  detectBrakeZones,
  forwardDist,
  sampleReferenceAt,
  sampleReferenceWindow,
  type ReferenceSample,
} from './referenceLap';

describe('referenceLap coaching engine', () => {
  it('computes forward wrap-around distance on a closed 0..1 circuit', () => {
    expect(forwardDist(0.1, 0.35)).toBeCloseTo(0.25, 4);
    expect(forwardDist(0.95, 0.05)).toBeCloseTo(0.1, 4);
  });

  it('detects distinct braking zones from the synthetic reference lap', () => {
    const ref = buildSyntheticReferenceLap();
    const zones = detectBrakeZones(ref.samples);
    expect(zones.length).toBeGreaterThanOrEqual(4);
    for (const z of zones) {
      expect(z.peakBrake).toBeGreaterThanOrEqual(0.3);
      expect(z.endD).toBeGreaterThanOrEqual(z.startD);
      expect(z.targetGear).toBeGreaterThanOrEqual(1);
    }
  });

  it('transitions brake cue cleanly from idle -> approaching -> prepare -> brake_now -> braking', () => {
    const samples: ReferenceSample[] = [];
    for (let i = 0; i <= 100; i++) {
      const d = i / 100;
      const brk = d >= 0.5 && d <= 0.56 ? 0.85 : 0;
      const spd = d >= 0.5 && d <= 0.56 ? 240 - (d - 0.5) * 2000 : 250;
      samples.push({ d, t: d * 90, spd, g: spd > 180 ? 5 : 2, thr: brk > 0 ? 0 : 1, brk });
    }
    const zones = detectBrakeZones(samples);
    expect(zones).toHaveLength(1);

    // Far away -> idle
    const far = computeBrakeCue(zones, samples, 0.1, 250, 5000);
    expect(far.stage).toBe('idle');
    expect(far.countdownProgress).toBe(0);

    // ~1.5s before brake point (at 250 km/h = 69.4 m/s -> ~104m -> 0.0208 lap) -> approaching
    const app = computeBrakeCue(zones, samples, 0.478, 250, 5000);
    expect(app.stage).toBe('approaching');
    expect(app.countdownProgress).toBeGreaterThan(0.2);

    // ~0.2s before brake point -> brake_now
    const now = computeBrakeCue(zones, samples, 0.497, 250, 5000);
    expect(now.stage).toBe('brake_now');
    expect(now.countdownProgress).toBeGreaterThan(0.8);

    // Stopped right before the braking point -> stay idle (no false BRAKE! on grid/pits)
    const stopped = computeBrakeCue(zones, samples, 0.497, 0, 5000);
    expect(stopped.stage).toBe('idle');
    expect(stopped.countdownProgress).toBe(0);

    // Inside braking zone -> braking
    const inside = computeBrakeCue(zones, samples, 0.52, 190, 5000);
    expect(inside.stage).toBe('braking');
    expect(inside.countdownProgress).toBe(1);
    expect(inside.refNow?.brk).toBeCloseTo(0.85, 2);
  });

  it('samples a wrap-around ghost look-ahead window cleanly', () => {
    const ref = buildSyntheticReferenceLap();
    const win = sampleReferenceWindow(ref.samples, 0.99, 0.04, 0.02, 20);
    expect(win).toHaveLength(21);
    expect(win[0].u).toBe(0);
    expect(win[20].u).toBe(1);
    const exact = sampleReferenceAt(ref.samples, 0.5);
    expect(exact).not.toBeNull();
  });
});
