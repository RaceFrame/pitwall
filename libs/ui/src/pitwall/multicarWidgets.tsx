/* ============================================================
   PITWALL — Multi-Car Live Overlays (Wave 2):
   1. RadarWidget      — 360° Proximity Radar with blind-spot alerts
   2. RelativeWidget   — Live Multiclass Relative (HYP / LMP2 / GT3)
   3. StandingsWidget  — Live Multiclass Standings Leaderboard
   4. LiveTrackMapWidget — Real circuit outline + live multiclass dots
   ============================================================ */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { StandingsCar } from '@pitwall/telemetry';
import { useT } from './i18n';
import { WidgetFrame } from './WidgetFrame';
import { fmtTime, useTelemetry, useTelemetryFeed, type SimState } from './telemetry';
import { RadarMotion } from './radarMotion';
import { MapMotion } from './mapMotion';
import { useOptionalReferenceLap, useOutline } from './referenceLap';
import {
  CLASS_META,
  RelativeTiming,
  type RelativeRow,
  evaluateBlindSpots,
  formatStandingsGap,
} from './multicarUtils';

/* =================== 1. 360° PROXIMITY RADAR =================== */
const RADAR_SIZE = 188;
const RADAR_HALF = RADAR_SIZE / 2;
const RADAR_MAX_M = 20; // ±20m full viewport radius

