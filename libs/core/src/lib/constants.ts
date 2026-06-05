/**
 * Shared domain constants used across the desktop overlay and the web dashboard.
 */

/** Default telemetry sampling/poll rate, in hertz. */
export const DEFAULT_TELEMETRY_HZ = 60;

/**
 * Tyre slot labels in the canonical order used by sim telemetry arrays
 * (front-left, front-right, rear-left, rear-right).
 */
export const TYRE_LABELS = ['FL', 'FR', 'RL', 'RR'] as const;

/** A single tyre slot label. */
export type TyreLabel = (typeof TYRE_LABELS)[number];

/** Conversion factor from meters per second to kilometers per hour. */
export const MS_TO_KPH = 3.6;

/** Conversion factor from kilometers per hour to miles per hour. */
export const KPH_TO_MPH = 0.621_371_192_237_334;
