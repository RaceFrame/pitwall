import { RadarMotion } from './radarMotion';
import type { NearbyCar } from '@pitwall/telemetry';
const car = (dz: number, id = 7): NearbyCar => ({
  id,
  dx: 1,
  dz,
  relYaw: 0,
  carClass: 'gt3',
});
it('damps orange marker jumps and shows immediate danger without delay', () => {
  const motion = new RadarMotion();
  const draw = (z: number, ms: number) =>
    motion.update([car(z)], ms / 1000).get(7)?.drawn.dz;
  expect(draw(6, 0)).toBe(6);
  expect(draw(9, 16)).toBe(6);
  expect(draw(6.1, 32)).toBeLessThan(6.1);
  expect(draw(2, 48)).toBe(2);
  expect(draw(9, 64)).toBe(2);
  expect(draw(9, 80)).toBe(9);
  expect(draw(5, 400)).toBe(5);
});
it('keeps rivals separate after a reorder and clears old tracks', () => {
  const motion = new RadarMotion();
  motion.update([car(7), car(12, 9)], 0);
  const next = motion.update([car(12, 9), car(7)], 0.02);
  expect(next.get(7)?.drawn.dz).toBe(7);
  motion.update([], 0.04);
  expect(motion.update([car(14)], 0.06).get(7)?.drawn.dz).toBe(14);
});
