/* ============================================================
   PITWALL — Multi-Car Live Overlays (Wave 2):
   1. RadarWidget      — 360° Proximity Radar with blind-spot alerts
   2. RelativeWidget   — Live Multiclass Relative (HYP / LMP2 / GT3)
   3. StandingsWidget  — Live Multiclass Standings Leaderboard
   4. LiveTrackMapWidget — Real circuit outline + live multiclass dots
   ============================================================ */
import { useEffect, useMemo, useRef } from 'react';
import type { StandingsCar } from '@pitwall/telemetry';
import { WidgetFrame } from './WidgetFrame';
import { fmtTime, useTelemetry } from './telemetry';
import { useOptionalReferenceLap } from './referenceLap';
import {
  CLASS_META,
  computeRelativeRows,
  evaluateBlindSpots,
  formatStandingsGap,
} from './multicarUtils';

/* =================== 1. 360° PROXIMITY RADAR =================== */
const RADAR_SIZE = 188;
const RADAR_HALF = RADAR_SIZE / 2;
const RADAR_MAX_M = 20; // ±20m full viewport radius

export function RadarWidget() {
  const tel = useTelemetry(60);
  const radar = tel.radar ?? [];
  const alerts = evaluateBlindSpots(radar);

  const pxPerM = (RADAR_HALF - 10) / RADAR_MAX_M;
  const carW = Math.max(8, 2.0 * pxPerM);
  const carH = Math.max(18, 4.7 * pxPerM);

  const edgeColor = (level: 'none' | 'warn' | 'danger') =>
    level === 'danger' ? '#ff3b46' : level === 'warn' ? '#ffb020' : 'transparent';

  return (
    <WidgetFrame
      title="Radar"
      accentWord="360°"
      tag={
        alerts.left === 'danger' || alerts.right === 'danger'
          ? 'HOLD LINE'
          : alerts.closestMetres != null && alerts.closestMetres < 15
            ? `${alerts.closestMetres.toFixed(1)}m`
            : 'CLEAR'
      }
      style={
        alerts.left === 'danger' || alerts.right === 'danger'
          ? { borderColor: 'rgba(255,59,70,0.85)' }
          : alerts.left === 'warn' || alerts.right === 'warn'
            ? { borderColor: 'rgba(255,176,32,0.55)' }
            : undefined
      }
    >
      <div style={{ position: 'relative', display: 'grid', placeItems: 'center' }}>
        <svg
          viewBox={`0 0 ${RADAR_SIZE} ${RADAR_SIZE}`}
          width="100%"
          style={{ display: 'block', maxWidth: RADAR_SIZE, aspectRatio: '1 / 1' }}
        >
          {/* Range rings: 6m, 12m, 18m */}
          {[6, 12, 18].map((rM) => (
            <circle
              key={rM}
              cx={RADAR_HALF}
              cy={RADAR_HALF}
              r={rM * pxPerM}
              fill="none"
              stroke={rM === 6 ? 'rgba(255,59,70,0.22)' : 'rgba(255,255,255,0.08)'}
              strokeWidth={1}
              strokeDasharray={rM === 6 ? '3 3' : undefined}
            />
          ))}

          {/* Crosshair axes */}
          <line
            x1={RADAR_HALF}
            y1={8}
            x2={RADAR_HALF}
            y2={RADAR_SIZE - 8}
            stroke="rgba(255,255,255,0.07)"
            strokeWidth={1}
          />
          <line
            x1={8}
            y1={RADAR_HALF}
            x2={RADAR_SIZE - 8}
            y2={RADAR_HALF}
            stroke="rgba(255,255,255,0.07)"
            strokeWidth={1}
          />

          {/* Left / Right peripheral blind-spot warning arcs */}
          {alerts.left !== 'none' && (
            <path
              d={`M ${RADAR_HALF - 56} ${RADAR_HALF - 46} A 72 72 0 0 0 ${RADAR_HALF - 56} ${RADAR_HALF + 46}`}
              fill="none"
              stroke={edgeColor(alerts.left)}
              strokeWidth={5}
              strokeLinecap="round"
              style={{ filter: `drop-shadow(0 0 8px ${edgeColor(alerts.left)})` }}
            />
          )}
          {alerts.right !== 'none' && (
            <path
              d={`M ${RADAR_HALF + 56} ${RADAR_HALF - 46} A 72 72 0 0 1 ${RADAR_HALF + 56} ${RADAR_HALF + 46}`}
              fill="none"
              stroke={edgeColor(alerts.right)}
              strokeWidth={5}
              strokeLinecap="round"
              style={{ filter: `drop-shadow(0 0 8px ${edgeColor(alerts.right)})` }}
            />
          )}

          {/* Nearby rival cars */}
          {radar.map((c) => {
            if (Math.abs(c.dx) > RADAR_MAX_M || Math.abs(c.dz) > RADAR_MAX_M) return null;
            const sx = RADAR_HALF + c.dx * pxPerM;
            const sy = RADAR_HALF - c.dz * pxPerM;
            const dist = Math.hypot(c.dx, c.dz);
            const fill =
              dist < 5.0
                ? '#ff3b46'
                : dist < 9.5
                  ? '#ffb020'
                  : CLASS_META[c.carClass].color;
            const rotDeg = (c.relYaw * 180) / Math.PI;
            return (
              <g
                key={c.id}
                transform={`translate(${sx.toFixed(1)}, ${sy.toFixed(1)}) rotate(${rotDeg.toFixed(1)})`}
              >
                <rect
                  x={-carW / 2}
                  y={-carH / 2}
                  width={carW}
                  height={carH}
                  rx={2.5}
                  fill={fill}
                  fillOpacity={0.85}
                  stroke="#ffffff"
                  strokeOpacity={0.7}
                  strokeWidth={1}
                  style={{ filter: `drop-shadow(0 0 6px ${fill})` }}
                />
              </g>
            );
          })}

          {/* Player car centered */}
          <rect
            x={RADAR_HALF - carW / 2}
            y={RADAR_HALF - carH / 2}
            width={carW}
            height={carH}
            rx={2.5}
            fill="#00e5ff"
            stroke="#ffffff"
            strokeWidth={1.3}
            style={{ filter: 'drop-shadow(0 0 8px rgba(0,229,255,0.7))' }}
          />
        </svg>
      </div>
    </WidgetFrame>
  );
}

