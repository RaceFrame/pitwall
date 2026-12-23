import {
  brakeDiscColor,
  compoundStyle,
  computeTrackLimitsSummary,
  gripLevelLabel,
  skyLabel,
  wetnessLabel,
} from './enduranceWidgets';

describe('enduranceWidgets helpers', () => {
  it('maps brake disc temperatures across cold, optimal, hot, and overheating ranges', () => {
    expect(brakeDiscColor(NaN)).toBe('var(--tx-2)');
    expect(brakeDiscColor(0)).toBe('var(--tx-2)');
    expect(brakeDiscColor(220)).toBe('#2ee6a0');
    expect(brakeDiscColor(520)).toBe('#ffb020');
    expect(brakeDiscColor(720)).toBe('#ff3b46');
    expect(brakeDiscColor(180)).toBe('#4aa3ff');
    expect(brakeDiscColor(420)).toBe('#2ee6a0');
    expect(brakeDiscColor(640)).toBe('#ffb020');
    expect(brakeDiscColor(810)).toBe('#ff3b46');
  });

  it('normalizes LMU tyre compound labels to WEC color badges', () => {
    expect(compoundStyle('Soft').short).toBe('SOFT');
    expect(compoundStyle('Medium').short).toBe('MED');
    expect(compoundStyle('Hard').short).toBe('HARD');
    expect(compoundStyle('Wet').short).toBe('WET');
    expect(compoundStyle('Intermediate')).toMatchObject({ short: 'INT', color: '#2ee6a0' });
    expect(compoundStyle('Medium').color).toBe('#f5b700');
    expect(compoundStyle('Wet').color).toBe('#3898ff');
  });

  it('computes LMU track-limit penalty points and warning severity accurately', () => {
    const ok = computeTrackLimitsSummary(1, 6, 2);
    expect(ok.points).toBeCloseTo(0.5, 4);
    expect(ok.maxPoints).toBeCloseTo(3.0, 4);
    expect(ok.severity).toBe('ok');

    const warn = computeTrackLimitsSummary(3, 6, 2);
    expect(warn.points).toBeCloseTo(1.5, 4);
    expect(warn.severity).toBe('warn');

    const danger = computeTrackLimitsSummary(5, 6, 2);
    expect(danger.points).toBeCloseTo(2.5, 4);
    expect(danger.severity).toBe('danger');
  });

  it('maps track grip & wetness labels cleanly', () => {
    expect(gripLevelLabel(0)).toBe('GREEN');
    expect(gripLevelLabel(3)).toBe('HIGH');
    expect(wetnessLabel(0.01).label).toBe('DRY');
    expect(wetnessLabel(0.15).label).toBe('DAMP');
    expect(wetnessLabel(0.45).label).toBe('WET');
    expect(wetnessLabel(0.8).label).toBe('SOAKED');
  });

  it('maps LMU cloud coverage enum codes to sky labels', () => {
    expect(skyLabel(0)).toBe('CLEAR');
    expect(skyLabel(1)).toBe('LIGHT CLOUDS');
    expect(skyLabel(4)).toBe('OVERCAST');
    expect(skyLabel(10)).toBe('STORM');
    expect(skyLabel(42)).toBe('42%');
  });

  it('localizes weather, grip and wetness labels in French', () => {
    expect(gripLevelLabel(0, 'fr')).toBe('VERTE');
    expect(gripLevelLabel(3, 'fr')).toBe('ÉLEVÉ');
    expect(wetnessLabel(0.01, 'fr').label).toBe('SEC');
    expect(wetnessLabel(0.8, 'fr').label).toBe('DÉTREMPÉ');
    expect(skyLabel(0, 'fr')).toBe('DÉGAGÉ');
    expect(skyLabel(10, 'fr')).toBe('ORAGE');
  });
});
