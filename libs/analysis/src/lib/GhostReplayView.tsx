/* ============================================================
   PITWALL — Top-Down 2D Ghost Replay (GO Fast-style).
   Renders two real-scale top-down GT/LMH car silhouettes racing
   along their recorded (x, z) lines on a heading-up asphalt
   track ribbon, with live throttle/brake HUD pills, corner-
   segmented mini-map, zoom, playback controls & Time/Dist sync.
   ============================================================ */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fmtTime, useT } from '@pitwall/ui';
import {
  buildSmoothSvgPath,
  interpolateSample,
  interpolateTrackPoint,
  projectTrackPoints,
  type LapSample,
  type RecordedLap,
  type TrackPoint,
} from './analysisUtils';
import {
  buildTrackSpline,
  carDistanceMetres,
  detectCornerSegments,
  hasTrackCoordinates,
  sampleCarPoseOnSpline,
  type CarPose,
  type CornerSegment,
  type ReplaySyncMode,
  type SplineSegment,
  type TrackSpline,
} from './ghostReplayUtils';
import { REF_COLOR } from './TrackMapCard';

const CAR_A_STROKE = '#e6f9ff';
const CAR_A_GLOW = '#00e5ff';
const CAR_B_STROKE = '#2ee6a0';
const CAR_B_GLOW = '#2ee6a0';

const MINI_W = 176;
const MINI_H = 148;
const MINI_PAD = 16;

/** Throttle React HUD telemetry pill updates during playback (~15 Hz) while canvas runs at native 60/120/144fps. */
const HUD_SYNC_INTERVAL_MS = 66;
/** Exponential smoothing time constant (seconds) for Heading-Up camera rotation. */
const CAM_ROT_SMOOTH_TAU_S = 0.085;
/** Maximum backing-store pixel budget for 2x supersampled anti-aliasing. */
const MAX_CANVAS_BACKING_PIXELS = 2560 * 1440;

const INPUT_ZONE_COLORS: readonly [string, string, string] = [
  'rgba(245, 183, 0, 0.78)', // 0 = coast
  '#2ee6a0', // 1 = throttle
  '#ff3b46', // 2 = brake
];

function wrapAngleDelta(deltaRad: number): number {
  return Math.atan2(Math.sin(deltaRad), Math.cos(deltaRad));
}

/**
 * Mark which spline segments intersect the viewport circle (plus 1-segment
 * neighbor padding on both sides so curves enter/exit smoothly offscreen).
 */
function markVisibleSegments(
  spline: TrackSpline,
  camX: number,
  camZ: number,
  viewRadiusM: number,
  mask: Uint8Array,
): boolean {
  const segs = spline.segments;
  const n = segs.length;
  mask.fill(0);
  let anyVisible = false;

  for (let i = 0; i < n; i++) {
    const s = segs[i];
    const dx = s.midX - camX;
    const dz = s.midZ - camZ;
    const maxR = viewRadiusM + s.boundR;
    if (dx * dx + dz * dz <= maxR * maxR) {
      mask[i] = 1;
      anyVisible = true;
    }
  }

  if (!anyVisible) return false;

  // Pad each visible run by 1 neighboring segment (use bit 2 so padding doesn't cascade).
  for (let i = 0; i < n; i++) {
    if (mask[i] !== 1) continue;
    if (i > 0) {
      if (mask[i - 1] === 0) mask[i - 1] = 2;
    } else if (spline.isClosed) {
      if (mask[n - 1] === 0) mask[n - 1] = 2;
    }
    if (i + 1 < n) {
      if (mask[i + 1] === 0) mask[i + 1] = 2;
    } else if (spline.isClosed) {
      if (mask[0] === 0) mask[0] = 2;
    }
  }

  return true;
}

