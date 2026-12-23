import { useMemo, useState } from 'react';
import {
  comparePace,
  cornerLabel,
  coachable,
  drivingTip,
  sanitizeLapSamples,
  usableLap,
  type RecordedSession,
} from '@pitwall/analysis';
import { fmtTime, useT } from '@pitwall/ui';
import type { LiveReference } from './useReferenceLapLoader';
import { instruction } from './voiceCoach';

const signed = (n: number, digits = 2) =>
  (n > 0 ? '+' : '') + n.toFixed(digits);
export function ReferenceComparison({
  reference: ref,
  session,
  expanded,
}: {
  reference: LiveReference;
  session?: RecordedSession;
  expanded: boolean;
}) {
  const { t, locale } = useT();
  const laps = useMemo(
    () =>
      session?.laps
        .filter(usableLap)
        .sort((a, b) => a.lapTimeMs - b.lapTimeMs) ?? [],
    [session],
  );
  const [index, choose] = useState(0);
  const [focus, setFocus] = useState<number>();
  const lap = laps[index] ?? laps[0];
  const { trace, zones } = useMemo(
    () => comparePace(ref.samples, lap ? sanitizeLapSamples(lap.samples) : []),
    [lap, ref],
  );
  const worst = zones
    .filter((c) => coachable(c.loss))
    .reduce<
      (typeof zones)[number] | undefined
    >((worst, z) => (!worst || z.loss > worst.loss ? z : worst), undefined);
  const zone = zones.find((z) => z.index === focus) ?? worst ?? zones[0];
  const label = (z: (typeof zones)[number]) =>
    cornerLabel(ref, z, ref.corners.length, locale);
  const delta = lap ? (lap.lapTimeMs - ref.lapTimeMs) / 1000 : 0;
  const pts = ref.samples.filter(
    (p): p is typeof p & { x: number; z: number } =>
      typeof p.x === 'number' && typeof p.z === 'number',
  );
  const x = pts.map((p) => p.x),
    z = pts.map((p) => p.z);
  const minX = Math.min(...x),
    minZ = Math.min(...z);
  const scale = 142 / Math.max(1, Math.max(...x) - minX, Math.max(...z) - minZ);
  const map = (row: typeof pts) =>
    row
      .map((p) => (p.x - minX) * scale + 8 + ',' + ((p.z - minZ) * scale + 8))
      .join(' ');
  const path = (key: 'driver' | 'ref') =>
    trace
      .map(
        (p) => (p.d * 680).toFixed(2) + ',' + (148 - p[key] * 0.38).toFixed(2),
      )
      .join(' ');
  return (
    <div className="pw-ref-detail">
      <div className="pw-ref-row">
        <div>
          <small>
            {ref.kind === 'ai'
              ? t('ai.name') + ' · ' + ref.carName
              : t('ai.time')}
          </small>
          <strong className="mono">{fmtTime(ref.lapTimeMs / 1000)}</strong>
        </div>
        {lap && (
          <>
            <div>
              <small>
                {t('ai.lap')} · L{lap.lapNumber}
              </small>
              <strong className="mono">{fmtTime(lap.lapTimeMs / 1000)}</strong>
            </div>
            <div>
              <small>{t('ai.gap')}</small>
              <strong
                className="mono"
                style={{ color: delta > 0 ? 'var(--warn)' : 'var(--good)' }}
              >
                {signed(delta, 3)} s
              </strong>
            </div>
            {expanded && laps.length > 1 && (
              <select
                aria-label={t('ai.lap')}
                value={index}
                onChange={(e) => {
                  choose(Number(e.target.value));
                  setFocus(undefined);
                }}
              >
                {laps.map((row, i) => (
                  <option key={i} value={i}>
                    L{row.lapNumber} · {fmtTime(row.lapTimeMs / 1000)}
                  </option>
                ))}
              </select>
            )}
          </>
        )}
      </div>
      {!lap && <p>{t('ai.wait')}</p>}
      {lap && zone && expanded && (
        <>
          <div className="pw-ref-plot">
            {pts.length > 1 && (
              <svg
                viewBox="0 0 160 160"
                role="img"
                aria-label={t('ai.trackMap')}
              >
                <polyline
                  points={map(pts)}
                  stroke="var(--tx-2)"
                  strokeWidth="3"
                  fill="none"
                />
                <polyline
                  points={map(
                    pts.filter((p) => p.d >= zone.jumpD && p.d <= zone.endD),
                  )}
                  stroke="var(--accent)"
                  strokeWidth="5"
                  strokeLinecap="round"
                  fill="none"
                />
              </svg>
            )}
            <div>
              <div className="pw-ref-row">
                <small>{t('ai.speed')}</small>
                <small style={{ color: 'var(--accent)' }}>
                  ━━ {t('ai.lap')}
                </small>
                <small style={{ color: 'var(--warn)' }}>┄┄ {t('ai.ref')}</small>
              </div>
              <svg
                viewBox="0 0 680 153"
                preserveAspectRatio="none"
                role="img"
                aria-label={t('ai.speed')}
              >
                {[100, 200, 300].map((v) => (
                  <line
                    key={v}
                    x1={0}
                    x2={680}
                    y1={148 - v * 0.38}
                    y2={148 - v * 0.38}
                    stroke="var(--line-2)"
                  />
                ))}
                <rect
                  x={zone.jumpD * 680}
                  width={(zone.endD - zone.jumpD) * 680}
                  height={153}
                  fill="var(--accent)"
                  opacity=".12"
                />
                <polyline
                  fill="none"
                  stroke="var(--warn)"
                  strokeDasharray="5 3"
                  strokeWidth="2"
                  points={path('ref')}
                />
                <polyline
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2"
                  points={path('driver')}
                />
              </svg>
            </div>
          </div>
          <small>{t('ai.zones')}</small>
          <div className="pw-ref-zones">
            {zones.map((c) => (
              <button
                type="button"
                className="btn ghost"
                aria-pressed={zone.index === c.index}
                key={c.index}
                onClick={() => setFocus(c.index)}
              >
                {label(c)}
                <b
                  className="mono"
                  style={{ color: c.loss > 0 ? 'var(--warn)' : 'var(--good)' }}
                >
                  {signed(c.loss)} s
                </b>
              </button>
            ))}
          </div>
          <p>
            {zone === worst && zone.loss > 0 ? t('ai.priority') + ' · ' : ''}
            <strong>{label(zone)}</strong> · {t('ai.exit')}{' '}
            <b className="mono">{signed(zone.exitSpeed, 0)} km/h</b>
          </p>
          <div className="pw-ref-splits">
            <span>
              {t('tip.before')}{' '}
              <b className="mono">{signed(zone.entryLoss)} s</b>
            </span>
            <span>
              {t('tip.after')} <b className="mono">{signed(zone.exitLoss)} s</b>
            </span>
            {zone.minimumSpeed != null && (
              <span>
                {t('local.minSpeed')}{' '}
                <b className="mono">{signed(zone.minimumSpeed, 0)} km/h</b>
              </span>
            )}
          </div>
          {coachable(zone.loss) && (
            <p className="pw-ref-drill">
              {instruction(drivingTip(zone), locale)}
            </p>
          )}
        </>
      )}
      <p>{t('ai.guide')}</p>
    </div>
  );
}
