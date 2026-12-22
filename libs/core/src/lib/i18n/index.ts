export { EN, type TranslationKey } from './en';
export { FR } from './fr';
export {
  LOCALE_META,
  SUPPORTED_LOCALES,
  type Locale,
  type LocaleMeta,
  type TranslationParams,
} from './types';
export {
  detectInitialLocale,
  formatRelativeTimeLocalized,
  formatSessionType,
  formatSessionTypeLower,
  formatSessionTypeUpper,
  getIntlLocale,
  getLocale,
  isLocale,
  LOCALE_STORAGE_KEY,
  setLocale,
  subscribeLocale,
  syncLocaleFromEnvironment,
  t,
  toggleLocale,
  type SessionTypeKey,
} from './store';
