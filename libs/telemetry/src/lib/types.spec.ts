import { emptyFrame } from './types';

describe('emptyFrame', () => {
  it('carries the requested source', () => {
    expect(emptyFrame('iracing').source).toBe('iracing');
    expect(emptyFrame('acc').source).toBe('acc');
    expect(emptyFrame('lmu').source).toBe('lmu');
    expect(emptyFrame('mock').source).toBe('mock');
  });

  it('zeroes the driving inputs and on the first lap', () => {
    const frame = emptyFrame('mock');
    expect(frame.speedMs).toBe(0);
    expect(frame.rpm).toBe(0);
    expect(frame.gear).toBe(0);
    expect(frame.throttle).toBe(0);
    expect(frame.brake).toBe(0);
    expect(frame.clutch).toBe(0);
    expect(frame.lap.current).toBe(1);
    expect(frame.lap.bestMs).toBeNull();
    expect(frame.lap.deltaMs).toBeNull();
  });

  it('stamps a fresh timestamp and 4-corner tyre tuples', () => {
    const before = Date.now();
    const frame = emptyFrame('mock');
    expect(frame.timestamp).toBeGreaterThanOrEqual(before);
    expect(frame.tyres.tempC).toHaveLength(4);
    expect(frame.tyres.pressureKpa).toHaveLength(4);
  });

  it('returns independent objects on each call', () => {
    const a = emptyFrame('mock');
    const b = emptyFrame('mock');
    expect(a).not.toBe(b);
    expect(a.tyres.tempC).not.toBe(b.tyres.tempC);
  });
});
