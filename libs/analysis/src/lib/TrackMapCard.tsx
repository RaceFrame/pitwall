import { useMemo, type MouseEvent } from 'react';
import { useT } from '@pitwall/ui';
import {
  buildSmoothSvgPath,
  findNearestTrackPoint,
  interpolateTrackPoint,
  type TrackDeltaMap,
  type TrackPoint,
} from './analysisUtils';

export const REF_COLOR = '#00e5ff'; // Lap A (cyan)
export const CMP_COLOR = '#f5b700'; // Lap B (LMU gold)

export const TRACK_MAP_W = 296;
export const TRACK_MAP_H = 216;
export const TRACK_MAP_PAD = 18;

function blendRgb(a: [number, number, number], b: [number, number, number], t: number): string {
  const f = Math.max(0, Math.min(1, t));
  const r = Math.round(a[0] + (b[0] - a[0]) * f);
  const g = Math.round(a[1] + (b[1] - a[1]) * f);
  const bl = Math.round(a[2] + (b[2] - a[2]) * f);
  return `rgb(${r},${g},${bl})`;
}

/** Map local delta rate (s/segment) to green (B faster) / slate (even) / red (B slower). */
function deltaSegmentColor(rateS: number, maxAbsRateS: number): string {
  const scale = Math.max(maxAbsRateS, 0.004);
  const norm = Math.max(-1, Math.min(1, rateS / scale));
  const neutral: [number, number, number] = [92, 108, 130];
  if (Math.abs(norm) < 0.05) return 'rgb(92,108,130)';
  if (norm < 0) {
    return blendRgb(neutral, [46, 230, 160], Math.pow(-norm, 0.58));
  }
  return blendRgb(neutral, [255, 59, 70], Math.pow(norm, 0.58));
}

export interface TrackMapCardProps {
  comparing: boolean;
  singlePoints: readonly TrackPoint[];
  deltaMap: TrackDeltaMap;
  hoverDist: number | null;
  onHover: (d: number | null) => void;
  markers?: readonly {d:number;n:number}[];
  emptyHint?: string;
}

