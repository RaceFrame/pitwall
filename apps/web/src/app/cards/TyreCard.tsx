import { TyreTempGrid, Widget } from '@simracing/ui';
import { TYRE_LABELS } from '@simracing/core';
import type { TelemetryFrame } from '@simracing/telemetry';

export interface TyreCardProps {
  frame: TelemetryFrame;
}

/** Tyre temperatures (colour-coded) plus the matching pressure readouts. */
export function TyreCard({ frame }: TyreCardProps) {
  const { tempC, pressureKpa } = frame.tyres;

  return (
    <Widget title="Tyres" className="h-full">
      <div className="flex flex-col gap-4">
        <TyreTempGrid tempC={tempC} />

        <div className="grid grid-cols-4 gap-2 border-t border-white/10 pt-3">
          {pressureKpa.map((kpa, i) => (
            <div key={TYRE_LABELS[i]} className="flex flex-col items-center">
              <span className="text-[0.6rem] font-semibold uppercase tracking-widest text-zinc-500">
                {TYRE_LABELS[i]}
              </span>
              <span className="text-sm font-semibold tabular-nums text-zinc-100">
                {Number.isFinite(kpa) ? kpa.toFixed(1) : '--'}
              </span>
              <span className="text-[0.6rem] uppercase tracking-wide text-zinc-500">
                kPa
              </span>
            </div>
          ))}
        </div>
      </div>
    </Widget>
  );
}

export default TyreCard;
