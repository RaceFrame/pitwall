import { BarMeter, Gauge, ValueReadout, Widget } from '@simracing/ui';
import { gearToString, msToKph } from '@simracing/core';
import type { TelemetryFrame } from '@simracing/telemetry';

export interface HudCardProps {
  frame: TelemetryFrame;
}

/** Live driving HUD: speed/RPM gauges, gear, and pedal inputs. */
export function HudCard({ frame }: HudCardProps) {
  return (
    <Widget title="Live HUD" className="h-full">
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-around gap-2">
          <Gauge
            value={msToKph(frame.speedMs)}
            min={0}
            max={300}
            label="Speed"
            unit="km/h"
            color="#22d3ee"
          />
          <ValueReadout value={gearToString(frame.gear)} label="Gear" />
          <Gauge
            value={frame.rpm}
            min={0}
            max={9000}
            label="RPM"
            unit="rpm"
            color="#a78bfa"
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <BarMeter value={frame.throttle} color="#34d399" label="Throttle" />
          <BarMeter value={frame.brake} color="#f87171" label="Brake" />
          <BarMeter value={frame.clutch} color="#fbbf24" label="Clutch" />
        </div>
      </div>
    </Widget>
  );
}

export default HudCard;
