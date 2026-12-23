export type Locale = 'en' | 'fr';

export const SUPPORTED_LOCALES: readonly Locale[] = ['en', 'fr'] as const;

export interface LocaleMeta {
  code: Locale;
  short: string;
  nativeName: string;
  intl: string;
}

export const LOCALE_META: Record<Locale, LocaleMeta> = {
  en: {
    code: 'en',
    short: 'EN',
    nativeName: 'English',
    intl: 'en-US',
  },
  fr: {
    code: 'fr',
    short: 'FR',
    nativeName: 'Français',
    intl: 'fr-FR',
  },
};

export type TranslationParams = Record<string, string | number>;