export function RadarWidget() {
  const { t } = useT();
  const tel = useTelemetry(60);
  const radar = tel.radar ?? [];
  const alerts = evaluateBlindSpots(radar);

  const pxPerM = (RADAR_HALF - 10) / RADAR_MAX_M;
  const group = useRef<SVGGElement>(null);
  const [motion] = useState(() => new RadarMotion());
  useLayoutEffect(() => {
    const poses = motion.update(tel.radar ?? [], tel.t);
    group.current?.querySelectorAll<SVGGElement>('[data-rival]').forEach(node => {
      const car = poses.get(Number(node.dataset.rival))?.drawn;
      if (!car) return;
      const x = RADAR_HALF + car.dx * pxPerM;
      const y = RADAR_HALF - car.dz * pxPerM;
      node.setAttribute('transform', `translate(${x},${y}) rotate(${car.relYaw * 180 / Math.PI})`);
    });
  }, [motion, tel.radar, tel.t, pxPerM]);
  const carW = Math.max(8, 2.0 * pxPerM);
  const carH = Math.max(18, 4.7 * pxPerM);

  const edgeColor = (level: 'none' | 'warn' | 'danger') =>
    level === 'danger' ? '#ff3b46' : level === 'warn' ? '#ffb020' : 'transparent';

  return (
    <WidgetFrame
      title={t('widget.radar.title')}
      accentWord={t('widget.radar.accent')}
      tag={
        tel.radar == null ? t('widget.radar.noData') : alerts.left === 'danger' || alerts.right === 'danger'
          ? t('widget.radar.holdLine')
          : alerts.closestMetres != null && alerts.closestMetres < 15
            ? `${alerts.closestMetres.toFixed(1)}m`
            : t('widget.radar.clear')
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
          {tel.radar == null && (
            <text x={RADAR_HALF} y={38} textAnchor="middle" fill="#ffb020" fontSize={11}>{t('widget.radar.noData')}</text>
          )}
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
          <g ref={group}>
            {radar.map((c) => {
              if (Math.abs(c.dx) > RADAR_MAX_M || Math.abs(c.dz) > RADAR_MAX_M) return null;
              const dist = Math.hypot(c.dx, c.dz);
              const fill =
                dist < 5.0
                  ? '#ff3b46'
                  : dist < 9.5
                    ? '#ffb020'
                    : CLASS_META[c.carClass].color;
              return (
                <g
                  key={c.id}
                  data-rival={c.id}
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
          </g>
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
  const { t } = useT();
  const tel = useTelemetry(12);
  const field = tel.field ?? [];
  const fieldBestS = useMemo(() => {
    let best = Infinity;
    for (const c of field) {
      if (c.bestLapMs != null && c.bestLapMs > 20_000 && c.bestLapMs / 1000 < best) {
        best = c.bestLapMs / 1000;
      }
    }
    return Number.isFinite(best) ? best : null;
  }, [field]);
  const estLapS =
    tel.bestLap > 20
      ? tel.bestLap
      : tel.estimatedLapS && tel.estimatedLapS > 20
        ? tel.estimatedLapS
        : (fieldBestS ?? 115);
  const showLapColors = tel.sessionType == null || tel.sessionType === 'race';

  const [timing] = useState(() => new RelativeTiming());
  const [rows, setRows] = useState<RelativeRow[]>([]);
  useEffect(() => {
    setRows(timing.update(tel.field ?? [], tel.t, estLapS));
  }, [timing, tel.field, tel.t, estLapS]);
  const playerIndex = rows.findIndex(row => row.car.isPlayer);

  return (
    <WidgetFrame title={t('widget.relative.title')} accentWord={t('widget.relative.accent')} tag={t('widget.relative.carsTag', { count: field.length })}>
      {rows.length === 0 ? (
        <div style={{ fontSize: 11.5, color: 'var(--tx-2)', padding: '6px 2px' }}>
          {t('widget.relative.waiting')}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateRows: 'repeat(7, 26px)', gap: 3 }}>
          {rows.map(({ car, gapSeconds, lapRelation, estimated }, index) => {
            const cls = CLASS_META[car.carClass];
            const textColor = car.isPlayer
              ? 'var(--accent)'
              : showLapColors && lapRelation === 'ahead_lap'
                ? '#ff7b82'
                : showLapColors && lapRelation === 'behind_lap'
                  ? '#6aa6ff'
                  : 'var(--tx-0)';
            return (
              <div
                key={car.id}
                style={{
                  display: 'flex',
                  gridRow: 4 + index - playerIndex,
                  minWidth: 0,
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

                {/* Signed track gap */}
                <span
                  className="mono"
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    width: 58,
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
                    : `${estimated ? '~' : ''}${gapSeconds < 0 ? '−' : '+'}${Math.abs(gapSeconds).toFixed(1)}s`}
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
  const { locale, t } = useT();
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
    <WidgetFrame title={t('widget.standings.title')} accentWord={t('widget.standings.accent')} tag={t('widget.standings.posTag', { count: field.length })}>
      {visibleRows.length === 0 ? (
        <div style={{ fontSize: 11.5, color: 'var(--tx-2)', padding: '6px 2px' }}>
          {t('widget.standings.waiting')}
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
                  {car.place > 0 ? car.place : '—'}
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
                    minWidth: 50,
                    flexShrink: 0,
                    textAlign: 'right',
                    color: car.inPits
                      ? '#ffb020'
                      : car.place === 1
                        ? 'var(--accent)'
                        : 'var(--tx-1)',
                  }}
                >
                  {formatStandingsGap(car, tel.sessionType === 'practice' || tel.sessionType === 'qualifying', locale)}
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
  const { t } = useT();
  // React handles the roster, legend and outline only. Markers consume every
  // telemetry sample and move together on the display refresh clock.
  const tel = useTelemetry(10);
  const feed = useTelemetryFeed();
  const refLap = useOptionalReferenceLap();
  const outline = useOutline();
  const field = tel.field ?? [];
  const markers = useRef<SVGGElement>(null);
  const reference = useMemo(() => {
    if (outline?.points.length) return outline.points;
    const points: Array<[number, number]> = [];
    if (!refLap) return points;
    for (const { x, z } of refLap.samples) {
      if (x != null && z != null && Number.isFinite(x) && Number.isFinite(z)) points.push([x, z]);
    }
    if (points.length >= 12) return points;
    if (tel.trackName) return [];
    return Array.from({ length: 120 }, (_, i): [number, number] => {
      const a = i / 120 * Math.PI * 2;
      return [420 * Math.cos(a) + 110 * Math.cos(a * 3), 260 * Math.sin(a) + 75 * Math.sin(a * 2)];
    });
  }, [outline, refLap, tel.trackName]);

  const [recorded, setRecorded] = useState<Array<[number, number]>>([]);
  const extent = useRef<Array<[number, number]>>([]);
  useEffect(() => {
    extent.current = [];
    setRecorded([]);
  }, [tel.trackName]);
  useEffect(() => {
    if (reference.length) return;
    const wp = tel.worldPos;
    if (!wp || !Number.isFinite(wp[0]) || !Number.isFinite(wp[1])) return;
    const last = recorded[recorded.length - 1];
    const distance = last ? Math.hypot(wp[0] - last[0], wp[1] - last[1]) : Infinity;
    if (distance < 14) return;
    // Keep a growing envelope while learning the circuit. Cars coming back
    // towards the centre should not pull the entire map along with them.
    const positions = field.flatMap(c => c.worldPos ? [c.worldPos] : []);
    if (distance <= 400) positions.push(...extent.current);
    const xs = positions.map(p => p[0]).concat(wp[0]);
    const zs = positions.map(p => p[1]).concat(wp[1]);
    extent.current = [[Math.min(...xs), Math.min(...zs)], [Math.max(...xs), Math.max(...zs)]];
    setRecorded(prev => [...(distance > 400 ? [] : prev.slice(-1999)), wp]);
  }, [reference, tel.worldPos, field, recorded]);

  const isClosedLoop = reference.length > 0;
  const isMapping = !isClosedLoop;
  const outlinePts = isClosedLoop ? reference : recorded;
  const bounds = useMemo(() => {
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
    for (const [x, z] of outlinePts) scan(x, z);
    if (!isClosedLoop) for (const [x, z] of extent.current) scan(x, z);
    const spanX = Math.max(10, Number.isFinite(maxX - minX) ? maxX - minX : 100);
    const spanZ = Math.max(10, Number.isFinite(maxZ - minZ) ? maxZ - minZ : 100);
    const usableW = MAP_W - MAP_PAD * 2;
    const usableH = MAP_H - MAP_PAD * 2;
    const scale = Math.min(usableW / spanX, usableH / spanZ);
    const offsetX = MAP_PAD + (usableW - spanX * scale) / 2;
    const offsetY = MAP_PAD + (usableH - spanZ * scale) / 2;

    return { minX: Number.isFinite(minX) ? minX : 0, maxZ: Number.isFinite(maxZ) ? maxZ : 0, scale, offsetX, offsetY };
  }, [outlinePts, isClosedLoop]);

  const project = useMemo(() => (x: number, z: number): [number, number] => [
    bounds.offsetX + (x - bounds.minX) * bounds.scale,
    bounds.offsetY + (bounds.maxZ - z) * bounds.scale,
  ], [bounds]);

  const motion = useMemo(() => new Map<string, MapMotion>(), [feed, tel.trackName]);
  useLayoutEffect(() => {
    const sample = (state: SimState) => {
      const now = performance.now();
      const active = new Set<string>();
      const push = (id: string, pos?: [number, number]) => {
        if (!pos || !Number.isFinite(pos[0]) || !Number.isFinite(pos[1])) return;
        active.add(id);
        const track = motion.get(id) ?? new MapMotion();
        track.push(now, pos);
        motion.set(id, track);
      };
      push('player', state.worldPos);
      for (const car of state.field ?? []) if (!car.isPlayer) push(String(car.id), car.worldPos);
      for (const id of motion.keys()) if (!active.has(id)) motion.delete(id);
    };
    sample(feed.get());
    return feed.subscribe(sample);
  }, [feed, motion]);

  useLayoutEffect(() => {
    let frame = 0;
    const paint = (now: number) => {
      const nodes = markers.current?.children;
      if (!nodes) return;
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        const point = motion.get(node.getAttribute('data-car') ?? '')?.at(now);
        if (!point) {
          node.setAttribute('visibility', 'hidden');
          continue;
        }
        if (node.hasAttribute('visibility')) node.removeAttribute('visibility');
        const [x, y] = project(...point);
        const transform = 'translate(' + x.toFixed(2) + ' ' + y.toFixed(2) + ')';
        if (node.getAttribute('transform') !== transform) node.setAttribute('transform', transform);
      }
      frame = requestAnimationFrame(paint);
    };
    paint(performance.now());
    return () => cancelAnimationFrame(frame);
  }, [project, motion]);

  const pathD = useMemo(() => {
    if (outlinePts.length < 2) return '';
    const cmds = outlinePts
      .map(([wx, wz], i) => {
        const [sx, sy] = project(wx, wz);
        return `${i === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
      })
      .join(' ');
    return isClosedLoop ? `${cmds} Z` : cmds;
  }, [outlinePts, project, isClosedLoop]);

  const sfPt = isClosedLoop && outline?.startsAtLine !== false
    ? project(outlinePts[0][0], outlinePts[0][1]) : null;

  const legendClasses = useMemo(() => {
    const order = ['hypercar', 'lmp2', 'lmp3', 'gt3', 'gte'] as const;
    const present = new Set(field.map((c) => c.carClass));
    const active = order.filter((k) => present.has(k));
    return active.length > 0 ? active : (['hypercar', 'lmp2', 'gt3'] as const);
  }, [field]);

  return (
    <WidgetFrame
      title={t('widget.map.title')}
      accentWord={t('widget.map.accent')}
      tag={isMapping ? t('widget.map.mapping') : `L${tel.lap} · ${field.length || 1}C`}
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

        <g ref={markers}>
          {field.filter(c => !c.isPlayer && c.worldPos).map(c => (
            <circle
              key={c.id}
              data-car={c.id}
              visibility="hidden"
              r={3.5}
              fill={CLASS_META[c.carClass].color}
              fillOpacity={c.inPits ? 0.35 : 0.92}
              stroke="#07090e"
              strokeWidth={1}
            />
          ))}
          <g data-car="player" visibility="hidden">
            <circle r={8.5} fill="rgba(0,229,255,0.22)" />
            <circle r={4.8} fill="#00e5ff" stroke="#ffffff" strokeWidth={1.6} />
          </g>
        </g>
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
        {legendClasses.map((k) => (
          <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 6, height: 6, borderRadius: 99, background: CLASS_META[k].color }} />
            {CLASS_META[k].short}
          </span>
        ))}
        <span style={{ marginLeft: 'auto', color: 'var(--accent)' }}>{t('widget.map.you')}</span>
      </div>
    </WidgetFrame>
  );
}
