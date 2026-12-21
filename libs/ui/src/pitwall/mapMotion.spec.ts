import { MapMotion } from './mapMotion';

describe('track map motion', () => {
  it('fills uneven frame intervals without predicting beyond the last point', () => {
    const motion = new MapMotion();
    motion.push(0, [0, 0]);
    motion.push(20, [2, 1]);
    motion.push(60, [6, 3]);
    expect(motion.at(50)).toEqual([1, 0.5]);
    expect(motion.at(80)).toEqual([4, 2]);
    expect(motion.at(120)).toEqual([6, 3]);
  });

  it('jumps to a new position after a garage reset or interrupted feed', () => {
    const motion = new MapMotion();
    motion.push(0, [0, 0]);
    motion.push(20, [500, 300]);
    expect(motion.at(20)).toEqual([500, 300]);
    motion.push(990, [490, 300]);
    expect(motion.at(990)).toEqual([490, 300]);
  });
});
