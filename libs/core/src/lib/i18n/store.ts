import { EN, type TranslationKey } from './en';
import { FR } from './fr';
import {
  LOCALE_META,
  type Locale,
  type TranslationParams,
} from './types';

export const LOCALE_STORAGE_KEY = 'pitwall.locale.v1';

const DICTIONARIES: Record<Locale, Record<TranslationKey, string>> = {
  en: EN,
  fr: FR,
};

export function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'fr';
}

function normalizeLocale(raw: string | null | undefined): Locale | null {
  if (!raw) return null;
  const lower = raw.trim().toLowerCase();
  if (lower === 'fr' || lower.startsWith('fr-')) return 'fr';
  if (lower === 'en' || lower.startsWith('en-')) return 'en';
  return null;
}

function isVitestEnv(): boolean {
  return (
    typeof process !== 'undefined' &&
    typeof process.env === 'object' &&
    process.env !== null &&
    Boolean(process.env['VITEST'])
  );
}

/**
 * Determine the initial locale from URL query (`?lang=`), persisted
 * `localStorage`, or browser language (deterministic `'en'` in Vitest).
 */
export function detectInitialLocale(): Locale {
  if (typeof window !== 'undefined' && window.location?.search) {
    try {
      const fromUrl = normalizeLocale(
        new URLSearchParams(window.location.search).get('lang'),
      );
      if (fromUrl) return fromUrl;
    } catch {
      /* ignore malformed URLs */
    }
  }

  if (typeof localStorage !== 'undefined') {
    try {
      const saved = normalizeLocale(localStorage.getItem(LOCALE_STORAGE_KEY));
      if (saved) return saved;
    } catch {
      /* storage blocked */
    }
  }

  if (isVitestEnv()) {
    return 'en';
  }

  if (typeof navigator !== 'undefined') {
    const navLang =
      navigator.language ??
      (Array.isArray(navigator.languages) ? navigator.languages[0] : undefined);
    const detected = normalizeLocale(navLang);
    if (detected) return detected;
  }

  return 'en';
}

let currentLocale: Locale = detectInitialLocale();
const listeners = new Set<() => void>();

function syncDocumentLang(locale: Locale): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = locale;
  }
}

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

syncDocumentLang(currentLocale);

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (event: StorageEvent) => {
    if (event.key !== LOCALE_STORAGE_KEY) return;
    const next = normalizeLocale(event.newValue);
    if (next && next !== currentLocale) {
      currentLocale = next;
      syncDocumentLang(currentLocale);
      notify();
    }
  });
}

export function getLocale(): Locale {
  return currentLocale;
}

export function getIntlLocale(locale: Locale = currentLocale): string {
  return LOCALE_META[locale].intl;
}

export function setLocale(
  next: Locale,
  options: { persist?: boolean } = {},
): void {
  if (!isLocale(next)) return;
  const shouldPersist = options.persist !== false;
  if (shouldPersist && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      /* storage unavailable / quota exceeded */
    }
  }
  syncDocumentLang(next);
  if (next !== currentLocale) {
    currentLocale = next;
    notify();
  }
}

export function toggleLocale(): Locale {
  const next: Locale = currentLocale === 'fr' ? 'en' : 'fr';
  setLocale(next);
  return next;
}

export function subscribeLocale(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Re-read URL / storage / default locale (useful for tests or window init). */
export function syncLocaleFromEnvironment(): Locale {
  const detected = detectInitialLocale();
  syncDocumentLang(detected);
  if (detected !== currentLocale) {
    currentLocale = detected;
    notify();
  }
  return currentLocale;
}

/**
 * Translate a strongly-typed key with optional `{placeholder}` interpolation.
 */
export function t(
  key: TranslationKey,
  params?: TranslationParams,
  locale: Locale = currentLocale,
): string {
  const dict = DICTIONARIES[locale] ?? EN;
  const template = dict[key] ?? EN[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    if (Object.prototype.hasOwnProperty.call(params, name)) {
      const value = params[name];
      return value !== undefined ? String(value) : match;
    }
    return match;
  });
}

/** Localized relative timestamp ("Just now", "Il y a 5 min", "Hier", etc.). */
export function formatRelativeTimeLocalized(
  ts: number,
  now = Date.now(),
  locale: Locale = currentLocale,
): string {
  const sec = Math.max(0, Math.floor((now - ts) / 1000));
  if (sec < 60) return t('common.justNow', undefined, locale);
  const min = Math.floor(sec / 60);
  if (min < 60) return t('common.minAgo', { n: min }, locale);
  const hr = Math.floor(min / 60);
  if (hr < 24) return t('common.hoursAgo', { n: hr }, locale);
  const day = Math.floor(hr / 24);
  if (day === 1) return t('common.yesterday', undefined, locale);
  if (day < 7) return t('common.daysAgo', { n: day }, locale);
  const wk = Math.floor(day / 7);
  if (wk < 5) {
    return wk === 1
      ? t('common.weekAgo', undefined, locale)
      : t('common.weeksAgo', { n: wk }, locale);
  }
  const mo = Math.floor(day / 30);
  return mo <= 1
    ? t('common.monthAgo', undefined, locale)
    : t('common.monthsAgo', { n: mo }, locale);
}

export type SessionTypeKey = 'practice' | 'qualifying' | 'race' | 'unknown';

export function formatSessionType(
  type: SessionTypeKey,
  locale: Locale = currentLocale,
): string {
  return t(`session.type.${type}` as TranslationKey, undefined, locale);
}

export function formatSessionTypeUpper(
  type: SessionTypeKey,
  locale: Locale = currentLocale,
): string {
  return t(`session.typeUpper.${type}` as TranslationKey, undefined, locale);
}

export function formatSessionTypeLower(
  type: SessionTypeKey,
  locale: Locale = currentLocale,
): string {
  return t(`session.typeLower.${type}` as TranslationKey, undefined, locale);
}
