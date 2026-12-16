/* ============================================================
   PITWALL — Top-Down 2D Ghost Replay (GO Fast-style).
   Renders two real-scale top-down GT/LMH car silhouettes racing
   along their recorded (x, z) lines on a heading-up asphalt
   track ribbon, with live throttle/brake HUD pills, corner-
   segmented mini-map, zoom, playback controls & Time/Dist sync.
   ============================================================ */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fmtTime } from '@pitwall/ui';
import {
  interpolateSample,
  interpolateTrackPoint,
  projectTrackPoints,
  type LapSample,
  type RecordedLap,
} from './analysisUtils';
import {
  carDistanceMetres,
  detectCornerSegments,
  hasTrackCoordinates,
  sampleCarPose,
  type CarPose,
  type CornerSegment,
  type ReplaySyncMode,
} from './ghostReplayUtils';
import { REF_COLOR } from './TrackMapCard';

const CAR_A_STROKE = '#e6f9ff';
const CAR_A_GLOW = '#00e5ff';
const CAR_B_STROKE = '#2ee6a0';
const CAR_B_GLOW = '#2ee6a0';

const MINI_W = 176;
const MINI_H = 148;
const MINI_PAD = 16;

function fmtSigned(sec: number): string {
  const sign = sec < 0 ? '−' : '+';
  return `${sign}${Math.abs(sec).toFixed(3)}s`;
}

function fmtClock(sec: number): string {
  const clamped = Math.max(0, sec);
  const m = Math.floor(clamped / 60);
  const s = clamped - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
}

/** Draw a sleek top-down motorsport GT3/LMH car wireframe silhouette oriented along +X in local space. */
function drawTopDownCar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angleRad: number,
  pxPerMetre: number,
  strokeColor: string,
  glowColor: string,
  brakeIntensity: number,
) {
  const len = Math.max(22, 4.7 * pxPerMetre);
  const wid = Math.max(10, 2.0 * pxPerMetre);
  const hl = len * 0.5;
  const hw = wid * 0.5;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angleRad);

  // Soft outer glow
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 14;

  // Body fill + silhouette
  ctx.fillStyle = 'rgba(7, 10, 16, 0.86)';
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = Math.max(1.4, pxPerMetre * 0.14);

  ctx.beginPath();
  // Rear-left -> front-left -> rounded nose -> front-right -> rear-right
  ctx.moveTo(-hl, -hw * 0.92);
  ctx.lineTo(hl * 0.68, -hw);
  ctx.quadraticCurveTo(hl, -hw * 0.72, hl, 0);
  ctx.quadraticCurveTo(hl, hw * 0.72, hl * 0.68, hw);
  ctx.lineTo(-hl, hw * 0.92);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Turn off heavy blur for inner cockpit details
  ctx.shadowBlur = 0;
  ctx.lineWidth = Math.max(1, pxPerMetre * 0.09);
  ctx.strokeStyle = strokeColor;
  ctx.globalAlpha = 0.7;

  // Windshield & teardrop cockpit canopy
  ctx.beginPath();
  ctx.moveTo(hl * 0.42, -hw * 0.52);
  ctx.quadraticCurveTo(hl * 0.55, 0, hl * 0.42, hw * 0.52);
  ctx.lineTo(-hl * 0.25, hw * 0.36);
  ctx.lineTo(-hl * 0.25, -hw * 0.36);
  ctx.closePath();
  ctx.stroke();

  // Rear wing bar
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = Math.max(1.6, pxPerMetre * 0.16);
  ctx.beginPath();
  ctx.moveTo(-hl * 0.94, -hw * 0.96);
  ctx.lineTo(-hl * 0.94, hw * 0.96);
  ctx.stroke();

  // Headlight beams (subtle forward cones)
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = strokeColor;
  ctx.beginPath();
  ctx.moveTo(hl * 0.92, -hw * 0.62);
  ctx.lineTo(hl * 1.9, -hw * 0.95);
  ctx.lineTo(hl * 1.9, -hw * 0.18);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(hl * 0.92, hw * 0.62);
  ctx.lineTo(hl * 1.9, hw * 0.95);
  ctx.lineTo(hl * 1.9, hw * 0.18);
  ctx.closePath();
  ctx.fill();

  // Glowing red rear brake lights when braking
  if (brakeIntensity > 0.08) {
    ctx.globalAlpha = Math.min(1, 0.35 + brakeIntensity * 0.65);
    ctx.fillStyle = '#ff3b46';
    ctx.shadowColor = '#ff3b46';
    ctx.shadowBlur = 12;
    ctx.fillRect(-hl - 1.5, -hw * 0.78, 3, hw * 0.45);
    ctx.fillRect(-hl - 1.5, hw * 0.33, 3, hw * 0.45);
  }

  ctx.restore();
}