/* =================== 2. LIVE MULTICLASS RELATIVE =================== */
export function RelativeWidget() {
  const tel = useTelemetry(12);
  const field = tel.field ?? [];
  const estLapS = tel.bestLap > 20 ? tel.bestLap : 115;

  const rows = useMemo(
    () => computeRelativeRows(field, tel.lapPhase, estLapS, 3, 3),
    [field, tel.lapPhase, estLapS],
  );

  return (
    <WidgetFrame title="Relative" accentWord="MULTI" tag={`${field.length} CARS`}>
      {rows.length === 0 ? (
        <div style={{ fontSize: 11.5, color: 'var(--tx-2)', padding: '6px 2px' }}>
          Waiting for live multi-car session data…
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          {rows.map(({ car, gapSeconds, lapRelation }) => {
            const cls = CLASS_META[car.carClass];
            const textColor = car.isPlayer
              ? 'var(--accent)'
              : lapRelation === 'ahead_lap'
                ? '#ff7b82'
                : lapRelation === 'behind_lap'
                  ? '#6aa6ff'
                  : 'var(--tx-0)';
            return (
              <div
                key={car.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '4px 7px',
                  borderRadius: 5,
                  opacity: car.inPits ? 0.55 : 1,
                  background: car.isPlayer ? 'rgba(0,229,255,0.12)' : 'rgba(255,255,255,0.025)',
                  border: car.isPlayer
                    ? '1px solid rgba(0,229,255,0.45)'
                    : '1px solid transparent',
                }}
              >
                {/* Class badge */}
                <span
                  className="mono"
                  style={{
                    fontSize: 9,
                    fontWeight: 800,
                    padding: '1px 4px',
                    borderRadius: 3,
                    background: cls.bg,
                    color: cls.color,
                    width: 28,
                    textAlign: 'center',
                    flex: '0 0 28px',
                  }}
                >
                  {cls.short}
                </span>

                {/* Class position */}
                <span
                  className="mono"
                  style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx-2)', width: 22 }}
                >
                  P{car.classPlace}
                </span>

                {/* Driver name */}
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: car.isPlayer ? 800 : 600,
                    flex: 1,
                    minWidth: 0,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    color: textColor,
                  }}
                >
                  {car.driverName}
                </span>

                {car.inPits && (
                  <span
                    className="mono"
                    style={{
                      fontSize: 9,
                      fontWeight: 800,
                      padding: '1px 4px',
                      borderRadius: 3,
                      background: 'rgba(255,176,32,0.2)',
                      color: '#ffb020',
                    }}
                  >
                    PIT
                  </span>
                )}

                {/* Signed track gap */}
                <span
                  className="mono"
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    width: 48,
                    textAlign: 'right',
                    color: car.isPlayer
                      ? 'var(--tx-2)'
                      : gapSeconds < 0
                        ? 'var(--good)'
                        : 'var(--warn)',
                  }}
                >
                  {car.isPlayer
                    ? '0.0s'
                    : `${gapSeconds < 0 ? '−' : '+'}${Math.abs(gapSeconds).toFixed(1)}s`}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </WidgetFrame>
  );
}

