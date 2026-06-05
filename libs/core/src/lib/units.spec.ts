import {
  clamp01,
  deltaToString,
  gearToString,
  kphToMph,
  lapTimeToString,
  msToKph,
  radToDeg,
} from './units';

describe('clamp01', () => {
  it('passes through values already inside [0, 1]', () => {
    expect(clamp01(0)).toBe(0);
    expect(clamp01(0.5)).toBe(0.5);
    expect(clamp01(1)).toBe(1);
  });

  it('clamps out-of-range values', () => {
    expect(clamp01(-0.3)).toBe(0);
    expect(clamp01(1.7)).toBe(1);
  });

  it('treats non-finite input as 0', () => {
    expect(clamp01(Number.NaN)).toBe(0);
    expect(clamp01(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clamp01(Number.NEGATIVE_INFINITY)).toBe(0);
  });
});

describe('radToDeg', () => {
  it('converts known angles', () => {
    expect(radToDeg(0)).toBe(0);
    expect(radToDeg(Math.PI)).toBeCloseTo(180);
    expect(radToDeg(Math.PI / 2)).toBeCloseTo(90);
    expect(radToDeg(-Math.PI)).toBeCloseTo(-180);
  });
});

describe('msToKph', () => {
  it('converts meters per second to kph', () => {
    expect(msToKph(0)).toBe(0);
    expect(msToKph(10)).toBeCloseTo(36);
    expect(msToKph(27.78)).toBeCloseTo(100.008);
  });
});

describe('kphToMph', () => {
  it('converts kph to mph', () => {
    expect(kphToMph(0)).toBe(0);
    expect(kphToMph(100)).toBeCloseTo(62.137, 3);
    expect(kphToMph(160.934)).toBeCloseTo(100, 2);
  });
});

describe('lapTimeToString', () => {
  it('formats a typical lap time', () => {
    expect(lapTimeToString(83456)).toBe('1:23.456');
  });

  it('handles sub-second times', () => {
    expect(lapTimeToString(999)).toBe('0:00.999');
    expect(lapTimeToString(0)).toBe('0:00.000');
  });

  it('zero-pads seconds and milliseconds', () => {
    expect(lapTimeToString(61000)).toBe('1:01.000');
    expect(lapTimeToString(60050)).toBe('1:00.050');
  });

  it('handles multi-minute times', () => {
    expect(lapTimeToString(600000)).toBe('10:00.000');
  });

  it('rounds fractional milliseconds', () => {
    expect(lapTimeToString(1234.6)).toBe('0:01.235');
    expect(lapTimeToString(999.4)).toBe('0:00.999');
  });

  it('renders unset/invalid times as placeholders', () => {
    expect(lapTimeToString(-1)).toBe('--:--.---');
    expect(lapTimeToString(Number.NaN)).toBe('--:--.---');
    expect(lapTimeToString(Number.POSITIVE_INFINITY)).toBe('--:--.---');
  });
});

describe('deltaToString', () => {
  it('formats positive deltas with a plus sign', () => {
    expect(deltaToString(123)).toBe('+0.123');
  });

  it('formats negative deltas with a minus sign', () => {
    expect(deltaToString(-456)).toBe('-0.456');
  });

  it('renders zero as a positive delta', () => {
    expect(deltaToString(0)).toBe('+0.000');
  });

  it('keeps the minute shape for large gaps', () => {
    expect(deltaToString(62500)).toBe('+1:02.500');
    expect(deltaToString(-62500)).toBe('-1:02.500');
  });

  it('rounds fractional milliseconds', () => {
    expect(deltaToString(123.6)).toBe('+0.124');
    expect(deltaToString(-123.6)).toBe('-0.124');
  });

  it('renders non-finite input as a placeholder', () => {
    expect(deltaToString(Number.NaN)).toBe('--.---');
    expect(deltaToString(Number.NEGATIVE_INFINITY)).toBe('--.---');
  });
});

describe('gearToString', () => {
  it('maps reverse to R', () => {
    expect(gearToString(-1)).toBe('R');
    expect(gearToString(-2)).toBe('R');
  });

  it('maps neutral to N', () => {
    expect(gearToString(0)).toBe('N');
  });

  it('renders forward gears as their number', () => {
    expect(gearToString(1)).toBe('1');
    expect(gearToString(6)).toBe('6');
  });

  it('truncates fractional gear indices', () => {
    expect(gearToString(3.9)).toBe('3');
  });
});
