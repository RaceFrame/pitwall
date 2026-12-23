/* ============================================================
   PITWALL — Pro Esports Inputs + Gear/RPM + Ghost Look-Ahead HUD.
   Renders a 60fps HTML5 canvas pedal trace (throttle, brake,
   clutch, ABS/TC intervention highlights, and upcoming Ghost
   Reference look-ahead), flanked by RPM shift lights, gear/speed,
   a live rotating GT/LMH steering wheel, and vertical pedal bars.
   ============================================================ */
import { useEffect, useRef } from 'react';
import { useT } from './i18n';
import { WidgetFrame } from './WidgetFrame';
import { useTelemetry, useTelemetryFeed } from './telemetry';
import { sampleReferenceWindow, useOptionalReferenceLap } from './referenceLap';

interface TracePoint {
  t: number;
  thr: number;
  brk: number;
  clt: number;
  abs: boolean;
  tc: boolean;
}

/** Visible live history window (ms) to the left of the NOW line. */
const TRACE_WINDOW_MS = 2400;
const NOW_RATIO = 0.72; // 72% live history on left, 28% Ghost look-ahead on right
const LED_COUNT = 12;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function formatGear(g: number): string {
  if (g < 0) return 'R';
  if (g === 0) return 'N';
  return String(g);
}

function SteeringWheelIcon({ deg }: { deg: number }) {
  const clamped = Math.max(-540, Math.min(540, deg));
  return (
    <svg
      width={34}
      height={34}
      viewBox="0 0 36 36"
      style={{
        display: 'block',
        transform: `rotate(${clamped.toFixed(1)}deg)`,
        transformOrigin: '50% 50%',
      }}
    >
      {/* Outer GT3/LMH rim */}
      <circle cx="18" cy="18" r="14" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="3.2" />
      {/* Center 12-o'clock top band */}
      <path d="M14.5,4.4 A14,14 0 0 1 21.5,4.4" fill="none" stroke="var(--accent)" strokeWidth="3.6" strokeLinecap="round" />
      {/* Spokes */}
      <line x1="6" y1="18" x2="30" y2="18" stroke="rgba(255,255,255,0.25)" strokeWidth="2.4" strokeLinecap="round" />
      <line x1="18" y1="18" x2="18" y2="30" stroke="rgba(255,255,255,0.2)" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="18" cy="18" r="3.4" fill="#131823" stroke="rgba(255,255,255,0.35)" strokeWidth="1.2" />
    </svg>
  );
}

function VerticalBar({
  label,
  value,
  color,
  alert,
}: {
  label: string;
  value: number;
  color: string;
  alert?: boolean;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 24, gap: 3 }}>
      <span
        className="mono"
        style={{
          fontSize: 10.5,
          fontWeight: 800,
          color: alert ? color : 'var(--tx-0)',
          lineHeight: 1,
        }}
      >
        {pct}
      </span>
      <div
        style={{
          width: 12,
          height: 54,
          borderRadius: 3,
          background: 'rgba(255,255,255,0.08)',
          border: `1px solid ${alert ? color : 'rgba(255,255,255,0.10)'}`,
          boxShadow: alert ? `0 0 8px ${color}` : 'none',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: '100%',
            transform: `scaleY(${clamp01(value)})`,
            transformOrigin: 'bottom',
            background: color,
            borderRadius: 2,
          }}
        />
      </div>
      <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--tx-1)' }}>
        {label}
      </span>
    </div>
  );
}

export interface InputsWidgetProps {
  compact?: boolean;
  showGhost?: boolean;
}

