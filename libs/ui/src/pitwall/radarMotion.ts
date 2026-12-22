import type { NearbyCar } from '@pitwall/telemetry';

// Only the drawing is filtered. Alerts, distances and colours use live data.
export function radarPose(
  previous: NearbyCar | undefined,
  car: NearbyCar,
  dt: number,
): NearbyCar {
  if (!previous || dt <= 0 || dt > 0.12 || Math.hypot(car.dx, car.dz) < 5)
    return car;
  const dx = car.dx - previous.dx;
  const dz = car.dz - previous.dz;
  const distance = Math.hypot(dx, dz);
  // A single jump of several metres in one tick commonly snaps back on
  // the next tick. Confirm it for one frame before drawing the new position.
  if (distance > 1 + 65 * dt) return previous;
  const alpha = 1 - Math.exp(-dt / 0.028);
  const yaw = car.relYaw - previous.relYaw;
  return {
    ...car,
    dx: previous.dx + alpha * dx,
    dz: previous.dz + alpha * dz,
    relYaw: previous.relYaw + alpha * Math.atan2(Math.sin(yaw), Math.cos(yaw)),
  };
}

export class RadarMotion {
  private last = new Map<number, { held: boolean; drawn: NearbyCar }>();
  private time = -1;

  update(cars: NearbyCar[], now: number) {
    const next = new Map<number, { held: boolean; drawn: NearbyCar }>();
    const dt = now - this.time;
    for (const raw of cars) {
      const prev = this.last.get(raw.id);
      // A held outlier must never leave the marker frozen on a real position change.
      const filtered = radarPose(prev?.drawn, raw, dt);
      const drawn = prev?.held && filtered === prev.drawn ? raw : filtered;
      next.set(raw.id, { held: drawn !== raw && drawn === prev?.drawn, drawn });
    }
    this.last = next;
    this.time = now;
    return next;
  }
}