/** Interactive SVG circuit outline + B-vs-A delta heatmap synchronized with charts. */
export function TrackMapCard({
  comparing,
  singlePoints,
  deltaMap,
  hoverDist,
  onHover,
  markers,
  emptyHint,
}: TrackMapCardProps) {
  const { t } = useT();
  const resolvedEmptyHint = emptyHint ?? t('trackMap.emptyHint');
  const activePoints = comparing && deltaMap.points.length > 1 ? deltaMap.points : singlePoints;
  const hasMap = activePoints.length >= 10;

  const outlinePath = useMemo(() => {
    if (!hasMap) return '';
    const first = activePoints[0];
    const last = activePoints[activePoints.length - 1];
    const isClosed =
      first.d <= 0.14 &&
      last.d >= 0.86 &&
      Math.hypot(last.x - first.x, last.y - first.y) < 40;
    return buildSmoothSvgPath(activePoints, isClosed);
  }, [activePoints, hasMap]);

  const sfTick = useMemo(() => {
    if (!hasMap) return null;
    const p0 = activePoints[0];
    const p1 = activePoints[Math.min(3, activePoints.length - 1)];
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * 7;
    const ny = (dx / len) * 7;
    return { x1: p0.x - nx, y1: p0.y - ny, x2: p0.x + nx, y2: p0.y + ny };
  }, [activePoints, hasMap]);

  const cursorPt = useMemo(
    () => (hasMap && hoverDist !== null ? interpolateTrackPoint(activePoints, hoverDist) : null),
    [activePoints, hasMap, hoverDist],
  );

  const handleMove = (e: MouseEvent<SVGSVGElement>) => {
    if (!hasMap) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * TRACK_MAP_W;
    const svgY = ((e.clientY - rect.top) / rect.height) * TRACK_MAP_H;
    const nearest = findNearestTrackPoint(activePoints, svgX, svgY, 44);
    if (nearest) onHover(nearest.d);
  };

  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          padding: '12px 14px 10px',
          borderBottom: '1px solid var(--line)',
        }}
      >
        <div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>{t('trackMap.title')}</div>
          <div style={{ fontSize: 12.5, color: 'var(--tx-2)' }}>
            {comparing ? t('trackMap.subCompare') : t('trackMap.subSingle')}
          </div>
        </div>
        {hoverDist !== null && hasMap && (
          <span className="mono chip" style={{ marginLeft: 'auto', fontSize: 12.5 }}>
            {(hoverDist * 100).toFixed(1)}%
          </span>
        )}
      </div>

      {hasMap ? (
        <div style={{ padding: '8px 10px 10px' }}>
          <svg
            viewBox={`0 0 ${TRACK_MAP_W} ${TRACK_MAP_H}`}
            width="100%"
            onMouseMove={handleMove}
            onMouseLeave={() => onHover(null)}
            style={{
              display: 'block',
              aspectRatio: `${TRACK_MAP_W} / ${TRACK_MAP_H}`,
              cursor: 'crosshair',
              background: 'rgba(255,255,255,0.015)',
              borderRadius: 8,
            }}
          >
            {/* Track casing */}
            <path
              d={outlinePath}
              fill="none"
              stroke="rgba(255,255,255,0.11)"
              strokeWidth={8.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Delta heatmap segments or single-lap cyan trace */}
            {comparing && deltaMap.segments.length > 0 ? (
              deltaMap.segments.map((seg, i) => (
                <line
                  key={i}
                  x1={seg.x1.toFixed(1)}
                  y1={seg.y1.toFixed(1)}
                  x2={seg.x2.toFixed(1)}
                  y2={seg.y2.toFixed(1)}
                  stroke={deltaSegmentColor(seg.rateS, deltaMap.maxAbsRateS)}
                  strokeWidth={4.2}
                  strokeLinecap="round"
                />
              ))
            ) : (
              <path
                d={outlinePath}
                fill="none"
                stroke={REF_COLOR}
                strokeWidth={3.6}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {markers?.map(({d,n})=>{
              const p=interpolateTrackPoint(activePoints,d);
              return p && <circle key={n} cx={p.x} cy={p.y} r="3" fill="var(--accent)" stroke="#04141a" onMouseMove={e=>{e.stopPropagation(); onHover(d)}} onClick={()=>onHover(d)}><title>T{n} · {(d*100).toFixed(2)}%</title></circle>;
            })}
            {/* Start / Finish tick */}
            {sfTick && (
              <line
                x1={sfTick.x1.toFixed(1)}
                y1={sfTick.y1.toFixed(1)}
                x2={sfTick.x2.toFixed(1)}
                y2={sfTick.y2.toFixed(1)}
                stroke="#ffffff"
                strokeWidth={2.5}
                strokeLinecap="round"
              />
            )}

            {/* Synchronized hover cursor */}
            {cursorPt && (
              <>
                <circle cx={cursorPt.x} cy={cursorPt.y} r={9} fill="rgba(255,255,255,0.22)" />
                <circle
                  cx={cursorPt.x}
                  cy={cursorPt.y}
                  r={4.4}
                  fill="#ffffff"
                  stroke="#0b0f17"
                  strokeWidth={1.8}
                />
              </>
            )}
          </svg>

          <div
            className="mono"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              marginTop: 8,
              padding: '0 2px',
              fontSize: 12.5,
              color: 'var(--tx-2)',
            }}
          >
            {comparing ? (
              <>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 99, background: '#2ee6a0' }} />
                  {t('trackMap.bFaster')}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 99, background: '#ff3b46' }} />
                  {t('trackMap.bSlower')}
                </span>
                <span style={{ marginLeft: 'auto' }}>{t('trackMap.sfWhite')}</span>
              </>
            ) : (
              <>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 99, background: REF_COLOR }} />
                  {t('trackMap.lapA')}
                </span>
                <span style={{ marginLeft: 'auto' }}>{t('trackMap.pickLapB')}</span>
              </>
            )}
          </div>
        </div>
      ) : (
        <div style={{ padding: '18px 14px', fontSize: 12, color: 'var(--tx-2)', lineHeight: 1.5 }}>
          {resolvedEmptyHint}
        </div>
      )}
    </div>
  );
}
