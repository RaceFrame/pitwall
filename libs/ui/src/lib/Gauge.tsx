import { clamp01 } from '@simracing/core';

export interface GaugeProps {
  /** Current value, expressed in the same units as `min`/`max`. */
  value: number;
  /** Lower bound of the gauge sweep. */
  min: number;
  /** Upper bound of the gauge sweep. */
  max: number;
  /** Caption rendered under the numeric value (e.g. "RPM"). */
  label: string;
  /** Unit suffix shown next to the value (e.g. "km/h"). */
  unit: string;
  /** Diameter of the SVG in pixels. */
  size?: number;
  /** Stroke colour of the value arc. */
  color?: string;
}

// 270-degree sweep, leaving a 90-degree gap at the bottom.
const START_ANGLE = 135;
const SWEEP = 270;
const STROKE = 10;

function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function arcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
  const start = polar(cx, cy, r, endDeg);
  const end = polar(cx, cy, r, startDeg);
  const largeArc = endDeg - startDeg <= 180 ? 0 : 1;
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y}`;
}

/**
 * SVG arc gauge with a 270° sweep. Glanceable single-channel display for
 * speed, RPM, or any other bounded scalar.
 */
export function Gauge({
  value,
  min,
  max,
  label,
  unit,
  size = 140,
  color = '#22d3ee',
}: GaugeProps) {
  const span = max - min || 1;
  const fraction = clamp01((value - min) / span);

  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - STROKE;

  const trackPath = arcPath(cx, cy, r, START_ANGLE, START_ANGLE + SWEEP);
  const valuePath = arcPath(cx, cy, r, START_ANGLE, START_ANGLE + SWEEP * fraction);

  const display = Number.isFinite(value) ? Math.round(value) : '--';

  return (
    <div className="flex flex-col items-center" style={{ width: size }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={`${label}: ${display} ${unit}`}
      >
        <path
          d={trackPath}
          fill="none"
          stroke="currentColor"
          className="text-white/10"
          strokeWidth={STROKE}
          strokeLinecap="round"
        />
        {fraction > 0 ? (
          <path
            d={valuePath}
            fill="none"
            stroke={color}
            strokeWidth={STROKE}
            strokeLinecap="round"
          />
        ) : null}
        <text
          x={cx}
          y={cy - 2}
          textAnchor="middle"
          dominantBaseline="middle"
          className="fill-zinc-50 font-semibold tabular-nums"
          fontSize={size * 0.26}
        >
          {display}
        </text>
        <text
          x={cx}
          y={cy + size * 0.2}
          textAnchor="middle"
          dominantBaseline="middle"
          className="fill-zinc-400 uppercase tracking-widest"
          fontSize={size * 0.09}
        >
          {unit}
        </text>
      </svg>
      <span className="mt-1 text-[0.65rem] font-semibold uppercase tracking-widest text-zinc-400">
        {label}
      </span>
    </div>
  );
}

export default Gauge;
