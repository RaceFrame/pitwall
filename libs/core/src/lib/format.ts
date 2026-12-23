/**
 * Display-oriented formatting helpers built on top of raw telemetry values.
 *
 * These are concerned with how a number is shown to the driver (decimals,
 * units, percent signs) rather than with unit conversion itself.
 */

import { clamp01 } from './units';

/** Live session clock, including the final second and sessions over an hour. */
export function formatSessionClock(seconds?: number | null): string | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return null;
  const total = Math.ceil(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return (hours ? hours + ':' : '') + pad(minutes) + ':' + pad(total % 60);
}

/**
 * Format a fuel quantity in liters for an overlay readout.
 *
 * @param liters    Fuel amount in liters.
 * @param decimals  Number of fractional digits to keep (default `1`).
 * @returns e.g. `"42.5 L"`. Non-finite input renders as `"-- L"`.
 */
export function formatFuel(liters: number, decimals = 1): string {
  if (!Number.isFinite(liters)) return '-- L';
  return `${liters.toFixed(decimals)} L`;
}

/**
 * Format a normalized fraction (`0..1`) as a percentage string.
 *
 * The input is clamped to `[0, 1]` first, so noisy pedal/fuel channels never
 * render values like `103%`.
 *
 * @param fraction  Value in the `[0, 1]` range.
 * @param decimals  Number of fractional digits to keep (default `0`).
 * @returns e.g. `"75%"` or `"12.5%"`.
 */
export function formatPercent(fraction: number, decimals = 0): string {
  return `${(clamp01(fraction) * 100).toFixed(decimals)}%`;
}

/**
 * Format a raw percentage value (`0..100`) for display.
 *
 * Unlike {@link formatPercent}, the input is already on a 0-100 scale; it is
 * clamped to that range. Handy for tyre wear or damage channels.
 */
export function formatPercentValue(percent: number, decimals = 0): string {
  if (!Number.isFinite(percent)) return '--%';
  const clamped = Math.min(100, Math.max(0, percent));
  return `${clamped.toFixed(decimals)}%`;
}
