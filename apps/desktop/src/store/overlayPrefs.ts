/**
 * Persisted overlay preferences, stored in `localStorage`.
 *
 * RaceLab-style: every widget starts disabled and the user opts in to the ones
 * they want. Whatever they enable (and where they place it) survives an app
 * restart, so the overlay comes back exactly as it was left.
 */
import type { ProfileLayout } from './profiles';

const STORAGE_KEY = 'pitwall.overlay.v1';

export interface OverlayPrefs {
  /** Widget positions (mirrors the editor `Layout`). */
  layout: ProfileLayout;
  /** Ids of the widgets enabled on the overlay. */
  active: string[];
  /** Target monitor id for the live overlay (`null` = follow PITWALL window). */
  monitorId?: string | null;
}

/** Load the saved prefs; missing/corrupt storage yields an empty object so the
 *  caller falls back to its defaults per field. */
export function loadOverlayPrefs(): Partial<OverlayPrefs> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    if (typeof parsed !== 'object' || parsed === null) return {};
    const { layout, active, monitorId } = parsed as Partial<OverlayPrefs>;
    return {
      layout: typeof layout === 'object' && layout !== null ? layout : undefined,
      active: Array.isArray(active) ? active.filter((id) => typeof id === 'string') : undefined,
      monitorId: typeof monitorId === 'string' || monitorId === null ? monitorId : undefined,
    };
  } catch {
    return {};
  }
}

export function saveOverlayPrefs(prefs: OverlayPrefs): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* storage unavailable / full — keep the in-memory copy */
  }
}
