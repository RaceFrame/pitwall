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
  it('distinguishes LMU warm-up from the target and both hot bands', () => {
    const target = 92;
    expect(tireColor(30, target)).toBe('#4aa3ff');
    const warming = [45, 50, 55, 60, 70, 80].map((t) => tireColor(t, target));
    expect(new Set(warming).size).toBe(warming.length);
    expect(warming).not.toContain('#4aa3ff');
    expect(warming).not.toContain('#2ee6a0');
    expect(tireColor(85, target)).toBe('#2ee6a0');
    expect(tireColor(98, target)).toBe('#2ee6a0');
    expect(tireColor(99, target)).toBe('#ffb020');
    expect(tireColor(108, target)).toBe('#ffb020');
    expect(tireColor(109, target)).toBe('#ff3b46');
    expect(tireColor(85, 75)).toBe('#ffb020');
  });

  it('keeps unavailable tyres neutral and ignores unusable targets', () => {
    for (const t of [NaN, 0, -1, Infinity]) expect(tireColor(t, 92)).toBe('var(--tx-2)');
    for (const bad of [0, NaN, 350, Infinity]) expect(tireColor(85, bad)).toBe(tireColor(85));
  });

  it('maps temperature to the cold→optimal→hot ramp', () => {
    expect(tireColor(60)).toBe('#4aa3ff'); // cold
    expect(tireColor(85)).toBe('#2ee6a0'); // optimal
    expect(tireColor(96)).toBe('#ffb020'); // warm
    expect(tireColor(110)).toBe('#ff3b46'); // hot
  });
});
