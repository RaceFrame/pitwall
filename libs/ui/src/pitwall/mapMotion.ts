type Point = [number, number];
type Sample = { at: number; pos: Point };

// Buffer just over two 60 Hz samples so the display can interpolate rather
// than predict a car's trajectory. Only used on the map, never for warnings.
export class MapMotion {
  private samples: Sample[] = [];

  push(at: number, pos: Point) {
    const last = this.samples[this.samples.length - 1];
    if (last) {
      const elapsed = at - last.at;
      const distance = Math.hypot(pos[0] - last.pos[0], pos[1] - last.pos[1]);
      if (elapsed < 0 || elapsed > 350 || distance > 60) this.samples.length = 0;
      else if (distance === 0) return;
    }
    this.samples.push({ at, pos: [pos[0], pos[1]] });
    if (this.samples.length > 16) this.samples.shift();
  }

  at(now: number): Point | undefined {
    const t = now - 40;
    while (this.samples.length >= 2 && this.samples[1].at <= t) this.samples.shift();
    const [a, b] = this.samples;
    if (!a || !b || t <= a.at) return a?.pos;
    const fraction = (t - a.at) / (b.at - a.at);
    return [
      a.pos[0] + (b.pos[0] - a.pos[0]) * fraction,
      a.pos[1] + (b.pos[1] - a.pos[1]) * fraction,
    ];
  }
}
