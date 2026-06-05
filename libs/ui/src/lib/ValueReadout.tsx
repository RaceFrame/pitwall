export interface ValueReadoutProps {
  /** The value to display. Strings (e.g. a gear "N"/"R") are rendered as-is. */
  value: string | number;
  /** Caption under the value (e.g. "SPEED"). */
  label: string;
  /** Optional unit suffix shown next to the value (e.g. "km/h"). */
  unit?: string;
  /** Extra utility classes for the wrapper. */
  className?: string;
}

/**
 * Large numeric readout for primary at-a-glance channels: speed, RPM, gear.
 * Numeric values render with tabular figures so they don't jitter as digits
 * change at speed.
 */
export function ValueReadout({ value, label, unit, className }: ValueReadoutProps) {
  const display =
    typeof value === 'number' ? (Number.isFinite(value) ? value : '--') : value;

  return (
    <div
      className={['flex flex-col items-center leading-none', className ?? '']
        .filter(Boolean)
        .join(' ')}
    >
      <div className="flex items-baseline gap-1">
        <span className="text-4xl font-bold tabular-nums text-zinc-50">{display}</span>
        {unit ? (
          <span className="text-sm font-medium uppercase tracking-wide text-zinc-400">
            {unit}
          </span>
        ) : null}
      </div>
      <span className="mt-1 text-[0.65rem] font-semibold uppercase tracking-widest text-zinc-400">
        {label}
      </span>
    </div>
  );
}

export default ValueReadout;
