import {
  EN,
  FR,
  formatRelativeTimeLocalized,
  formatSessionType,
  formatSessionTypeUpper,
  getLocale,
  LOCALE_STORAGE_KEY,
  setLocale,
  subscribeLocale,
  t,
  toggleLocale,
  type TranslationKey,
} from './index';

function extractPlaceholders(text: string): string[] {
  const matches = text.match(/\{(\w+)\}/g) ?? [];
  return [...new Set(matches)].sort();
}

describe('i18n core', () => {
  afterEach(() => {
    setLocale('en');
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LOCALE_STORAGE_KEY);
    }
  });

  it('has 100% key and interpolation placeholder parity between EN and FR', () => {
    const enKeys = Object.keys(EN) as TranslationKey[];
    const frKeys = Object.keys(FR) as TranslationKey[];
    expect(frKeys.sort()).toEqual([...enKeys].sort());

    for (const key of enKeys) {
      expect(EN[key].trim().length, `EN["${key}"] should not be empty`).toBeGreaterThan(0);
      expect(FR[key].trim().length, `FR["${key}"] should not be empty`).toBeGreaterThan(0);
      expect(
        extractPlaceholders(FR[key]),
        `Placeholder mismatch for "${key}"`,
      ).toEqual(extractPlaceholders(EN[key]));
    }
  });

  it('interpolates parameters and switches locales with persistence and subscriptions', () => {
    const seen: string[] = [];
    const unsub = subscribeLocale(() => seen.push(getLocale()));

    expect(getLocale()).toBe('en');
    expect(t('page.dashboard.subDriving', { sim: 'LMU' })).toBe('On track · LMU');

    setLocale('fr');
    expect(getLocale()).toBe('fr');
    expect(t('page.dashboard.subDriving', { sim: 'LMU' })).toBe('En piste · LMU');
    expect(seen).toEqual(['fr']);

    if (typeof localStorage !== 'undefined') {
      expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('fr');
    }

    expect(toggleLocale()).toBe('en');
    expect(getLocale()).toBe('en');
    expect(seen).toEqual(['fr', 'en']);

    unsub();
  });

  it('formats relative timestamps and session types in both EN and FR', () => {
    const now = 1_700_000_000_000;
    expect(formatRelativeTimeLocalized(now - 10_000, now, 'en')).toBe('Just now');
    expect(formatRelativeTimeLocalized(now - 10_000, now, 'fr')).toBe('À l’instant');
    expect(formatRelativeTimeLocalized(now - 5 * 60_000, now, 'en')).toBe('5 min ago');
    expect(formatRelativeTimeLocalized(now - 5 * 60_000, now, 'fr')).toBe('Il y a 5 min');
    expect(formatRelativeTimeLocalized(now - 86_400_000, now, 'fr')).toBe('Hier');

    expect(formatSessionType('qualifying', 'en')).toBe('Qualifying');
    expect(formatSessionType('qualifying', 'fr')).toBe('Qualifications');
    expect(formatSessionTypeUpper('practice', 'fr')).toBe('ESSAIS');
  });
});
