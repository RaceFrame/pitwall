/**
 * Tauri event channel names bridging the Rust core to the frontend, plus a typed
 * payload map so listeners can be strongly typed.
 */

import type { SessionFrame, TelemetryFrame } from './types';

/** Event channel carrying a {@link TelemetryFrame} on every sim tick. */
export const TELEMETRY_EVENT = 'telemetry' as const;

/** Event channel carrying a {@link SessionFrame} when session metadata changes. */
export const SESSION_EVENT = 'session' as const;

/** All telemetry-related Tauri event channel names. */
export const TelemetryEvents = {
  Telemetry: TELEMETRY_EVENT,
  Session: SESSION_EVENT,
} as const;

/** Union of the event channel name string literals. */
export type TelemetryEventName =
  (typeof TelemetryEvents)[keyof typeof TelemetryEvents];

/**
 * Maps each event channel name to the payload type the Rust core emits on it.
 * Use to type Tauri's `listen<...>` calls:
 *
 * ```ts
 * import { listen } from '@tauri-apps/api/event';
 * import { TELEMETRY_EVENT, type TelemetryEventPayload } from '@simracing/telemetry';
 *
 * listen<TelemetryEventPayload[typeof TELEMETRY_EVENT]>(TELEMETRY_EVENT, (e) => {
 *   // e.payload is a TelemetryFrame
 * });
 * ```
 */
export interface TelemetryEventPayload {
  [TELEMETRY_EVENT]: TelemetryFrame;
  [SESSION_EVENT]: SessionFrame;
}
