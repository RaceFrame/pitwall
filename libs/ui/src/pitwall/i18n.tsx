import { useCallback, useSyncExternalStore, type CSSProperties } from 'react';
import {
  getIntlLocale,
  getLocale,
  LOCALE_META,
  setLocale,
  subscribeLocale,
  SUPPORTED_LOCALES,
  t as translate,
  toggleLocale,
  type Locale,
  type TranslationKey,
  type TranslationParams,
} from '@pitwall/core';
import { Icon } from './icons';

/** Subscribe to the global PITWALL locale via React 19 external store. */
export function useLocale(): [Locale, (next: Locale) => void] {
  const locale = useSyncExternalStore<Locale>(subscribeLocale, getLocale, () => 'en');
  const update = useCallback((next: Locale) => setLocale(next), []);
  return [locale, update];
}

/**
 * Primary translation hook for React components across `@pitwall/ui`,
 * `@pitwall/analysis`, `apps/desktop`, and `apps/web`.
 */
export function useT() {
  const [locale, updateLocale] = useLocale();
  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) =>
      translate(key, params, locale),
    [locale],
  );
  return {
    locale,
    intlLocale: getIntlLocale(locale),
    setLocale: updateLocale,
    toggleLocale,
    t,
  };
}

export interface LanguageSwitcherProps {
  /** Compact segmented pill for topbars/navbars, or card rows for Settings. */
  variant?: 'compact' | 'card';
  style?: CSSProperties;
}

/**
 * Cockpit-styled FR/EN language switcher. Zero Tailwind dependency, works in
 * both the desktop app (theme.css) and web app (theme.css + Tailwind).
 */
export function LanguageSwitcher({
  variant = 'compact',
  style,
}: LanguageSwitcherProps) {
  const { locale, setLocale: changeLocale, t } = useT();

  if (variant === 'card') {
    return (
      <div
        role="group"
        aria-label={t('lang.switcherAria')}
        style={{ display: 'flex', flexDirection: 'column', gap: 4, ...style }}
      >
        {SUPPORTED_LOCALES.map((code) => {
          const meta = LOCALE_META[code];
          const selected = locale === code;
          return (
            <button
              key={code}
              type="button"
              aria-pressed={selected}
              onClick={() => changeLocale(code)}
              style={{
                width: '100%',
                textAlign: 'left',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '12px 10px',
                borderTop: '1px solid var(--line, rgba(255,255,255,0.07))',
                background: selected ? 'rgba(0,229,255,0.08)' : 'transparent',
                borderRadius: 8,
                cursor: 'pointer',
                color: 'inherit',
              }}
            >
              <span
                className="mono"
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  display: 'grid',
                  placeItems: 'center',
                  fontWeight: 800,
                  fontSize: 11.5,
                  background: selected
                    ? 'var(--accent, #00e5ff)'
                    : 'var(--bg-3, #161a23)',
                  color: selected ? '#04141a' : 'var(--tx-1, #aeb4c0)',
                  flex: '0 0 32px',
                }}
              >
                {meta.short}
              </span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                  {meta.nativeName}
                </div>
              </div>
              {selected && (
                <span
                  className="chip"
                  style={{
                    color: 'var(--accent, #00e5ff)',
                    borderColor: 'var(--accent-dim, rgba(0,229,255,0.5))',
                  }}
                >
                  <Icon name="check" size={13} />
                  {t('common.selected')}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={t('lang.switcherAria')}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 2,
        padding: 3,
        borderRadius: 9,
        background: 'var(--bg-3, rgba(255,255,255,0.06))',
        border: '1px solid var(--line, rgba(255,255,255,0.12))',
        ...style,
      }}
    >
      <Icon
        name="globe"
        size={14}
        style={{
          color: 'var(--tx-2, #71717a)',
          marginLeft: 5,
          marginRight: 3,
          flexShrink: 0,
        }}
      />
      {SUPPORTED_LOCALES.map((code) => {
        const meta = LOCALE_META[code];
        const active = locale === code;
        return (
          <button
            key={code}
            type="button"
            aria-pressed={active}
            aria-label={t('lang.switchTo', { lang: meta.nativeName })}
            title={meta.nativeName}
            onClick={() => changeLocale(code)}
            className="mono"
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.06em',
              lineHeight: 1.1,
              cursor: 'pointer',
              border: 'none',
              background: active
                ? 'var(--accent, #00e5ff)'
                : 'transparent',
              color: active ? '#04141a' : 'var(--tx-1, #a1a1aa)',
              transition: 'background 0.12s, color 0.12s',
            }}
          >
            {meta.short}
          </button>
        );
      })}
    </div>
  );
}
