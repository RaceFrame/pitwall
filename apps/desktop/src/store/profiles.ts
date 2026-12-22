/**
 * Saved overlay profiles, persisted to `localStorage`.
 *
 * A profile is a snapshot of the things the user actually arranges: the widget
 * layout, the set of active widgets, and the sim it was built for. There is no
 * server — profiles live entirely in the browser/webview's local storage, so
 * the Profiles screen shows real data the user created rather than placeholders.
 */
import { create } from 'zustand';
import { formatRelativeTimeLocalized, type Locale } from '@pitwall/core';
import type { SimSource } from '@pitwall/telemetry';

/** Widget placement (mirrors editor `Layout`): position as percentages of the
 *  16:9 canvas, plus optional scale, background opacity, and frameless Pro HUD mode. */
export type ProfileLayout = Record<
  string,
  { x: number; y: number; scale?: number; opacity?: number; frameless?: boolean }
>;

export interface Profile {
  id: string;
  name: string;
  /** Sim the profile was saved for. */
  source: SimSource;
  /** Widget positions. */
  layout: ProfileLayout;
  /** Ids of the widgets shown on the overlay. */
  active: string[];
  /** When the profile was saved (epoch ms). */
  savedAt: number;
}

const STORAGE_KEY = 'pitwall.profiles.v1';

function load(): Profile[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as Profile[]) : [];
  } catch {
    return [];
  }
}

function persist(profiles: Profile[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
  } catch {
    /* storage unavailable / full — keep the in-memory copy */
  }
}

function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `p_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
}

interface ProfilesState {
  profiles: Profile[];
  /** Persist a new profile from a snapshot; returns the created profile. */
  save: (input: Omit<Profile, 'id' | 'savedAt'>) => Profile;
  /** Delete a profile by id. */
  remove: (id: string) => void;
}

export const useProfilesStore = create<ProfilesState>((set, get) => ({
  profiles: load(),
  save: (input) => {
    const profile: Profile = { ...input, id: newId(), savedAt: Date.now() };
    const profiles = [profile, ...get().profiles];
    persist(profiles);
    set({ profiles });
    return profile;
  },
  remove: (id) => {
    const profiles = get().profiles.filter((p) => p.id !== id);
    persist(profiles);
    set({ profiles });
  },
}));

/** Human-readable "time since" label for a saved-at timestamp. */
export function formatRelative(ts: number, now = Date.now(), locale?: Locale): string {
  return formatRelativeTimeLocalized(ts, now, locale);
}
