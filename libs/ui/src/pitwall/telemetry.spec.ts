import { describe, expect, it } from 'vitest';
import { fmtTime, tireColor } from './telemetry';

describe('fmtTime', () => {
  it('formats seconds as m:ss.mmm', () => {
    expect(fmtTime(91.205)).toBe('1:31.205');
    expect(fmtTime(0)).toBe('0:00.000');
    expect(fmtTime(125.5)).toBe('2:05.500');
  });

  it('returns a placeholder for null/undefined', () => {
    expect(fmtTime(null)).toBe('--:--.---');
    expect(fmtTime(undefined)).toBe('--:--.---');
  });
});

describe('tireColor', () => {
  it('maps temperature to the cold→optimal→hot ramp', () => {
    expect(tireColor(60)).toBe('#4aa3ff'); // cold
    expect(tireColor(85)).toBe('#2ee6a0'); // optimal
    expect(tireColor(96)).toBe('#ffb020'); // warm
    expect(tireColor(110)).toBe('#ff3b46'); // hot
  });
});
