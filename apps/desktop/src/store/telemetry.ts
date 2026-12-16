/**
 * Live telemetry store.
 *
 * Holds the most recent {@link TelemetryFrame} and {@link SessionFrame} pushed
 * from the Rust core (via Tauri events) or, when running outside Tauri, from a
 * synthetic mock generator. Components subscribe with selectors so they only
 * re-render when the channel they read actually changes.
 */

import { create } from 'zustand';
import {
  emptyFrame,
  type SessionFrame,
  type SimSource,
  type TelemetryFrame,
} from '@pitwall/telemetry';

/** Default source: Le Mans Ultimate. The mock is no longer user-selectable —
 *  outside Tauri the bridge still falls back to the mock generator regardless. */
export const DEFAULT_SOURCE: SimSource = 'lmu';

const SOURCE_KEY = 'pitwall.source.v1';
// 'mock' is intentionally absent so a previously-saved mock source migrates
// back to the default real sim.
const VALID_SOURCES: readonly SimSource[] = ['lmu', 'iracing', 'acc'];

/** The source the user last picked, persisted so the app reconnects to the real
 *  sim on the next launch instead of starting on the mock. */
function loadSource(): SimSource {
  if (typeof localStorage === 'undefined') return DEFAULT_SOURCE;
  const saved = localStorage.getItem(SOURCE_KEY) as SimSource | null;
  return saved && VALID_SOURCES.includes(saved) ? saved : DEFAULT_SOURCE;
}

export interface TelemetryState {
  /** Which source the engine should stream (drives {@link useTelemetryBridge}). */
  source: SimSource;
  /** Latest telemetry frame (never `null`; starts as a zeroed frame). */
  frame: TelemetryFrame;
  /** Latest session metadata, or `null` until the first session frame. */
  session: SessionFrame | null;
  /** Whether at least one real frame has been received. */
  connected: boolean;
  /** Local wall-clock timestamp (`Date.now()`) of the latest received frame. */
  lastFrameAt: number;
  /** Switch the active source. Resets `connected`/`session` so the UI reflects
   * the new source honestly until its first frame actually arrives. */
  setSource: (source: SimSource) => void;
  /** Replace the current telemetry frame. */
  setFrame: (frame: TelemetryFrame) => void;
  /** Replace the current session metadata. */
  setSession: (session: SessionFrame) => void;
}

const initialSource = loadSource();

export const useTelemetryStore = create<TelemetryState>((set) => ({
  source: initialSource,
  frame: emptyFrame(initialSource),
  session: null,
  connected: false,
  lastFrameAt: 0,
  setSource: (source) => {
    if (typeof localStorage !== 'undefined') localStorage.setItem(SOURCE_KEY, source);
    set({ source, connected: false, lastFrameAt: 0, session: null, frame: emptyFrame(source) });
  },
  setFrame: (frame) => set({ frame, connected: true, lastFrameAt: Date.now() }),
  setSession: (session) => set({ session }),
}));

/** Selector: the latest telemetry frame. */
export const selectFrame = (s: TelemetryState): TelemetryFrame => s.frame;
/** Selector: the latest session metadata. */
export const selectSession = (s: TelemetryState): SessionFrame | null =>
  s.session;