/** Trace all visible contiguous cubic Bezier runs into the current Canvas2D path. */
function traceVisibleBezierSpline(
  ctx: CanvasRenderingContext2D,
  segs: readonly SplineSegment[],
  mask: Uint8Array,
  camX: number,
  camZ: number,
  cosR: number,
  sinR: number,
  pxPerMetre: number,
  centerX: number,
  centerY: number,
): void {
  const n = segs.length;
  let penDown = false;

  for (let i = 0; i < n; i++) {
    if (mask[i] === 0) {
      penDown = false;
      continue;
    }
    const s = segs[i];
    if (!penDown) {
      const dx1 = s.p1x - camX;
      const dz1 = s.p1z - camZ;
      const sx1 = centerX + (dx1 * cosR + dz1 * sinR) * pxPerMetre;
      const sy1 = centerY - (-dx1 * sinR + dz1 * cosR) * pxPerMetre;
      ctx.moveTo(sx1, sy1);
      penDown = true;
    }
    const dc1x = s.c1x - camX;
    const dc1z = s.c1z - camZ;
    const dc2x = s.c2x - camX;
    const dc2z = s.c2z - camZ;
    const dx2 = s.p2x - camX;
    const dz2 = s.p2z - camZ;

    ctx.bezierCurveTo(
      centerX + (dc1x * cosR + dc1z * sinR) * pxPerMetre,
      centerY - (-dc1x * sinR + dc1z * cosR) * pxPerMetre,
      centerX + (dc2x * cosR + dc2z * sinR) * pxPerMetre,
      centerY - (-dc2x * sinR + dc2z * cosR) * pxPerMetre,
      centerX + (dx2 * cosR + dz2 * sinR) * pxPerMetre,
      centerY - (-dx2 * sinR + dz2 * cosR) * pxPerMetre,
    );
  }
}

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
        background: 'rgba(9, 12, 18, 0.92)',
        border: `1px solid ${accent}44`,
        borderRadius: 10,
        padding: '7px 10px',
        minWidth: 0,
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
  places?: readonly ({turn:number; name:string} | undefined)[];
  refLap: RecordedLap;
  cmpLap?: RecordedLap;
  comparing: boolean;
  refSamples: readonly LapSample[];
  cmpSamples: readonly LapSample[];
  /** Optional 1-based corner index to jump directly into when opening 2D Replay. */
  initialCornerIndex?: number | null;
  /** Only deliberate seeks go down. HUD updates flow up without feeding back. */
  seek?: {d:number};
  onDistance?: (d:number)=>void;
}

interface HudSnapshot {
  poseA: CarPose | null;
  poseB: CarPose | null;
  deltaS: number;
  gapMetres: number;
  progress: number;
}

interface ReplayLiveConfig {
  playing: boolean;
  speedMul: number;
  syncMode: ReplaySyncMode;
  headingUp: boolean;
  viewSpanM: number;
  comparing: boolean;
  maxTimeS: number;
  refSamples: readonly LapSample[];
  cmpSamples: readonly LapSample[];
  refSpline: TrackSpline | null;
  cmpSpline: TrackSpline | null;
  miniPoints: readonly TrackPoint[];
}

