import { formatFuel, formatPercent, formatPercentValue, formatSessionClock } from './format';

it('distinguishes the live countdown from a missing clock', () => {
  expect(formatSessionClock(2290)).toBe('38:10');
  expect(formatSessionClock(3601)).toBe('1:00:01');
  expect(formatSessionClock(0.1)).toBe('00:01');
  expect(formatSessionClock(0)).toBe('00:00');
  for (const value of [null, undefined, -1, Infinity, NaN]) {
    expect(formatSessionClock(value)).toBeNull();
  }
});

describe('formatFuel', () => {
  it('formats with a default of one decimal', () => {
    expect(formatFuel(42.5)).toBe('42.5 L');
    expect(formatFuel(42.54)).toBe('42.5 L');
  });

  it('honors a custom precision', () => {
    expect(formatFuel(42.567, 2)).toBe('42.57 L');
    expect(formatFuel(42, 0)).toBe('42 L');
  });

  it('renders non-finite input as a placeholder', () => {
    expect(formatFuel(Number.NaN)).toBe('-- L');
  });
});

describe('formatPercent', () => {
  it('formats a fraction as a percentage', () => {
    expect(formatPercent(0.75)).toBe('75%');
    expect(formatPercent(0.125, 1)).toBe('12.5%');
  });

  it('clamps fractions outside [0, 1]', () => {
    expect(formatPercent(1.5)).toBe('100%');
    expect(formatPercent(-0.2)).toBe('0%');
  });
});

describe('formatPercentValue', () => {
  it('formats an already-scaled percentage', () => {
    expect(formatPercentValue(75)).toBe('75%');
    expect(formatPercentValue(12.5, 1)).toBe('12.5%');
  });

  it('clamps to the 0-100 range', () => {
    expect(formatPercentValue(150)).toBe('100%');
    expect(formatPercentValue(-10)).toBe('0%');
  });

  it('renders non-finite input as a placeholder', () => {
    expect(formatPercentValue(Number.NaN)).toBe('--%');
  });
});
