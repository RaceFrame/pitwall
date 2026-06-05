/**
 * Pure unit-conversion and value-formatting helpers for telemetry values.
 *
 * Everything here is side-effect free and safe to share between the Tauri
 * desktop overlay and the future web dashboard.
 */

import { KPH_TO_MPH, MS_TO_KPH } from './constants';

/**
 * Clamp a number into the inclusive `[0, 1]` range.
 *
 * Useful for normalized telemetry channels (throttle, brake, clutch, fuel
 * fraction) that occasionally over/undershoot due to sensor noise.
 *
 * Non-finite input (`NaN`, `±Infinity`) resolves to `0`.
 */
export function clamp01(x: number): number {
  if (!Number.isFinite(x)) return 0;
  if (x < 0) return 0;
  if (x > 1) return 1;
  return x;
}

/** Convert radians to degrees. */
export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/** Convert a speed in meters per second to kilometers per hour. */
export function msToKph(speedMs: number): number {
  return speedMs * MS_TO_KPH;
}

/** Convert a speed in kilometers per hour to miles per hour. */
export function kphToMph(speedKph: number): number {
  return speedKph * KPH_TO_MPH;
}

/**
 * Format a lap (or sector) time given in milliseconds as `M:SS.mmm`.
 *
 * Examples:
 *   `83456`  -> `"1:23.456"`
 *   `999`    -> `"0:00.999"`
 *   `61000`  -> `"1:01.000"`
 *
 * Negative or non-finite inputs are treated as an unset time and render as
 * `"--:--.---"`.
 */
export function lapTimeToString(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '--:--.---';

  const totalMs = Math.round(ms);
  const minutes = Math.floor(totalMs / 60_000);
  const seconds = Math.floor((totalMs % 60_000) / 1000);
  const millis = totalMs % 1000;

  return `${minutes}:${pad(seconds, 2)}.${pad(millis, 3)}`;
}

/**
 * Format a time delta (gap) in milliseconds with an explicit sign, e.g. a gap
 * to the leader or to your personal best.
 *
 * Examples:
 *   `123`   -> `"+0.123"`
 *   `-456`  -> `"-0.456"`
 *   `0`     -> `"+0.000"`
 *
 * Deltas of one minute or more keep the full `M:SS.mmm` shape behind the sign
 * (e.g. `"+1:02.500"`). Non-finite input renders as `"--.---"`.
 */
export function deltaToString(ms: number): string {
  if (!Number.isFinite(ms)) return '--.---';

  const sign = ms < 0 ? '-' : '+';
  const totalMs = Math.round(Math.abs(ms));
  const minutes = Math.floor(totalMs / 60_000);
  const seconds = Math.floor((totalMs % 60_000) / 1000);
  const millis = totalMs % 1000;

  if (minutes > 0) {
    return `${sign}${minutes}:${pad(seconds, 2)}.${pad(millis, 3)}`;
  }
  return `${sign}${seconds}.${pad(millis, 3)}`;
}

/**
 * Render a gear index as a driver-facing label.
 *
 * Most sims encode `-1` as reverse and `0` as neutral, with positive values
 * being the forward gear number.
 *
 *   `-1` -> `"R"`
 *   `0`  -> `"N"`
 *   `3`  -> `"3"`
 */
export function gearToString(gear: number): string {
  if (gear < 0) return 'R';
  if (gear === 0) return 'N';
  return String(Math.trunc(gear));
}

/** Left-pad an integer with zeros to the given width. */
function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}