export function GhostReplayView({
  places,
  refLap,
  cmpLap,
  comparing,
  refSamples,
  cmpSamples,
  initialCornerIndex = null,
  seek,
  onDistance,
}: GhostReplayViewProps) {
  const { t } = useT();
  const canRender = useMemo(() => hasTrackCoordinates(refSamples), [refSamples]);

  const refSpline = useMemo<TrackSpline | null>(
    () => (canRender ? buildTrackSpline(refSamples) : null),
    [canRender, refSamples],
  );

  const cmpSpline = useMemo<TrackSpline | null>(
    () => (canRender && comparing ? buildTrackSpline(cmpSamples) : null),
    [canRender, comparing, cmpSamples],
  );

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
    () => buildSmoothSvgPath(miniPoints, refSpline?.isClosed ?? false),
    [miniPoints, refSpline],
  );

  const [playing, setPlaying] = useState<boolean>(true);
  const [speedMul, setSpeedMul] = useState<number>(1);
  const [syncMode, setSyncMode] = useState<ReplaySyncMode>('time');
  const [headingUp, setHeadingUp] = useState<boolean>(true);
  /** Visible vertical world span in metres (smaller = zoomed in closer on the cars). */
  const [viewSpanM, setViewSpanM] = useState<number>(95);

  const initialCorner =
    initialCornerIndex != null
      ? corners.find((c) => c.index === initialCornerIndex) ?? corners[0]
      : corners[0];
  const initialProg = initialCorner
    ? syncMode === 'time'
      ? Math.max(0, Math.min(0.99, initialCorner.jumpTimeS / maxTimeS))
      : initialCorner.jumpD
    : 0.02;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scrubberRef = useRef<HTMLInputElement | null>(null);
  const miniDotRef = useRef<SVGCircleElement | null>(null);

  const progressRef = useRef<number>(initialProg);
  const camRotRef = useRef<number>(0);
  const camRotInitRef = useRef<boolean>(false);
  const isScrubbingRef = useRef<boolean>(false);
  const canvasSizeRef = useRef<{ cssW: number; cssH: number; scale: number }>({
    cssW: 780,
    cssH: 480,
    scale: 2,
  });
  const refVisMaskRef = useRef<Uint8Array>(new Uint8Array(0));
  const cmpVisMaskRef = useRef<Uint8Array>(new Uint8Array(0));

  const configRef = useRef<ReplayLiveConfig>({
    playing,
    speedMul,
    syncMode,
    headingUp,
    viewSpanM,
    comparing,
    maxTimeS,
    refSamples,
    cmpSamples,
    refSpline,
    cmpSpline,
    miniPoints,
  });
  configRef.current = {
    playing,
    speedMul,
    syncMode,
    headingUp,
    viewSpanM,
    comparing,
    maxTimeS,
    refSamples,
    cmpSamples,
    refSpline,
    cmpSpline,
    miniPoints,
  };

  const evaluateFrameState = useCallback((prog: number): HudSnapshot => {
    const cfg = configRef.current;
    if (!cfg.refSpline) {
      return { poseA: null, poseB: null, deltaS: 0, gapMetres: 0, progress: prog };
    }
    const cursorValue = cfg.syncMode === 'time' ? prog * cfg.maxTimeS : prog;
    const poseA = sampleCarPoseOnSpline(cfg.refSpline, cfg.refSamples, cfg.syncMode, cursorValue);
    const poseB =
      cfg.comparing && cfg.cmpSpline
        ? sampleCarPoseOnSpline(cfg.cmpSpline, cfg.cmpSamples, cfg.syncMode, cursorValue)
        : null;

    let deltaS = 0;
    let gapMetres = 0;
    if (poseA && poseB && cfg.comparing) {
      const cmpAtRefD = interpolateSample(cfg.cmpSamples, poseA.sample.d);
      deltaS = cmpAtRefD ? cmpAtRefD.t - poseA.sample.t : poseB.sample.t - poseA.sample.t;
      gapMetres = carDistanceMetres(poseA, poseB);
    }

    return { poseA, poseB, deltaS, gapMetres, progress: prog };
  }, []);

  const [hud, setHud] = useState<HudSnapshot>(() => evaluateFrameState(initialProg));

  const updateDomCursors = useCallback((prog: number, poseA: CarPose | null) => {
    const scrubber = scrubberRef.current;
    if (scrubber && !isScrubbingRef.current) {
      scrubber.value = String(Math.round(prog * 1000));
    }
    const dot = miniDotRef.current;
    if (dot && poseA) {
      const pt = interpolateTrackPoint(configRef.current.miniPoints, poseA.sample.d);
      if (pt) {
        dot.setAttribute('cx', pt.x.toFixed(1));
        dot.setAttribute('cy', pt.y.toFixed(1));
      }
    }
  }, []);

  const drawFrame = useCallback((dt: number, snapOverride?: HudSnapshot): HudSnapshot => {
    const cfg = configRef.current;
    const snap = snapOverride ?? evaluateFrameState(progressRef.current);
    const { poseA, poseB, deltaS } = snap;

    updateDomCursors(snap.progress, poseA);

    const canvas = canvasRef.current;
    if (
      !canvas ||
      !poseA ||
      !cfg.refSpline ||
      (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
    ) {
      return snap;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return snap;

    const { cssW, cssH, scale } = canvasSizeRef.current;
    const targetW = Math.max(1, Math.round(cssW * scale));
    const targetH = Math.max(1, Math.round(cssH * scale));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.scale(scale, scale);

    // Pitch-black motorsport telemetry backdrop
    ctx.fillStyle = '#05070b';
    ctx.fillRect(0, 0, cssW, cssH);

    // Camera center: midpoint between Car A and Car B
    const camX = poseB ? (poseA.x + poseB.x) * 0.5 : poseA.x;
    const camZ = poseB ? (poseA.z + poseB.z) * 0.5 : poseA.z;
    const pxPerMetre = cssH / Math.max(24, cfg.viewSpanM);

    // Heading-Up rotation with smooth exponential damping to absorb micro curvature jitter
    const targetRot = cfg.headingUp ? poseA.headingRad - Math.PI * 0.5 : 0;
    if (!camRotInitRef.current || dt <= 0 || !cfg.headingUp) {
      camRotRef.current = targetRot;
      camRotInitRef.current = true;
    } else {
      const diff = wrapAngleDelta(targetRot - camRotRef.current);
      const alpha = 1 - Math.exp(-dt / CAM_ROT_SMOOTH_TAU_S);
      camRotRef.current += diff * alpha;
    }

    const rot = camRotRef.current;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const centerScreenX = cssW * 0.44; // leave breathing room on right for floating mini-map
    const centerScreenY = cssH * 0.56;

    const toScreen = (wx: number, wz: number): [number, number] => {
      const dx = wx - camX;
      const dz = wz - camZ;
      return [
        centerScreenX + (dx * cosR + dz * sinR) * pxPerMetre,
        centerScreenY - (-dx * sinR + dz * cosR) * pxPerMetre,
      ];
    };

    const headingToScreenAngle = (hRad: number): number => {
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
    ctx.beginPath();
    for (let gx = centerScreenX % gridPx; gx < cssW; gx += gridPx) {
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, cssH);
    }
    for (let gy = centerScreenY % gridPx; gy < cssH; gy += gridPx) {
      ctx.moveTo(0, gy);
      ctx.lineTo(cssW, gy);
    }
    ctx.stroke();

    // Conservative world-space viewport culling radius in metres
    const maxCornerPx = Math.hypot(
      Math.max(centerScreenX, cssW - centerScreenX),
      Math.max(centerScreenY, cssH - centerScreenY),
    );
    const viewRadiusM = maxCornerPx / pxPerMetre + 32;

    // 1. Wide Asphalt Track Ribbon built from Ref Lap Centripetal Catmull-Rom Bezier spline
    const refSegs = cfg.refSpline.segments;
    if (refVisMaskRef.current.length !== refSegs.length) {
      refVisMaskRef.current = new Uint8Array(refSegs.length);
    }
    const refMask = refVisMaskRef.current;
    const hasVisibleRef = markVisibleSegments(cfg.refSpline, camX, camZ, viewRadiusM, refMask);

    if (hasVisibleRef) {
      const trackWidthPx = Math.max(18, 14.5 * pxPerMetre);

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      traceVisibleBezierSpline(
        ctx,
        refSegs,
        refMask,
        camX,
        camZ,
        cosR,
        sinR,
        pxPerMetre,
        centerScreenX,
        centerScreenY,
      );

      // Soft outer anti-aliased curb shoulder halo
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
      ctx.lineWidth = trackWidthPx + 6;
      ctx.stroke();

      // Crisp smooth track-limit edge casing
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = trackWidthPx + 2.4;
      ctx.stroke();

      // Dark asphalt surface
      ctx.strokeStyle = '#151922';
      ctx.lineWidth = trackWidthPx;
      ctx.stroke();

      // Subtle inner asphalt crown highlight
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.018)';
      ctx.lineWidth = trackWidthPx * 0.68;
      ctx.stroke();

      // 2. Reference Lap (A) dashed white racing line (arc-length anchored so dashes never swim)
      ctx.save();
      const dashPx = Math.max(4, pxPerMetre * 0.85);
      const dashPeriod = dashPx * 2;
      ctx.setLineDash([dashPx, dashPx]);
      ctx.strokeStyle = 'rgba(226, 248, 255, 0.55)';
      ctx.lineWidth = Math.max(1.5, pxPerMetre * 0.16);
      ctx.lineCap = 'butt';

      let idx = 0;
      while (idx < refSegs.length) {
        if (refMask[idx] === 0) {
          idx++;
          continue;
        }
        const runStart = idx;
        ctx.lineDashOffset = -((refSegs[runStart].cumLenM * pxPerMetre) % dashPeriod);
        ctx.beginPath();
        const first = refSegs[runStart];
        const [sx0, sy0] = toScreen(first.p1x, first.p1z);
        ctx.moveTo(sx0, sy0);

        while (idx < refSegs.length && refMask[idx] !== 0) {
          const s = refSegs[idx];
          const [sc1x, sc1y] = toScreen(s.c1x, s.c1z);
          const [sc2x, sc2y] = toScreen(s.c2x, s.c2z);
          const [sp2x, sp2y] = toScreen(s.p2x, s.p2z);
          ctx.bezierCurveTo(sc1x, sc1y, sc2x, sc2y, sp2x, sp2y);
          idx++;
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Compare Lap (B) smooth input-colored racing line (batched by color zone)
    if (cfg.comparing && cfg.cmpSpline) {
      const cmpSegs = cfg.cmpSpline.segments;
      if (cmpVisMaskRef.current.length !== cmpSegs.length) {
        cmpVisMaskRef.current = new Uint8Array(cmpSegs.length);
      }
      const cmpMask = cmpVisMaskRef.current;
      if (markVisibleSegments(cfg.cmpSpline, camX, camZ, viewRadiusM, cmpMask)) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(2.2, pxPerMetre * 0.24);

        let idx = 0;
        while (idx < cmpSegs.length) {
          if (cmpMask[idx] === 0) {
            idx++;
            continue;
          }
          const zone = cmpSegs[idx].inputZone;
          ctx.strokeStyle = INPUT_ZONE_COLORS[zone];
          ctx.beginPath();
          const first = cmpSegs[idx];
          const [sx0, sy0] = toScreen(first.p1x, first.p1z);
          ctx.moveTo(sx0, sy0);

          while (idx < cmpSegs.length && cmpMask[idx] !== 0 && cmpSegs[idx].inputZone === zone) {
            const s = cmpSegs[idx];
            const [sc1x, sc1y] = toScreen(s.c1x, s.c1z);
            const [sc2x, sc2y] = toScreen(s.c2x, s.c2z);
            const [sp2x, sp2y] = toScreen(s.p2x, s.p2z);
            ctx.bezierCurveTo(sc1x, sc1y, sc2x, sc2y, sp2x, sp2y);
            idx++;
          }
          ctx.stroke();
        }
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
    return snap;
  }, [evaluateFrameState, updateDomCursors]);

  // Measure viewport once and track container resizes without forcing layout reflow inside RAF.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || !canRender) return;

    const updateSize = () => {
      const cssW = el.clientWidth || 780;
      const cssH = el.clientHeight || 480;
      const nativeDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      let scale = Math.min(2, Math.max(2, nativeDpr));
      if (cssW * cssH * scale * scale > MAX_CANVAS_BACKING_PIXELS) {
        scale = Math.max(1, Math.sqrt(MAX_CANVAS_BACKING_PIXELS / Math.max(1, cssW * cssH)));
      }
      canvasSizeRef.current = { cssW, cssH, scale };
      drawFrame(0);
    };

    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, [canRender, drawFrame]);

  // Reset playback cleanly when the compared laps or requested starting corner change.
  useEffect(() => {
    const targetCorner =
      initialCornerIndex != null
        ? corners.find((c) => c.index === initialCornerIndex) ?? corners[0]
        : corners[0];
    const startProg = targetCorner
      ? configRef.current.syncMode === 'time'
        ? Math.max(0, Math.min(0.99, targetCorner.jumpTimeS / maxTimeS))
        : targetCorner.jumpD
      : 0.02;
    progressRef.current = startProg;
    camRotInitRef.current = false;
    const snap = drawFrame(0);
    setHud(snap);
  }, [refLap.lapNumber, cmpLap?.lapNumber, initialCornerIndex, corners, maxTimeS, drawFrame]);

  useEffect(()=>{
    if(!seek || !canRender) return;
    const cfg=configRef.current;
    const sample=interpolateSample(cfg.refSamples,seek.d);
    if (!sample) return;
    setPlaying(false);
    progressRef.current = cfg.syncMode==='dist'?seek.d:Math.min(1,Math.max(0,sample.t/cfg.maxTimeS));
    camRotInitRef.current=false;
    setHud(drawFrame(0));
  },[seek,canRender,drawFrame]);

  // Repaint immediately when camera mode or sync mode changes (snap camera heading cleanly).
  useEffect(() => {
    if (!canRender) return;
    camRotInitRef.current = false;
    const snap = drawFrame(0);
    setHud(snap);
  }, [canRender, headingUp, syncMode, comparing, drawFrame]);

  // Repaint immediately on zoom change (even while paused) without resetting camera smoothing.
  useEffect(() => {
    if (!canRender) return;
    drawFrame(0);
  }, [canRender, viewSpanM, drawFrame]);

  // Native refresh-rate (60/120/144fps) canvas playback loop decoupled from React re-renders.
  useEffect(() => {
    if (!playing || !canRender) {
      if (canRender) {
        setHud(drawFrame(0));
      }
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();
    let lastHudSyncTs = lastTs;

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      const cfg = configRef.current;
      if (!isScrubbingRef.current && dt > 0) {
        const prev = progressRef.current;
        const deltaProg = (dt * cfg.speedMul) / cfg.maxTimeS;
        const next = (prev + deltaProg) % 1;
        if (next < prev - 0.5 && !cfg.refSpline?.isClosed) {
          camRotInitRef.current = false;
        }
        progressRef.current = next;
      }

      const snap = drawFrame(dt);

      if (now - lastHudSyncTs >= HUD_SYNC_INTERVAL_MS) {
        lastHudSyncTs = now;
        setHud(snap);
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [playing, canRender, drawFrame]);

  const { poseA, poseB, deltaS, gapMetres } = hud;

  useEffect(()=>{
    if(poseA) onDistance?.(poseA.sample.d);
  },[poseA,onDistance]);

  const activeCorner = useMemo(() => {
    const d = poseA?.sample.d ?? hud.progress;
    return corners.find((c) => d >= c.jumpD && d <= c.endD) ?? null;
  }, [corners, poseA, hud.progress]);

  const jumpToCorner = useCallback(
    (c: CornerSegment) => {
      const nextProg =
        syncMode === 'time' ? Math.max(0, Math.min(0.99, c.jumpTimeS / maxTimeS)) : c.jumpD;
      progressRef.current = nextProg;
      camRotInitRef.current = false;
      const snap = drawFrame(0);
      setHud(snap);
    },
    [syncMode, maxTimeS, drawFrame],
  );

  if (!canRender) {
    return (
      <div className="card" style={{ padding: 28, textAlign: 'center' }}>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>
          {t('replay.unavailableTitle')}
        </div>
        <div style={{ fontSize: 13, color: 'var(--tx-2)' }}>
          {t('replay.unavailableDesc')}
        </div>
      </div>
    );
  }

  const miniCursor = poseA ? interpolateTrackPoint(miniPoints, poseA.sample.d) : null;

  return (
    <div
      className="card replay-player"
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
      <div
        className="replay-stage"
        ref={viewportRef}
        style={{ position: 'relative', height: 480, width: '100%', overflow: 'hidden' }}
      >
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
        <div className="replay-mini"
          style={{
            position: 'absolute',
            top: 12,
            right: 12,
            width: 158,
            background: 'rgba(9, 12, 18, 0.94)',
            border: '1px solid var(--line-2)',
            borderRadius: 10,
            padding: '8px 8px 6px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--tx-1)' }}>
              {activeCorner
                ? t('replay.cornerLabel', { index: activeCorner.index })
                : t('replay.circuitLabel')}
            </span>
            <span className="mono" style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--tx-2)' }}>
              {t('replay.zonesCount', { count: corners.length })}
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
                    {places?.[c.index-1]?.turn ?? c.index}
                  </text>
                </g>
              );
            })}
            {/* Live car dot (updated directly in RAF for 60/120fps smoothness) */}
            {miniCursor && (
              <circle
                ref={miniDotRef}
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
            <div className="replay-sectors"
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
                    <span style={{ fontWeight: 700, minWidth: 22 }}>T{places?.[c.index-1]?.turn ?? c.index}{places?.[c.index-1] && ' · '+places[c.index-1]?.name}</span>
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
            background: 'rgba(9, 12, 18, 0.92)',
            border: '1px solid var(--line-2)',
          }}
        >
          <span className="mono" style={{ fontSize: 11, color: 'var(--tx-2)' }}>
            {t('replay.zoom')}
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
            {playing ? t('replay.pause') : t('replay.play')}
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
                  {t('replay.delta')}{' '}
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
            {headingUp ? t('replay.headingUp') : t('replay.northUp')}
          </button>

          <div style={{ display: 'flex', gap: 4 }}>
            {(['time', 'dist'] as const).map((m) => (
              <button
                key={m}
                className="chip"
                onClick={() => {
                  if(poseA) progressRef.current = m==='dist'?poseA.sample.d:poseA.sample.t/maxTimeS;
                  setSyncMode(m);
                }}
                style={{
                  cursor: 'pointer',
                  background: syncMode === m ? '#2ee6a0' : 'var(--bg-3)',
                  color: syncMode === m ? '#04141a' : 'var(--tx-2)',
                  fontWeight: 700,
                }}
              >
                {m === 'time' ? t('replay.syncTime') : t('replay.syncDist')}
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
                title={t('replay.jumpCorner', { index: c.index })}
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
            aria-label={t("analysis.tab.replay")}
            ref={scrubberRef}
            type="range"
            min={0}
            max={1000}
            defaultValue={Math.round(initialProg * 1000)}
            onPointerDown={() => {
              isScrubbingRef.current = true;
            }}
            onPointerUp={() => {
              isScrubbingRef.current = false;
            }}
            onPointerCancel={() => {
              isScrubbingRef.current = false;
            }}
            onChange={(e) => {
              const p = +e.target.value / 1000;
              progressRef.current = p;
              camRotInitRef.current = false;
              const snap = drawFrame(0);
              setHud(snap);
            }}
            style={{ width: '100%', accentColor: '#ff3b46' }}
          />
        </div>
      </div>
    </div>
  );
}
