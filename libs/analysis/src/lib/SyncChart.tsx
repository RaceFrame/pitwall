import type { MouseEvent, ReactNode } from 'react';

export interface SyncChartProps {
  title: string;
  unit?: string;
  height?: number;
  hoverDist: number | null;
  onHover: (d: number | null) => void;
  markers?: readonly {d:number;n:number}[];
  rightTag?: string;
  children: (dims: { w: number; h: number; xOf: (d: number) => number }) => ReactNode;
}

/**
 * Distance-synchronized SVG telemetry trace chart. Hovering any chart moves
 * the shared crosshair across all charts and the interactive Track Map.
 */
export function SyncChart({
  title,
  unit,
  height = 112,
  hoverDist,
  onHover,
  markers,
  rightTag,
  children,
}: SyncChartProps) {
  const w = 860;
  const h = height;
  const xOf = (d: number) => Math.max(0, Math.min(1, d)) * w;

  const handleMove = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const d = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onHover(d);
  };

  return (
    <div
      style={{
        minWidth: 0,
        overflow: 'hidden',
        background: 'rgba(255,255,255,0.02)',
        border: '1px solid var(--line)',
        borderRadius: 10,
        padding: '10px 12px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', flexWrap:'wrap', marginBottom: 6 }}>
        <span
          style={{
            fontSize: 12.5,
            fontWeight: 700,
            letterSpacing: '0.12em',
            color: 'var(--tx-2)',
            textTransform: 'uppercase',
          }}
        >
          {title}
        </span>
        {unit && (
          <span className="mono" style={{ fontSize: 12.5, color: 'var(--tx-2)', marginLeft: 6 }}>
            ({unit})
          </span>
        )}
        {rightTag && (
          <span className="mono" style={{ marginLeft: 'auto', fontSize: 12.5, color: 'var(--tx-1)' }}>
            {rightTag}
          </span>
        )}
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        width="100%"
        height={h}
        preserveAspectRatio="none"
        onMouseMove={handleMove}
        onMouseLeave={() => onHover(null)}
        style={{ display: 'block', cursor: 'crosshair', overflow: 'visible' }}
      >
        {[0.25, 0.5, 0.75].map((g) => (
          <line
            key={g}
            x1={0}
            x2={w}
            y1={h * g}
            y2={h * g}
            stroke="rgba(255,255,255,0.05)"
            strokeWidth={1}
          />
        ))}
        {markers?.map(({d,n})=><line key={n} x1={xOf(d)} x2={xOf(d)} y1={0} y2={h} stroke="var(--accent)" opacity=".42" strokeDasharray="3 4"><title>T{n} · {(d*100).toFixed(2)}%</title></line>)}
        {children({ w, h, xOf })}
        {hoverDist !== null && (
          <line
            x1={xOf(hoverDist)}
            x2={xOf(hoverDist)}
            y1={0}
            y2={h}
            stroke="rgba(255,255,255,0.55)"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
        )}
      </svg>
      <div className="pair-axis mono">{[0,25,50,75,100].map(n=><span key={n}>{n}%</span>)}</div>
    </div>
  );
}
