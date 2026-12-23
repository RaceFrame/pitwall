import { formatSessionClock } from '@pitwall/core';
import { useT } from '@pitwall/ui';
import { useTelemetryStore } from '../store/telemetry';

/** Only this readout subscribes to the clock, never the entire window. */
export function SessionClock({ floating = false }: { floating?: boolean }) {
  const { t } = useT();
  const seconds = useTelemetryStore((s) =>
    s.status === 'garage' || s.status === 'driving'
      ? s.frame.sessionRemainingSec
      : undefined,
  );
  const clock = formatSessionClock(seconds);
  if (clock == null) return null;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        whiteSpace: 'nowrap',
        fontSize: 11,
        fontWeight: 700,
        textTransform: 'uppercase',
        color: 'var(--tx-1)',
        ...(floating
          ? {
              position: 'absolute',
              top: '2.5%',
              left: '50%',
              transform: 'translateX(-50%)',
              background: 'rgba(8,11,16,.88)',
              borderRadius: 8,
              padding: '7px 12px',
            }
          : { marginLeft: 12 }),
      }}
    >
      {t('overlay.timeLeft')}
      <b
        className="mono"
        style={{
          color: (seconds ?? 0) <= 60 ? '#f5b700' : 'var(--accent)',
          fontSize: floating ? 17 : 14,
        }}
      >
        {clock}
      </b>
    </span>
  );
}
