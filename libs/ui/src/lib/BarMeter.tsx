import { clamp01, formatPercent } from '@simracing/core';

export interface BarMeterProps {
  /** Fill level in the `0..1` range; clamped before rendering. */
  value: number;
  /** Fill colour (any CSS colour). */
  color: string;
  /** Optional caption shown next to / under the bar. */
  label?: string;
  /** Render as a vertical bar that fills bottom-to-top. */
  vertical?: boolean;
  /** Show the percentage value as text. Defaults to `true`. */
  showValue?: boolean;
  /** Extra utility classes for the outer wrapper. */
  className?: string;
}

/**
 * A single-channel fill bar for pedal/clutch inputs (throttle, brake, clutch).
 * Horizontal by default; pass `vertical` for a bottom-anchored column.
 */
export function BarMeter({
  value,
  color,
  label,
  vertical = false,
  showValue = true,
  className,
}: BarMeterProps) {
  const fraction = clamp01(value);
  const pct = `${fraction * 100}%`;

  if (vertical) {
    return (
      <div
        className={['flex flex-col items-center gap-1', className ?? '']
          .filter(Boolean)
          .join(' ')}
      >
        <div className="relative h-full min-h-16 w-3 flex-1 overflow-hidden rounded-full bg-white/10">
          <div
            className="absolute inset-x-0 bottom-0 rounded-full transition-[height] duration-75"
            style={{ height: pct, backgroundColor: color }}
          />
        </div>
        {showValue ? (
          <span className="text-xs font-semibold tabular-nums text-zinc-200">
            {formatPercent(fraction)}
          </span>
        ) : null}
        {label ? (
          <span className="text-[0.65rem] font-semibold uppercase tracking-widest text-zinc-400">
            {label}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div className={['flex flex-col gap-1', className ?? ''].filter(Boolean).join(' ')}>
      {(label || showValue) && (
        <div className="flex items-center justify-between text-[0.65rem] font-semibold uppercase tracking-widest text-zinc-400">
          {label ? <span>{label}</span> : <span />}
          {showValue ? (
            <span className="tabular-nums text-zinc-200">{formatPercent(fraction)}</span>
          ) : null}
        </div>
      )}
      <div className="relative h-3 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full transition-[width] duration-75"
          style={{ width: pct, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

export default BarMeter;
