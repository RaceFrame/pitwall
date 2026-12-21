import { WIDGET_CATALOG } from '@pitwall/ui';
import { DEFAULT_LAYOUT, LAYOUT_PRESETS, matchPresetId } from './presets';

describe('LAYOUT_PRESETS', () => {
  const catalogIds = new Set(WIDGET_CATALOG.map((w) => w.id));

  it('defines defaults for every widget in WIDGET_CATALOG', () => {
    for (const id of catalogIds) {
      expect(DEFAULT_LAYOUT[id]).toBeDefined();
      expect(DEFAULT_LAYOUT[id].x).toBeGreaterThanOrEqual(0);
      expect(DEFAULT_LAYOUT[id].x).toBeLessThanOrEqual(95);
      expect(DEFAULT_LAYOUT[id].y).toBeGreaterThanOrEqual(0);
      expect(DEFAULT_LAYOUT[id].y).toBeLessThanOrEqual(95);
    }
  });

  it('only references valid catalog widgets with in-bounds positions', () => {
    expect(LAYOUT_PRESETS.length).toBeGreaterThanOrEqual(3);
    for (const preset of LAYOUT_PRESETS) {
      expect(preset.active.length).toBeGreaterThan(0);
      for (const id of preset.active) {
        expect(catalogIds.has(id)).toBe(true);
        const pos = preset.layout[id];
        expect(pos).toBeDefined();
        expect(pos.x).toBeGreaterThanOrEqual(0);
        expect(pos.x).toBeLessThanOrEqual(95);
        expect(pos.y).toBeGreaterThanOrEqual(0);
        expect(pos.y).toBeLessThanOrEqual(95);
      }
    }
  });

  it('matches active widget sets back to their preset id regardless of order', () => {
    const sprint = LAYOUT_PRESETS.find((p) => p.id === 'lmu_sprint')!;
    expect(matchPresetId([...sprint.active].reverse())).toBe('lmu_sprint');
    expect(matchPresetId(['inputs'])).toBeNull();
  });
});
