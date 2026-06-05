import { TYRE_LABELS } from '@simracing/core';

export interface TyreTempGridProps {
  /** Tyre core temperatures in Celsius, ordered `[FL, FR, RL, RR]`. */
  tempC: [number, number, number, number];
  /** Lower edge of the "optimal" window in Celsius. Defaults to `80`. */
  optimalMin?: number;
  /** Upper edge of the "optimal" window in Celsius. Defaults to `100`. */
  optimalMax?: number;
}

type TempZone = 'cold' | 'optimal' | 'hot' | 'unknown';

function zoneFor(temp: number, optimalMin: number, optimalMax: number): TempZone {
  if (!Number.isFinite(temp)) return 'unknown';
  if (temp < optimalMin) return 'cold';
  if (temp > optimalMax) return 'hot';
  return 'optimal';
}

const ZONE_CLASS: Record<TempZone, string> = {
  cold: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  optimal: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  hot: 'bg-red-500/20 text-red-300 border-red-500/40',
  unknown: 'bg-white/5 text-zinc-500 border-white/10',
};

/**
 * 2x2 tyre temperature grid laid out as the car would sit on track
 * (front row on top). Each cell is colour-coded against an optimal window:
 * blue = cold, green = optimal, red = hot.
 */
export function TyreTempGrid({
  tempC,
  optimalMin = 80,
  optimalMax = 100,
}: TyreTempGridProps) {
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {tempC.map((temp, i) => {
        const zone = zoneFor(temp, optimalMin, optimalMax);
        return (
          <div
            key={TYRE_LABELS[i]}
            className={[
              'flex flex-col items-center justify-center rounded-md border px-2 py-1.5',
              ZONE_CLASS[zone],
            ].join(' ')}
          >
            <span className="text-[0.6rem] font-semibold uppercase tracking-widest opacity-70">
              {TYRE_LABELS[i]}
            </span>
            <span className="text-lg font-bold tabular-nums leading-tight">
              {Number.isFinite(temp) ? Math.round(temp) : '--'}
              <span className="text-xs font-medium opacity-70">°C</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

export default TyreTempGrid;
