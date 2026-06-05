import { generateMockFrame } from './mock';

describe('generateMockFrame', () => {
  it('is deterministic for a given seed (apart from timestamp)', () => {
    const { timestamp: _t1, ...a } = generateMockFrame(12.5);
    const { timestamp: _t2, ...b } = generateMockFrame(12.5);
    expect(a).toEqual(b);
  });

  it('always tags frames as the mock source', () => {
    expect(generateMockFrame(0).source).toBe('mock');
    expect(generateMockFrame(123.4).source).toBe('mock');
  });

  it('keeps normalised inputs within 0..1', () => {
    for (let t = 0; t < 30; t += 0.37) {
      const f = generateMockFrame(t);
      for (const v of [f.throttle, f.brake, f.clutch]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });

  it('keeps rpm, gear and speed within plausible physical bounds', () => {
    for (let t = 0; t < 60; t += 0.5) {
      const f = generateMockFrame(t);
      expect(f.rpm).toBeGreaterThanOrEqual(0);
      expect(f.rpm).toBeLessThanOrEqual(9000);
      expect(f.gear).toBeGreaterThanOrEqual(1);
      expect(f.gear).toBeLessThanOrEqual(6);
      expect(f.speedMs).toBeGreaterThanOrEqual(0);
      expect(f.speedMs).toBeLessThanOrEqual(80);
    }
  });

  it('advances the lap counter over time', () => {
    expect(generateMockFrame(10).lap.current).toBe(1);
    expect(generateMockFrame(200).lap.current).toBeGreaterThan(1);
  });

  it('reports four tyre readings', () => {
    const f = generateMockFrame(5);
    expect(f.tyres.tempC).toHaveLength(4);
    expect(f.tyres.pressureKpa).toHaveLength(4);
  });
});