function TelemetryPill({
  label,
  lapNumber,
  lapTimeMs,
  accent,
  sample,
}: {
  label: string;
  lapNumber: number;
  lapTimeMs: number;
  accent: string;
  sample: LapSample | null;
}) {
  const thr = Math.round((sample?.thr ?? 0) * 100);
  const brk = Math.round((sample?.brk ?? 0) * 100);
  return (
    <div
      style={{
        background: 'rgba(9, 12, 18, 0.86)',
        border: `1px solid ${accent}44`,
        borderRadius: 10,
        padding: '7px 10px',
        minWidth: 0,
        backdropFilter: 'blur(8px)',
        boxShadow: '0 6px 20px rgba(0,0,0,0.45)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: 99,
            background: accent,
            boxShadow: `0 0 8px ${accent}`,
          }}
        />
        <span style={{ fontSize: 12, fontWeight: 700, color: accent }}>
          {label} · L{lapNumber}
        </span>
        <span className="mono" style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 700, color: 'var(--tx-0)' }}>
          {fmtTime(lapTimeMs / 1000)}
        </span>
      </div>

      <div
        className="mono"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          fontSize: 11,
          color: 'var(--tx-1)',
        }}
      >
        {/* Split Throttle / Brake bar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 96 }}>
          <span style={{ color: '#2ee6a0', width: 28, textAlign: 'right' }}>{thr}%</span>
          <div
            style={{
              width: 34,
              height: 5,
              borderRadius: 3,
              background: 'rgba(255,255,255,0.1)',
              overflow: 'hidden',
              position: 'relative',
            }}
          >
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                bottom: 0,
                width: `${brk > 5 ? brk : thr}%`,
                background: brk > 5 ? '#ff3b46' : '#2ee6a0',
              }}
            />
          </div>
          <span style={{ color: '#ff3b46', width: 24 }}>{brk}%</span>
        </div>

        <span>
          <b style={{ color: 'var(--tx-0)' }}>{Math.round(sample?.spd ?? 0)}</b> km/h
        </span>
        <span>
          <b style={{ color: accent }}>G{sample?.g ?? 0}</b>
        </span>
        <span>
          <b style={{ color: 'var(--tx-0)' }}>{Math.round(sample?.rpm ?? 0)}</b> rpm
        </span>
      </div>
    </div>
  );
}

export interface GhostReplayViewProps {
  refLap: RecordedLap;
  cmpLap?: RecordedLap;
  comparing: boolean;
  refSamples: readonly LapSample[];
  cmpSamples: readonly LapSample[];
}

export function GhostReplayView({
  refLap,
  cmpLap,
  comparing,
  refSamples,
  cmpSamples,
}: GhostReplayViewProps) {
  const canRender = useMemo(() => hasTrackCoordinates(refSamples), [refSamples]);

  const maxTimeS = useMemo(() => {
    const a = refSamples.length ? refSamples[refSamples.length - 1].t : refLap.lapTimeMs / 1000;
    const b =
      comparing && cmpSamples.length ? cmpSamples[cmpSamples.length - 1].t : 0;
    return Math.max(1, a, b);
  }, [refSamples, cmpSamples, comparing, refLap.lapTimeMs]);

  const corners = useMemo<CornerSegment[]>(
    () => detectCornerSegments(refSamples, comparing ? cmpSamples : undefined),
    [refSamples, cmpSamples, comparing],
  );

  const miniPoints = useMemo(
    () => projectTrackPoints(refSamples, MINI_W, MINI_H, MINI_PAD),
    [refSamples],
  );

  const miniPath = useMemo(
    () =>
      miniPoints
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
        .join(' '),
    [miniPoints],
  );

  const [playing, setPlaying] = useState<boolean>(true);
  const [speedMul, setSpeedMul] = useState<number>(1);
  const [syncMode, setSyncMode] = useState<ReplaySyncMode>('time');
  const [headingUp, setHeadingUp] = useState<boolean>(true);
  /** Visible vertical world span in metres (smaller = zoomed in closer on the cars). */
  const [viewSpanM, setViewSpanM] = useState<number>(95);
  /** Normalized scrubber progress `0..1` (maps to `0..maxTimeS` in time mode, `0..1` in dist mode). */
  const [progress, setProgress] = useState<number>(0.03);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const progressRef = useRef<number>(progress);
  progressRef.current = progress;

  // Reset playback cleanly when the compared laps change.
  useEffect(() => {
    setProgress(corners[0]?.jumpD ?? 0.02);
  }, [refLap.lapNumber, cmpLap?.lapNumber, corners]);

  // Smooth 60fps playback animation loop.
  useEffect(() => {
    if (!playing || !canRender) return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const deltaProg = (dt * speedMul) / maxTimeS;
      const next = (progressRef.current + deltaProg) % 1;
      progressRef.current = next;
      setProgress(next);
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [playing, speedMul, maxTimeS, canRender]);

  const cursorValue = syncMode === 'time' ? progress * maxTimeS : progress;

  const poseA: CarPose | null = useMemo(
    () => (canRender ? sampleCarPose(refSamples, syncMode, cursorValue) : null),
    [canRender, refSamples, syncMode, cursorValue],
  );

  const poseB: CarPose | null = useMemo(
    () => (canRender && comparing ? sampleCarPose(cmpSamples, syncMode, cursorValue) : null),
    [canRender, comparing, cmpSamples, syncMode, cursorValue],
  );

  // Instantaneous time delta (B - A) at Car A's current distance, plus physical separation in metres.
  const { deltaS, gapMetres } = useMemo(() => {
    if (!poseA || !poseB || !comparing) return { deltaS: 0, gapMetres: 0 };
    const cmpAtRefD = interpolateSample(cmpSamples, poseA.sample.d);
    const ds = cmpAtRefD ? cmpAtRefD.t - poseA.sample.t : poseB.sample.t - poseA.sample.t;
    return { deltaS: ds, gapMetres: carDistanceMetres(poseA, poseB) };
  }, [poseA, poseB, comparing, cmpSamples]);

  const activeCorner = useMemo(() => {
    const d = poseA?.sample.d ?? progress;
    return corners.find((c) => d >= c.jumpD && d <= c.endD) ?? null;
  }, [corners, poseA, progress]);

  const jumpToCorner = useCallback(
    (c: CornerSegment) => {
      const nextProg =
        syncMode === 'time' ? Math.max(0, Math.min(0.99, c.jumpTimeS / maxTimeS)) : c.jumpD;
      progressRef.current = nextProg;
      setProgress(nextProg);
    },
    [syncMode, maxTimeS],
  );

  // Paint the top-down 2D Ghost Replay canvas.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (
      !canvas ||
      !poseA ||
      (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
    ) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const cssW = canvas.clientWidth || 780;
    const cssH = canvas.clientHeight || 500;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // Pitch-black motorsport telemetry backdrop
    ctx.fillStyle = '#05070b';
    ctx.fillRect(0, 0, cssW, cssH);

    // Camera center: midpoint between Car A and Car B (shifted slightly down so you see more ahead!)
    const camX = poseB ? (poseA.x + poseB.x) * 0.5 : poseA.x;
    const camZ = poseB ? (poseA.z + poseB.z) * 0.5 : poseA.z;
    const pxPerMetre = cssH / Math.max(24, viewSpanM);

    // World -> Screen transform:
    // In DirectX/LMU world coords (+X = East, +Z = North), standard screen North-Up maps
    // (wx - camX, -(wz - camZ)). For Heading-Up, rotate so poseA.headingRad points straight UP (-Y).
    const rot = headingUp ? poseA.headingRad - Math.PI * 0.5 : 0;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const centerScreenX = cssW * 0.44; // leave breathing room on right for floating mini-map
    const centerScreenY = cssH * 0.56;

    const toScreen = (wx: number, wz: number): [number, number] => {
      const dx = wx - camX;
      const dz = wz - camZ;
      const rx = dx * cosR + dz * sinR;
      const ry = -dx * sinR + dz * cosR;
      return [centerScreenX + rx * pxPerMetre, centerScreenY - ry * pxPerMetre];
    };

    const headingToScreenAngle = (hRad: number): number => {
      // Tangent vector in world: (cos(h), sin(h)) -> screen vector
      const tx = Math.cos(hRad);
      const tz = Math.sin(hRad);
      const rx = tx * cosR + tz * sinR;
      const ry = -tx * sinR + tz * cosR;
      return Math.atan2(-ry, rx);
    };

    // Subtle distance grid in screen space
    const gridPx = Math.max(24, 20 * pxPerMetre);
    ctx.strokeStyle = 'rgba(255,255,255,0.025)';
    ctx.lineWidth = 1;
    for (let gx = centerScreenX % gridPx; gx < cssW; gx += gridPx) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, cssH);
      ctx.stroke();
    }
    for (let gy = centerScreenY % gridPx; gy < cssH; gy += gridPx) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(cssW, gy);
      ctx.stroke();
    }

    // 1. Wide Asphalt Track Ribbon built from Ref Lap (14.5m visual track width)
    const ribbonPts: [number, number][] = [];
    for (const s of refSamples) {
      if (s.x == null || s.z == null) continue;
      ribbonPts.push(toScreen(s.x, s.z));
    }

    if (ribbonPts.length > 2) {
      const trackWidthPx = Math.max(18, 14.5 * pxPerMetre);

      // Subtle white edge casing
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255,255,255,0.11)';
      ctx.lineWidth = trackWidthPx + 2.5;
      ctx.beginPath();
      ribbonPts.forEach(([sx, sy], i) => (i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy)));
      ctx.stroke();

      // Dark asphalt surface
      ctx.strokeStyle = '#151922';
      ctx.lineWidth = trackWidthPx;
      ctx.beginPath();
      ribbonPts.forEach(([sx, sy], i) => (i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy)));
      ctx.stroke();
    }

    // 2. Reference Lap (A) dashed white racing line
    if (ribbonPts.length > 2) {
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(226, 248, 255, 0.55)';
      ctx.lineWidth = Math.max(1.5, pxPerMetre * 0.16);
      ctx.beginPath();
      ribbonPts.forEach(([sx, sy], i) => (i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy)));
      ctx.stroke();
      ctx.restore();
    }

    // 3. Compare Lap (B) input-colored racing line (green = throttle, red = brake, gold = coast)
    if (comparing && cmpSamples.length > 2) {
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(2.2, pxPerMetre * 0.24);
      for (let i = 1; i < cmpSamples.length; i++) {
        const p0 = cmpSamples[i - 1];
        const p1 = cmpSamples[i];
        if (p0.x == null || p0.z == null || p1.x == null || p1.z == null) continue;
        const [x0, y0] = toScreen(p0.x, p0.z);
        const [x1, y1] = toScreen(p1.x, p1.z);
        // Cull segments far outside viewport for silky 60fps
        if (
          Math.max(x0, x1) < -60 ||
          Math.min(x0, x1) > cssW + 60 ||
          Math.max(y0, y1) < -60 ||
          Math.min(y0, y1) > cssH + 60
        ) {
          continue;
        }
        ctx.strokeStyle =
          p1.brk > 0.12 ? '#ff3b46' : p1.thr > 0.45 ? '#2ee6a0' : 'rgba(245, 183, 0, 0.75)';
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    }

    // 4. Connecting separation vector between Car A and Car B
    const [ax, ay] = toScreen(poseA.x, poseA.z);
    if (poseB) {
      const [bx, by] = toScreen(poseB.x, poseB.z);
      ctx.save();
      ctx.strokeStyle = deltaS <= 0 ? 'rgba(46,230,160,0.75)' : 'rgba(255,59,70,0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.restore();

      // Draw Car A first, then Car B on top
      drawTopDownCar(
        ctx,
        ax,
        ay,
        headingToScreenAngle(poseA.headingRad),
        pxPerMetre,
        CAR_A_STROKE,
        CAR_A_GLOW,
        poseA.sample.brk,
      );
      drawTopDownCar(
        ctx,
        bx,
        by,
        headingToScreenAngle(poseB.headingRad),
        pxPerMetre,
        CAR_B_STROKE,
        CAR_B_GLOW,
        poseB.sample.brk,
      );
    } else {
      drawTopDownCar(
        ctx,
        ax,
        ay,
        headingToScreenAngle(poseA.headingRad),
        pxPerMetre,
        CAR_A_STROKE,
        CAR_A_GLOW,
        poseA.sample.brk,
      );
    }

    ctx.restore();
  }, [poseA, poseB, refSamples, cmpSamples, comparing, viewSpanM, headingUp, deltaS]);

  if (!canRender) {
    return (
      <div className="card" style={{ padding: 28, textAlign: 'center' }}>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>
          2D Ghost Replay unavailable for this session
        </div>
        <div style={{ fontSize: 13, color: 'var(--tx-2)' }}>
          This session does not contain world `(x, z)` track coordinates. Record a new stint in LMU
          (v1.2+) or open the Le Mans Demo to explore the 2D Ghost Replay.
        </div>
      </div>
    );
  }

  const miniCursor = poseA ? interpolateTrackPoint(miniPoints, poseA.sample.d) : null;

  return (
    <div
      className="card"
      style={{
        padding: 0,
        overflow: 'hidden',
        minWidth: 0,
        maxWidth: '100%',
        background: '#05070b',
        border: '1px solid var(--line-2)',
      }}
    >
      {/* ================= MAIN 2D TOP-DOWN VIEWPORT ================= */}
      <div style={{ position: 'relative', height: 480, width: '100%', overflow: 'hidden' }}>
        <canvas
          ref={canvasRef}
          style={{ display: 'block', width: '100%', height: '100%' }}
        />

        {/* Top-left / top floating live telemetry HUD pills (GO Fast style) */}
        <div
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            right: 178,
            display: 'flex',
            gap: 8,
            flexWrap: 'wrap',
            pointerEvents: 'none',
          }}
        >
          <TelemetryPill
            label="REF A"
            lapNumber={refLap.lapNumber}
            lapTimeMs={refLap.lapTimeMs}
            accent={REF_COLOR}
            sample={poseA?.sample ?? null}
          />
          {comparing && cmpLap && (
            <TelemetryPill
              label="CMP B"
              lapNumber={cmpLap.lapNumber}
              lapTimeMs={cmpLap.lapTimeMs}
              accent={CAR_B_STROKE}
              sample={poseB?.sample ?? null}
            />
          )}
        </div>

        {/* Right floating corner-segmented mini-map & corner deltas */}
        <div
          style={{
            position: 'absolute',
            top: 12,
            right: 12,
            width: 158,
            background: 'rgba(9, 12, 18, 0.90)',
            border: '1px solid var(--line-2)',
            borderRadius: 10,
            padding: '8px 8px 6px',
            backdropFilter: 'blur(8px)',
            boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--tx-1)' }}>
              {activeCorner ? `CORNER ${activeCorner.index}` : 'CIRCUIT'}
            </span>
            <span className="mono" style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--tx-2)' }}>
              {corners.length} zones
            </span>
          </div>

          <svg viewBox={`0 0 ${MINI_W} ${MINI_H}`} width="100%" style={{ display: 'block' }}>
            <path
              d={miniPath}
              fill="none"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth={3.2}
              strokeLinejoin="round"
            />
            {/* Clickable numbered corner badges */}
            {corners.map((c) => {
              const pt = interpolateTrackPoint(miniPoints, c.apexD);
              if (!pt) return null;
              const isActive = activeCorner?.index === c.index;
              return (
                <g
                  key={c.index}
                  onClick={() => jumpToCorner(c)}
                  style={{ cursor: 'pointer' }}
                >
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isActive ? 8.5 : 7}
                    fill={isActive ? '#2ee6a0' : '#121826'}
                    stroke={isActive ? '#ffffff' : 'rgba(255,255,255,0.45)'}
                    strokeWidth={1.3}
                  />
                  <text
                    x={pt.x}
                    y={pt.y + 3}
                    textAnchor="middle"
                    fontSize={8.5}
                    fontWeight={800}
                    fill={isActive ? '#04141a' : '#f1f3f6'}
                    style={{ fontFamily: 'var(--mono)', userSelect: 'none' }}
                  >
                    {c.index}
                  </text>
                </g>
              );
            })}
            {/* Live car dot */}
            {miniCursor && (
              <circle
                cx={miniCursor.x}
                cy={miniCursor.y}
                r={4}
                fill="#00e5ff"
                stroke="#ffffff"
                strokeWidth={1.5}
              />
            )}
          </svg>

          {/* Clickable corner delta list */}
          {corners.length > 0 && (
            <div
              style={{
                marginTop: 6,
                paddingTop: 6,
                borderTop: '1px solid var(--line)',
                maxHeight: 155,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 3,
              }}
            >
              {corners.map((c) => {
                const isActive = activeCorner?.index === c.index;
                return (
                  <button
                    key={c.index}
                    onClick={() => jumpToCorner(c)}
                    className="mono"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '3px 6px',
                      borderRadius: 5,
                      fontSize: 10.5,
                      background: isActive ? 'rgba(46,230,160,0.14)' : 'transparent',
                      color: isActive ? '#2ee6a0' : 'var(--tx-1)',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ fontWeight: 700, width: 22 }}>T{c.index}</span>
                    <span style={{ color: 'var(--tx-2)', fontSize: 10 }}>
                      {Math.round(c.refMinSpeedKmh)}k
                    </span>
                    {c.deltaS != null && (
                      <span
                        style={{
                          marginLeft: 'auto',
                          fontWeight: 700,
                          color: c.deltaS <= 0 ? 'var(--good)' : 'var(--bad)',
                        }}
                      >
                        {fmtSigned(c.deltaS)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom-center floating zoom pill */}
        <div
          style={{
            position: 'absolute',
            bottom: 14,
            left: '44%',
            transform: 'translateX(-50%)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '5px 12px',
            borderRadius: 99,
            background: 'rgba(9, 12, 18, 0.86)',
            border: '1px solid var(--line-2)',
            backdropFilter: 'blur(8px)',
          }}
        >
          <span className="mono" style={{ fontSize: 11, color: 'var(--tx-2)' }}>
            ZOOM
          </span>
          <input
            type="range"
            min={35}
            max={210}
            value={245 - viewSpanM}
            onChange={(e) => setViewSpanM(245 - +e.target.value)}
            style={{ width: 96, accentColor: '#2ee6a0' }}
          />
        </div>
      </div>

      {/* ================= BOTTOM TIMELINE & PLAYBACK DOCK ================= */}
      <div
        style={{
          padding: '12px 16px 14px',
          borderTop: '1px solid var(--line)',
          background: 'var(--bg-2)',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button
            className="btn primary"
            style={{ padding: '5px 14px', fontSize: 12 }}
            onClick={() => setPlaying((p) => !p)}
          >
            {playing ? 'Pause' : 'Play'}
          </button>

          {/* Playback speed */}
          <div style={{ display: 'flex', gap: 4 }}>
            {[0.25, 0.5, 1, 2].map((sp) => (
              <button
                key={sp}
                className="chip"
                onClick={() => setSpeedMul(sp)}
                style={{
                  cursor: 'pointer',
                  background: speedMul === sp ? 'var(--accent)' : 'var(--bg-3)',
                  color: speedMul === sp ? '#04141a' : 'var(--tx-2)',
                  fontWeight: 700,
                }}
              >
                {sp}×
              </button>
            ))}
          </div>

          {/* Center live clock + Delta & Metres readout */}
          <div
            className="mono"
            style={{
              margin: '0 auto',
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              fontSize: 12.5,
            }}
          >
            <span style={{ color: 'var(--tx-0)', fontWeight: 700 }}>
              {fmtClock(poseA?.sample.t ?? 0)}
            </span>
            {comparing && (
              <>
                <span style={{ color: 'var(--tx-2)' }}>
                  Delta{' '}
                  <b style={{ color: deltaS <= 0 ? 'var(--good)' : 'var(--bad)' }}>
                    {fmtSigned(deltaS)}
                  </b>
                </span>
                <span style={{ color: 'var(--tx-2)' }}>
                  ↔ <b style={{ color: 'var(--tx-0)' }}>{gapMetres.toFixed(1)} m</b>
                </span>
              </>
            )}
          </div>

          {/* Camera & Sync mode toggles */}
          <button
            className="chip"
            onClick={() => setHeadingUp((h) => !h)}
            style={{ cursor: 'pointer', color: headingUp ? 'var(--accent)' : 'var(--tx-2)' }}
          >
            {headingUp ? 'Heading Up' : 'North Up'}
          </button>

          <div style={{ display: 'flex', gap: 4 }}>
            {(['time', 'dist'] as const).map((m) => (
              <button
                key={m}
                className="chip"
                onClick={() => setSyncMode(m)}
                style={{
                  cursor: 'pointer',
                  background: syncMode === m ? '#2ee6a0' : 'var(--bg-3)',
                  color: syncMode === m ? '#04141a' : 'var(--tx-2)',
                  fontWeight: 700,
                }}
              >
                {m === 'time' ? 'Time' : 'Dist'}
              </button>
            ))}
          </div>
        </div>

        {/* Full-width timeline scrubber with corner jump ticks */}
        <div style={{ position: 'relative', paddingTop: 6 }}>
          {corners.map((c) => {
            const leftPct =
              syncMode === 'time'
                ? Math.min(100, (c.jumpTimeS / maxTimeS) * 100)
                : c.jumpD * 100;
            return (
              <button
                key={c.index}
                title={`Jump to Corner ${c.index}`}
                onClick={() => jumpToCorner(c)}
                style={{
                  position: 'absolute',
                  left: `${leftPct}%`,
                  top: 0,
                  width: 6,
                  height: 6,
                  marginLeft: -3,
                  borderRadius: 99,
                  background: '#00e5ff',
                  opacity: 0.75,
                  cursor: 'pointer',
                }}
              />
            );
          })}
          <input
            type="range"
            min={0}
            max={1000}
            value={Math.round(progress * 1000)}
            onChange={(e) => {
              const p = +e.target.value / 1000;
              progressRef.current = p;
              setProgress(p);
            }}
            style={{ width: '100%', accentColor: '#ff3b46' }}
          />
        </div>
      </div>
    </div>
  );
}
