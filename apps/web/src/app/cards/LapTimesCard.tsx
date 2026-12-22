import { useT, Widget } from '@pitwall/ui';
import { deltaToString, lapTimeToString } from '@pitwall/core';
import type { LapInfo, SessionFrame } from '@pitwall/telemetry';

export interface LapTimesCardProps {
  lap: LapInfo;
  session: SessionFrame;
}

function LapRow({
  label,
  value,
  tone = 'default',
}: {
  label: string;
  value: string;
  tone?: 'default' | 'best' | 'faster' | 'slower';
}) {
  const valueClass = {
    default: 'text-zinc-100',
    best: 'text-violet-300',
    faster: 'text-emerald-300',
    slower: 'text-red-300',
  }[tone];

  return (
    <div className="flex items-baseline justify-between">
      <span className="text-[0.65rem] font-semibold uppercase tracking-widest text-zinc-400">
        {label}
      </span>
      <span className={`text-lg font-bold tabular-nums ${valueClass}`}>{value}</span>
    </div>
  );
}

/** Current / last / best lap times with the live delta to the best lap. */
export function LapTimesCard({ lap, session }: LapTimesCardProps) {
  const { t } = useT();
  const lapCounter =
    session.totalLaps != null
      ? `${lap.current} / ${session.totalLaps}`
      : `${lap.current}`;

  const deltaTone =
    lap.deltaMs == null ? 'default' : lap.deltaMs < 0 ? 'faster' : 'slower';

  return (
    <Widget title={t('web.hud.lapTimes')} className="h-full">
      <div className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <span className="text-[0.65rem] font-semibold uppercase tracking-widest text-zinc-400">
            {t('web.hud.lap')}
          </span>
          <span className="text-lg font-bold tabular-nums text-zinc-100">
            {lapCounter}
          </span>
        </div>

        <div className="flex flex-col gap-2 border-t border-white/10 pt-3">
          <LapRow label={t('web.hud.current')} value={lapTimeToString(lap.currentMs)} />
          <LapRow
            label={t('web.hud.last')}
            value={lap.lastMs != null ? lapTimeToString(lap.lastMs) : '--:--.---'}
          />
          <LapRow
            label={t('web.hud.best')}
            value={lap.bestMs != null ? lapTimeToString(lap.bestMs) : '--:--.---'}
            tone="best"
          />
          <LapRow
            label={t('web.hud.delta')}
            value={lap.deltaMs != null ? deltaToString(lap.deltaMs) : '--.---'}
            tone={deltaTone}
          />
        </div>
      </div>
    </Widget>
  );
}

export default LapTimesCard;