/* =================== 3. LIVE MULTICLASS STANDINGS =================== */
export function StandingsWidget() {
  const tel = useTelemetry(6);
  const field = tel.field ?? [];

  // Show top 9 overall (always ensuring the player row is visible if outside top 9)
  const visibleRows = useMemo<StandingsCar[]>(() => {
    if (field.length <= 9) return [...field];
    const top = field.slice(0, 8);
    const player = field.find((c) => c.isPlayer);
    if (player && !top.some((c) => c.id === player.id)) {
      return [...top, player];
    }
    return field.slice(0, 9);
  }, [field]);

  return (
    <WidgetFrame title="Standings" accentWord="LIVE" tag={`${field.length} POS`}>
      {visibleRows.length === 0 ? (
        <div style={{ fontSize: 11.5, color: 'var(--tx-2)', padding: '6px 2px' }}>
          Waiting for race standings…
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
          {visibleRows.map((car) => {
            const cls = CLASS_META[car.carClass];
            return (
              <div
                key={car.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '3.5px 7px',
                  borderRadius: 5,
                  opacity: car.inPits ? 0.55 : 1,
                  background: car.isPlayer ? 'rgba(0,229,255,0.12)' : 'rgba(255,255,255,0.02)',
                  borderLeft: `3px solid ${cls.color}`,
                }}
              >
                <span
                  className="mono"
                  style={{ fontSize: 11, fontWeight: 800, width: 20, color: 'var(--tx-0)' }}
                >
                  {car.place}
                </span>
                <span
                  className="mono"
                  style={{
                    fontSize: 9,
                    fontWeight: 800,
                    color: cls.color,
                    width: 24,
                  }}
                >
                  {cls.short}
                </span>
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: car.isPlayer ? 800 : 600,
                    flex: 1,
                    minWidth: 0,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    color: car.isPlayer ? 'var(--accent)' : 'var(--tx-0)',
                  }}
                >
                  {car.driverName}
                </span>
                {car.bestLapMs != null && car.bestLapMs > 0 && (
                  <span className="mono" style={{ fontSize: 10, color: 'var(--tx-2)' }}>
                    {fmtTime(car.bestLapMs / 1000)}
                  </span>
                )}
                <span
                  className="mono"
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    width: 44,
                    textAlign: 'right',
                    color: car.inPits
                      ? '#ffb020'
                      : car.place === 1
                        ? 'var(--accent)'
                        : 'var(--tx-1)',
                  }}
                >
                  {formatStandingsGap(car)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </WidgetFrame>
  );
}

/* =================== 4. LIVE REAL TRACK MAP =================== */
const MAP_W = 228;
const MAP_H = 160;
const MAP_PAD = 14;

export function TrackMapWidget() {
  const tel = useTelemetry(20);
  const refLap = useOptionalReferenceLap();
  const field = tel.field ?? [];

  // Dynamically accumulate world (x, z) samples from the player's car so even a
  // brand-new circuit draws its real outline as you drive lap 1.
  const recordedOutlineRef = useRef<Array<[number, number]>>([]);
  useEffect(() => {
    const wp = tel.worldPos;
    if (!wp || !Number.isFinite(wp[0]) || !Number.isFinite(wp[1])) return;
    const pts = recordedOutlineRef.current;
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(wp[0] - last[0], wp[1] - last[1]) > 14) {
      pts.push([wp[0], wp[1]]);
      if (pts.length > 600) pts.shift();
    }
  }, [tel.worldPos]);

  // Prefer ReferenceLap world coords if present, else dynamic trace (or synthetic preview).
  const { outlinePts, isClosedLoop, isMapping, bounds } = useMemo(() => {
    const refWorld: Array<[number, number]> = [];
    if (refLap) {
      for (const s of refLap.samples) {
        if (s.x != null && s.z != null && Number.isFinite(s.x) && Number.isFinite(s.z)) {
          refWorld.push([s.x, s.z]);
        }
      }
    }

    let sourcePts: Array<[number, number]> = refWorld;
    let closed = refWorld.length >= 12;
    let mapping = false;

    if (sourcePts.length < 12) {
      if (recordedOutlineRef.current.length >= 4) {
        sourcePts = [...recordedOutlineRef.current];
        closed = false;
        mapping = true;
      } else if (refLap !== null) {
        // Preview / mock mode only (no real sim connected)
        sourcePts = Array.from({ length: 120 }, (_, i) => {
          const a = (i / 120) * Math.PI * 2;
          return [420 * Math.cos(a) + 110 * Math.cos(a * 3), 260 * Math.sin(a) + 75 * Math.sin(a * 2)];
        });
        closed = true;
      } else {
        mapping = true;
      }
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    const scan = (x: number, z: number) => {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    };
    for (const [x, z] of sourcePts) scan(x, z);
    for (const c of field) {
      if (c.worldPos) scan(c.worldPos[0], c.worldPos[1]);
    }
    if (tel.worldPos) scan(tel.worldPos[0], tel.worldPos[1]);

    const spanX = Math.max(10, Number.isFinite(maxX - minX) ? maxX - minX : 100);
    const spanZ = Math.max(10, Number.isFinite(maxZ - minZ) ? maxZ - minZ : 100);
    const usableW = MAP_W - MAP_PAD * 2;
    const usableH = MAP_H - MAP_PAD * 2;
    const scale = Math.min(usableW / spanX, usableH / spanZ);
    const offsetX = MAP_PAD + (usableW - spanX * scale) / 2;
    const offsetY = MAP_PAD + (usableH - spanZ * scale) / 2;

    return {
      outlinePts: sourcePts,
      isClosedLoop: closed,
      isMapping: mapping,
      bounds: { minX: Number.isFinite(minX) ? minX : 0, maxZ: Number.isFinite(maxZ) ? maxZ : 0, scale, offsetX, offsetY },
    };
  }, [refLap, field, tel.worldPos]);

  const project = (x: number, z: number): [number, number] => [
    bounds.offsetX + (x - bounds.minX) * bounds.scale,
    bounds.offsetY + (bounds.maxZ - z) * bounds.scale,
  ];

  const pathD = useMemo(() => {
    if (outlinePts.length < 2) return '';
    const cmds = outlinePts
      .map(([wx, wz], i) => {
        const [sx, sy] = project(wx, wz);
        return `${i === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
      })
      .join(' ');
    return isClosedLoop ? `${cmds} Z` : cmds;
  }, [outlinePts, bounds, isClosedLoop]);

  const sfPt = outlinePts.length ? project(outlinePts[0][0], outlinePts[0][1]) : null;
  const playerDot = tel.worldPos ? project(tel.worldPos[0], tel.worldPos[1]) : null;

  return (
    <WidgetFrame
      title="Map"
      accentWord="TRACK"
      tag={isMapping ? 'MAPPING L1…' : `L${tel.lap} · ${field.length || 1}C`}
    >
      <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} width="100%" style={{ display: 'block', aspectRatio: `${MAP_W} / ${MAP_H}` }}>
        {/* Circuit casing + racing line */}
        <path
          d={pathD}
          fill="none"
          stroke="rgba(255,255,255,0.14)"
          strokeWidth={7}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={pathD}
          fill="none"
          stroke="rgba(255,255,255,0.34)"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Start/finish marker */}
        {sfPt && (
          <circle cx={sfPt[0]} cy={sfPt[1]} r={3.5} fill="#ffffff" fillOpacity={0.85} />
        )}

        {/* Rival cars colored by class */}
        {field
          .filter((c) => !c.isPlayer && c.worldPos)
          .map((c) => {
            const [cx, cy] = project(c.worldPos![0], c.worldPos![1]);
            const color = CLASS_META[c.carClass].color;
            return (
              <circle
                key={c.id}
                cx={cx}
                cy={cy}
                r={3.5}
                fill={color}
                fillOpacity={c.inPits ? 0.35 : 0.92}
                stroke="#07090e"
                strokeWidth={1}
              />
            );
          })}

        {/* Player dot on top */}
        {playerDot && (
          <>
            <circle cx={playerDot[0]} cy={playerDot[1]} r={8.5} fill="rgba(0,229,255,0.22)" />
            <circle
              cx={playerDot[0]}
              cy={playerDot[1]}
              r={4.8}
              fill="#00e5ff"
              stroke="#ffffff"
              strokeWidth={1.6}
            />
          </>
        )}
      </svg>

      {/* Class legend strip */}
      <div
        className="mono"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          marginTop: 5,
          fontSize: 9.5,
          color: 'var(--tx-2)',
        }}
      >
        {(['hypercar', 'lmp2', 'gt3'] as const).map((k) => (
          <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 6, height: 6, borderRadius: 99, background: CLASS_META[k].color }} />
            {CLASS_META[k].short}
          </span>
        ))}
        <span style={{ marginLeft: 'auto', color: 'var(--accent)' }}>● YOU</span>
      </div>
    </WidgetFrame>
  );
}
