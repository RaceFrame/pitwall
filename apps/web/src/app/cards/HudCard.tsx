import { BarMeter, Gauge, useT, ValueReadout, Widget } from '@pitwall/ui';
import { gearToString, msToKph } from '@pitwall/core';
import type { TelemetryFrame } from '@pitwall/telemetry';

export interface HudCardProps {
  frame: TelemetryFrame;
}

/** Live driving HUD: speed/RPM gauges, gear, and pedal inputs. */
export function HudCard({ frame }: HudCardProps) {
  const { t } = useT();
  return (
    <Widget title={t('web.hud.liveHud')} className="h-full">
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-around gap-2">
          <Gauge
            value={msToKph(frame.speedMs)}
            min={0}
            max={300}
            label={t('web.hud.speed')}
            unit="km/h"
            color="#22d3ee"
          />
          <ValueReadout value={gearToString(frame.gear)} label={t('web.hud.gear')} />
          <Gauge
            value={frame.rpm}
            min={0}
            max={9000}
            label={t('web.hud.rpm')}
            unit="rpm"
            color="#a78bfa"
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <BarMeter value={frame.throttle} color="#34d399" label={t('web.hud.throttle')} />
          <BarMeter value={frame.brake} color="#f87171" label={t('web.hud.brake')} />
          <BarMeter value={frame.clutch} color="#fbbf24" label={t('web.hud.clutch')} />
        </div>
      </div>
    </Widget>
  );
}

export default HudCard;