export function InputsWidget({ compact = false, showGhost = true }: InputsWidgetProps = {}) {
  const { t } = useT();
  // Surrounding gauges (RPM LEDs, gear, bars, steering wheel) refresh on display frames;
  // the pedal trace canvas reads every incoming sample directly on rAF at native refresh.
  const tel = useTelemetry(60);
  const feed = useTelemetryFeed();
  const refLap = useOptionalReferenceLap();
  const hasGhost = Boolean(showGhost && refLap && refLap.kind !== 'ai' && refLap.kind !== 'optimal' && refLap.samples.length > 10);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peakRpmRef = useRef<number>(8500);
  const ghostStateRef = useRef({ hasGhost, refLap });
  ghostStateRef.current = { hasGhost, refLap };

  if (tel.rpmMax && tel.rpmMax > 3000) {
    peakRpmRef.current = tel.rpmMax;
  } else if (tel.rpm > peakRpmRef.current) {
    peakRpmRef.current = tel.rpm * 1.04;
  }

  // Subscribe directly to the raw 60 Hz feed and paint on rAF with time-based
  // scrolling so the trace stays vsync-smooth at 60/120/144 Hz with zero React churn.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))) return;
    let rawCtx: CanvasRenderingContext2D | null = null;
    try {
      rawCtx = canvas.getContext('2d');
    } catch {
      return;
    }
    if (!rawCtx) return;
    const ctx: CanvasRenderingContext2D = rawCtx;

    const init = feed.get();
    const now0 = performance.now();
    let samples: TracePoint[] = [
      {
        t: now0,
        thr: clamp01(init.throttle),
        brk: clamp01(init.brake),
        clt: clamp01(init.clutch ?? 0),
        abs: init.absActive,
        tc: init.tcActive,
      },
    ];
    let head = 0;

    const unsub = feed.subscribe((s) => {
      const t = performance.now();
      const last = samples[samples.length - 1];
      // Reset history cleanly after tab sleep / long pause.
      if (last && t - last.t > TRACE_WINDOW_MS) {
        samples = [];
        head = 0;
      }
      samples.push({
        t,
        thr: clamp01(s.throttle),
        brk: clamp01(s.brake),
        clt: clamp01(s.clutch ?? 0),
        abs: s.absActive,
        tc: s.tcActive,
      });
    });

    const cssH = compact ? 58 : 74;
    const padY = 4;
    const usableH = cssH - padY * 2;
    const yOf = (v: number) => padY + (1 - clamp01(v)) * usableH;

    let backingW = 0;
    let backingH = 0;
    let dprUsed = 0;
    let thrGrad: CanvasGradient | null = null;
    let brkGrad: CanvasGradient | null = null;
    let rafId = 0;
    let ghostLap: typeof refLap = null;
    let ghostPhase = NaN;
    let ghostPts: ReturnType<typeof sampleReferenceWindow> = [];

    const drawBatchedStroke = (
      xOf: (t: number) => number,
      nowX: number,
      latestVal: number,
      latestActive: boolean,
      getVal: (p: TracePoint) => number,
      getActive: (p: TracePoint) => boolean,
      normalColor: string,
      activeColor: string,
      normalWidth: number,
      activeWidth: number,
    ) => {
      const len = samples.length;
      if (len - head < 1) return;

      let prevX = xOf(samples[head].t);
      let prevY = yOf(getVal(samples[head]));
      let curActive = head + 1 < len ? getActive(samples[head + 1]) : latestActive;

      const beginRun = (active: boolean, x0: number, y0: number) => {
        ctx.strokeStyle = active ? activeColor : normalColor;
        ctx.lineWidth = active ? activeWidth : normalWidth;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
      };

      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      beginRun(curActive, prevX, prevY);

      for (let i = head + 1; i < len; i++) {
        const pt = samples[i];
        const x = xOf(pt.t);
        const y = yOf(getVal(pt));
        const active = getActive(pt);
        if (active !== curActive) {
          ctx.stroke();
          curActive = active;
          beginRun(curActive, prevX, prevY);
        }
        ctx.lineTo(x, y);
        prevX = x;
        prevY = y;
      }

      const endY = yOf(latestVal);
      if (latestActive !== curActive) {
        ctx.stroke();
        beginRun(latestActive, prevX, prevY);
      }
      ctx.lineTo(nowX, endY);
      ctx.stroke();
    };

    const draw = () => {
      const now = performance.now();
      const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
      const cssW = canvas.clientWidth || (compact ? 170 : 212);
      const targetW = Math.max(1, Math.round(cssW * dpr));
      const targetH = Math.max(1, Math.round(cssH * dpr));

      if (targetW !== backingW || targetH !== backingH || dpr !== dprUsed) {
        backingW = targetW;
        backingH = targetH;
        dprUsed = dpr;
        canvas.width = targetW;
        canvas.height = targetH;
        thrGrad = ctx.createLinearGradient(0, padY, 0, cssH);
        thrGrad.addColorStop(0, 'rgba(46, 230, 160, 0.28)');
        thrGrad.addColorStop(1, 'rgba(46, 230, 160, 0.02)');
        brkGrad = ctx.createLinearGradient(0, padY, 0, cssH);
        brkGrad.addColorStop(0, 'rgba(255, 59, 70, 0.30)');
        brkGrad.addColorStop(1, 'rgba(255, 59, 70, 0.02)');
      }

      // Retain one point just past the left edge so lines scroll in cleanly at x = 0.
      const cutoff = now - TRACE_WINDOW_MS;
      while (head + 1 < samples.length && samples[head + 1].t < cutoff) {
        head += 1;
      }
      if (head > 128) {
        samples = samples.slice(head);
        head = 0;
      }

      const latest = feed.get();
      const latestThr = clamp01(latest.throttle);
      const latestBrk = clamp01(latest.brake);
      const latestClt = clamp01(latest.clutch ?? 0);
      const { hasGhost: ghostOn, refLap: activeRefLap } = ghostStateRef.current;
      const nowX = ghostOn ? cssW * NOW_RATIO : cssW;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      // Subtle horizontal gridlines
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const g of [0.25, 0.5, 0.75]) {
        const gy = Math.round(padY + g * usableH) + 0.5;
        ctx.moveTo(0, gy);
        ctx.lineTo(cssW, gy);
      }
      ctx.stroke();

      // Look-ahead zone tint (upcoming ghost window on the right)
      if (ghostOn && activeRefLap) {
        ctx.fillStyle = 'rgba(0, 229, 255, 0.035)';
        ctx.fillRect(nowX, 0, cssW - nowX, cssH);

        const refLapMs = activeRefLap.lapTimeMs > 10_000 ? activeRefLap.lapTimeMs : 90_000;
        const lookBackPct = Math.max(0.01, Math.min(0.15, TRACE_WINDOW_MS / refLapMs));
        const lookAheadPct = lookBackPct * ((1 - NOW_RATIO) / NOW_RATIO);
        if (ghostLap !== activeRefLap || ghostPhase !== latest.lapPhase) {
          ghostLap = activeRefLap;
          ghostPhase = latest.lapPhase;
          ghostPts = sampleReferenceWindow(activeRefLap.samples, ghostPhase, lookBackPct, lookAheadPct, 64);
        }
        if (ghostPts.length > 1) {
          // Dashed ghost throttle
          ctx.save();
          ctx.setLineDash([4, 3]);
          ctx.lineWidth = 1.4;
          ctx.strokeStyle = 'rgba(46, 230, 160, 0.42)';
          ctx.beginPath();
          for (let idx = 0; idx < ghostPts.length; idx++) {
            const p = ghostPts[idx];
            const x = p.u * cssW;
            const y = yOf(p.thr);
            if (idx === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();

          // Dashed ghost brake (stronger visibility so braking points jump out)
          ctx.strokeStyle = 'rgba(255, 59, 70, 0.55)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          for (let idx = 0; idx < ghostPts.length; idx++) {
            const p = ghostPts[idx];
            const x = p.u * cssW;
            const y = yOf(p.brk);
            if (idx === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
          ctx.restore();
        }

        // Vertical "NOW" laser line
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(Math.round(nowX) + 0.5, 0);
        ctx.lineTo(Math.round(nowX) + 0.5, cssH);
        ctx.stroke();
      }

      // Live history curves (0..nowX), clipped cleanly to the live side
      if (samples.length - head > 0) {
        const xOf = (t: number) => nowX * (1 - (now - t) / TRACE_WINDOW_MS);
        const startX = xOf(samples[head].t);

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, nowX, cssH);
        ctx.clip();

        // Throttle area fill
        if (thrGrad) {
          ctx.fillStyle = thrGrad;
          ctx.beginPath();
          for (let i = head; i < samples.length; i++) {
            const pt = samples[i];
            const x = xOf(pt.t);
            const y = yOf(pt.thr);
            if (i === head) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.lineTo(nowX, yOf(latestThr));
          ctx.lineTo(nowX, cssH - padY);
          ctx.lineTo(startX, cssH - padY);
          ctx.closePath();
          ctx.fill();
        }

        // Brake area fill
        if (brkGrad) {
          ctx.fillStyle = brkGrad;
          ctx.beginPath();
          for (let i = head; i < samples.length; i++) {
            const pt = samples[i];
            const x = xOf(pt.t);
            const y = yOf(pt.brk);
            if (i === head) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.lineTo(nowX, yOf(latestBrk));
          ctx.lineTo(nowX, cssH - padY);
          ctx.lineTo(startX, cssH - padY);
          ctx.closePath();
          ctx.fill();
        }

        // Clutch line (if pressed at any point in window)
        let hasClutch = latestClt > 0.02;
        if (!hasClutch) {
          for (let i = head; i < samples.length; i++) {
            if (samples[i].clt > 0.02) {
              hasClutch = true;
              break;
            }
          }
        }
        if (hasClutch) {
          ctx.strokeStyle = 'rgba(245, 183, 0, 0.85)';
          ctx.lineWidth = 1.4;
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.beginPath();
          for (let i = head; i < samples.length; i++) {
            const pt = samples[i];
            const x = xOf(pt.t);
            const y = yOf(pt.clt);
            if (i === head) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.lineTo(nowX, yOf(latestClt));
          ctx.stroke();
        }

        // Throttle stroke (highlights amber during TC intervention)
        drawBatchedStroke(
          xOf,
          nowX,
          latestThr,
          latest.tcActive,
          (p) => p.thr,
          (p) => p.tc,
          '#2ee6a0',
          '#ffb020',
          2.4,
          3.0,
        );

        // Brake stroke (pulses brighter/thicker during ABS intervention)
        drawBatchedStroke(
          xOf,
          nowX,
          latestBrk,
          latest.absActive,
          (p) => p.brk,
          (p) => p.abs,
          '#ff3b46',
          '#ff7b82',
          2.4,
          3.2,
        );

        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    if (typeof requestAnimationFrame !== 'undefined') {
      rafId = requestAnimationFrame(draw);
    }

    return () => {
      unsub();
      if (rafId && typeof cancelAnimationFrame !== 'undefined') {
        cancelAnimationFrame(rafId);
      }
    };
  }, [feed, compact]);

  const rpmMax = Math.max(4000, tel.rpmMax && tel.rpmMax > 3000 ? tel.rpmMax : peakRpmRef.current);
  const rpmPct = Math.max(0, Math.min(1, tel.rpm / rpmMax));
  const litLeds = Math.round(Math.max(0, (rpmPct - 0.55) / 0.42) * LED_COUNT);
  const shiftFlash = rpmPct >= 0.96;

  const steerDeg =
    tel.steerDeg != null && Number.isFinite(tel.steerDeg) ? tel.steerDeg : tel.steer * 135;

  return (
    <WidgetFrame
      title={t('widget.inputs.title')}
      accentWord={t('widget.inputs.accent')}
      tag={
        tel.speedLimiterActive
          ? 'PIT'
          : tel.absActive
            ? 'ABS'
            : tel.tcActive
              ? 'TC'
              : hasGhost
                ? t('widget.inputs.ghost')
                : `G${formatGear(tel.gear)}`
      }
    >
      {/* 12-LED RPM Shift Light Bar */}
      <div style={{ display: 'flex', gap: 3, marginBottom: 7 }}>
        {Array.from({ length: LED_COUNT }).map((_, i) => {
          const on = i < litLeds;
          const color = shiftFlash
            ? '#00e5ff'
            : i < 4
              ? '#2ee6a0'
              : i < 8
                ? '#ffb020'
                : '#ff3b46';
          return (
            <div
              key={i}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 2,
                background: on ? color : 'rgba(255,255,255,0.08)',
                boxShadow: on ? `0 0 6px ${color}` : 'none',
              }}
            />
          );
        })}
      </div>

      {/* Main horizontal motorsport bar: [Gear+Speed] [60fps Canvas+Ghost] [C/B/T] [Wheel] */}
      <div style={{ display: 'flex', alignItems: 'center', gap: compact ? 8 : 10 }}>
        {/* Gear + Speed */}
        <div
          style={{
            width: compact ? 46 : 54,
            flex: `0 0 ${compact ? 46 : 54}px`,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(255,255,255,0.035)',
            border: `1px solid ${shiftFlash ? 'var(--accent)' : 'rgba(255,255,255,0.07)'}`,
            borderRadius: 7,
            padding: '5px 4px',
          }}
        >
          <div
            className="mono"
            style={{
              fontSize: compact ? 24 : 28,
              fontWeight: 900,
              lineHeight: 0.95,
              color: shiftFlash ? 'var(--accent)' : 'var(--tx-0)',
            }}
          >
            {formatGear(tel.gear)}
          </div>
          <div
            className="mono"
            style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx-1)', marginTop: 4, lineHeight: 1 }}
          >
            {Math.round(tel.speed)}
          </div>
          <div style={{ fontSize: 8, letterSpacing: '0.1em', color: 'var(--tx-2)', marginTop: 1 }}>
            KM/H
          </div>
        </div>

        {/* 60fps Canvas Trace + Ghost Look-Ahead */}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            background: 'rgba(0,0,0,0.28)',
            border: '1px solid rgba(255,255,255,0.06)',
            borderRadius: 7,
            overflow: 'hidden',
            position: 'relative',
          }}
        >
          <canvas
            ref={canvasRef}
            style={{ display: 'block', width: '100%', height: compact ? 58 : 74 }}
          />
          {hasGhost && !compact && (
            <span
              className="mono"
              style={{
                position: 'absolute',
                right: 5,
                top: 3,
                fontSize: 8.5,
                letterSpacing: '0.08em',
                color: 'rgba(0, 229, 255, 0.78)',
                pointerEvents: 'none',
              }}
            >
              {refLap?.label ?? t('widget.inputs.ghost')} →
            </span>
          )}
        </div>

        {/* Live Vertical Pedal Bars */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {!compact && <VerticalBar label="C" value={tel.clutch ?? 0} color="#f5b700" />}
          <VerticalBar label="B" value={tel.brake} color="#ff3b46" alert={tel.absActive} />
          <VerticalBar label="T" value={tel.throttle} color="#2ee6a0" alert={tel.tcActive} />
        </div>

        {/* Live Rotating Steering Wheel */}
        {!compact && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
            <SteeringWheelIcon deg={steerDeg} />
            <span className="mono" style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--tx-1)' }}>
              {Math.round(steerDeg)}°
            </span>
          </div>
        )}
      </div>
    </WidgetFrame>
  );
}
