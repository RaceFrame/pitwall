/* ============================================================
   PITWALL — 1-Click Starter Layout Presets.
   Curated, non-overlapping Pro HUD setups built for Le Mans
   Ultimate (Sprint, Endurance, Quali / Hotlap) that also work
   cleanly across iRacing and ACC.
   ============================================================ */
import type { ProfileLayout } from '../store/profiles';

export interface LayoutPreset {
  id: string;
  name: string;
  short: string;
  tagline: string;
  active: string[];
  layout: ProfileLayout;
}

export const DEFAULT_LAYOUT: ProfileLayout = {
  delta: { x: 42.2, y: 2.5, frameless: true, opacity: 0.84 },
  brake: { x: 41.7, y: 15, frameless: true, opacity: 0.84 },
  radar: { x: 44.5, y: 54, frameless: true, opacity: 0.78 },
  inputs: { x: 39.3, y: 79, frameless: true, opacity: 0.84 },
  standings: { x: 1.5, y: 3.5, frameless: true, opacity: 0.82 },
  relative: { x: 1.5, y: 66, frameless: true, opacity: 0.82 },
  map: { x: 85.5, y: 31, frameless: true, opacity: 0.8 },
  tires: { x: 84, y: 3.5, frameless: true, opacity: 0.82 },
  weather: { x: 68.5, y: 3.5, frameless: true, opacity: 0.82 },
  lmu_hud: { x: 67.5, y: 78, frameless: true, opacity: 0.84 },
  fuel: { x: 21.5, y: 76, frameless: true, opacity: 0.82 },
  energy: { x: 85.5, y: 62, frameless: true, opacity: 0.82 },
  electronics: { x: 1.5, y: 40, frameless: true, opacity: 0.82 },
};

function withOverrides(overrides: Partial<ProfileLayout>): ProfileLayout {
  const out: ProfileLayout = {};
  for (const [id, base] of Object.entries(DEFAULT_LAYOUT)) {
    const patch = overrides[id];
    out[id] = patch ? { ...base, ...patch } : { ...base };
  }
  return out;
}

export const LAYOUT_PRESETS: LayoutPreset[] = [
  {
    id: 'lmu_sprint',
    name: 'LMU Sprint',
    short: 'Sprint',
    tagline: 'Clean racing HUD for 20–40 min Daily Races: inputs, delta, radar, relative, tyres & track limits.',
    active: ['inputs', 'delta', 'radar', 'relative', 'tires', 'lmu_hud'],
    layout: withOverrides({
      lmu_hud: { x: 84, y: 78, frameless: true, opacity: 0.84 },
    }),
  },
  {
    id: 'lmu_endurance',
    name: 'LMU Endurance',
    short: 'Endurance',
    tagline: 'Full WEC pit-wall HUD with Virtual Energy, Fuel Calc, Weather, Standings & Track Limits.',
    active: [
      'inputs',
      'delta',
      'radar',
      'relative',
      'standings',
      'tires',
      'weather',
      'fuel',
      'energy',
      'lmu_hud',
    ],
    layout: withOverrides({}),
  },
  {
    id: 'quali_hotlap',
    name: 'Quali / Hotlap',
    short: 'Hotlap',
    tagline: 'Zero-distraction pace setup with Brake Coach, Ghost Inputs, Delta, Tyres & Electronics.',
    active: ['inputs', 'brake', 'delta', 'tires', 'electronics'],
    layout: withOverrides({
      electronics: { x: 1.5, y: 74, frameless: true, opacity: 0.82 },
    }),
  },
];

/** Return the matching starter preset id if `active` has the exact same widget set. */
export function matchPresetId(active: readonly string[]): string | null {
  const set = new Set(active);
  for (const preset of LAYOUT_PRESETS) {
    if (preset.active.length === set.size && preset.active.every((id) => set.has(id))) {
      return preset.id;
    }
  }
  return null;
}
