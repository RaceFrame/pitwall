/**
 * PITWALL overlay window content.
 *
 * Rendered in the SEPARATE transparent Tauri window (`?overlay=1`) that floats
 * over the game — not inside the control app. It shows only the widgets at
 * their layout positions on a fully transparent background (no app chrome, no
 * track backdrop), so the game shows through. The window itself is borderless,
 * always-on-top and click-through (configured in Rust); F8 toggles its
 * visibility.
 *
 * When the overlay is armed while the driver is still in the sim's menu/garage
 * (no live telemetry frames arriving for >2.5s), a compact **Pre-Race Briefing**
 * HUD floats cleanly near the top of the screen confirming that PITWALL is
 * armed and displaying the recommended starting fuel load. The instant live
 * frames begin flowing on track, the briefing vanishes and the race widgets
 * take over.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTelemetryStore } from '../store/telemetry';
import { OverlayScene, DEFAULT_LAYOUT, type Layout } from './editor';
import {
  calculateFuelStrategy,
  loadFuelConfig,
  type FuelStrategyConfig,
  type FuelStrategyResult,
} from './fuelStrategy';

/** Design reference dimensions the layout percentages were authored against. */
const REF_W = 1920;
const REF_H = 1080;
/** Frames older than this mean the driver is in the sim menu/garage. */
const STALE_FRAME_MS = 2_500;

/** Parse `layout` / `active` from the overlay window's URL query. */
function readParams(): { layout: Layout; active: string[] } {
  const sp = new URLSearchParams(window.location.search);
  let layout: Layout = DEFAULT_LAYOUT;
  const rawLayout = sp.get('layout');
  if (rawLayout) {
    try {
      layout = JSON.parse(rawLayout) as Layout;
    } catch {
      layout = DEFAULT_LAYOUT;
    }
  }
  // An empty `active` param means "no widgets enabled" — don't fall back to
  // the full catalog (widgets are opt-in, RaceLab-style).
  const rawActive = sp.get('active') ?? '';
  const active = rawActive.split(',').filter(Boolean);
  return { layout, active };
}

export function OverlayWindow() {
  const [{ layout, active }, setParams] = useState(readParams);
  const [preRace, setPreRace] = useState<{ cfg: FuelStrategyConfig; result: FuelStrategyResult }>(() => {
    const cfg = loadFuelConfig();
    return { cfg, result: calculateFuelStrategy(cfg) };
  });
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  const source = useTelemetryStore((s) => s.source);
  const [isDriving, setIsDriving] = useState(() => {
    const { connected, lastFrameAt } = useTelemetryStore.getState();
    return connected && lastFrameAt > 0 && Date.now() - lastFrameAt < STALE_FRAME_MS;
  });

  // Track driving vs garage state without subscribing React to the 60 Hz
  // `lastFrameAt` updates (which would re-render the whole overlay 60×/s).
  useEffect(() => {
    const compute = () => {
      const { connected, lastFrameAt } = useTelemetryStore.getState();
      return connected && lastFrameAt > 0 && Date.now() - lastFrameAt < STALE_FRAME_MS;
    };
    let current = compute();
    setIsDriving(current);

    const sync = () => {
      const next = compute();
      if (next !== current) {
        current = next;
        setIsDriving(next);
      }
    };

    // Flip immediately on the first live frame or source disconnect, zero re-renders while steady.
    const unsub = useTelemetryStore.subscribe(sync);
    // Poll at 1 Hz only to detect returning to the garage after STALE_FRAME_MS.
    const id = window.setInterval(sync, 1_000);
    return () => {
      unsub();
      window.clearInterval(id);
    };
  }, []);

  // Pick up live layout/active & pre-race fuel edits pushed by the control window.
  useEffect(() => {
    let unLayout: (() => void) | undefined;
    let unPreRace: (() => void) | undefined;
    import('@tauri-apps/api/event')
      .then(async ({ listen }) => {
        unLayout = await listen<{ layout: Layout; active: string[] }>('overlay:layout', (e) =>
          setParams(e.payload),
        );
        unPreRace = await listen<{ cfg: FuelStrategyConfig; result: FuelStrategyResult }>(
          'overlay:prerace',
          (e) => setPreRace(e.payload),
        );
      })
      .catch(() => undefined);
    return () => {
      unLayout?.();
      unPreRace?.();
    };
  }, []);

  // The page background must be transparent (the shared theme paints it dark).
  useEffect(() => {
    const html = document.documentElement;
    const { body } = document;
    const prev = { htmlBg: html.style.background, bodyBg: body.style.background };
    html.style.background = 'transparent';
    body.style.background = 'transparent';
    return () => {
      html.style.background = prev.htmlBg;
      body.style.background = prev.bodyBg;
    };
  }, []);

  useEffect(() => {
    const measure = () => {
      if (ref.current) {
        // Fit-within 16:9 reference so ultrawide (21:9 / 32:9) monitors don't blow up widget size.
        setScale(Math.min(ref.current.clientWidth / REF_W, ref.current.clientHeight / REF_H));
      }
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const raceLabel = useMemo(() => {
    const { cfg } = preRace;
    if (cfg.mode === 'laps') return `${cfg.raceLaps} laps`;
    return cfg.raceMinutes >= 120
      ? `${(cfg.raceMinutes / 60).toFixed(cfg.raceMinutes % 60 === 0 ? 0 : 1)}h race`
      : `${cfg.raceMinutes}m race`;
  }, [preRace]);

  return (
    <div
      ref={ref}
      style={{ position: 'fixed', inset: 0, background: 'transparent', overflow: 'hidden' }}
    >
      {isDriving ? (
        <OverlayScene layout={layout} active={active} scale={scale} editable={false} />
      ) : (
        <div
          style={{
            position: 'absolute',
            top: 22,
            left: '50%',
            transform: `translateX(-50%) scale(${Math.max(0.75, scale)})`,
            transformOrigin: 'top center',
            background: 'rgba(8, 11, 16, 0.88)',
            border: '1px solid rgba(0, 229, 255, 0.35)',
            borderRadius: 14,
            padding: '12px 18px',
            boxShadow: '0 14px 38px rgba(0, 0, 0, 0.55)',
            display: 'flex',
            alignItems: 'center',
            gap: 18,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="dot live" />
              <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.15em', color: 'var(--accent)' }}>
                PITWALL READY
              </span>
              <span className="mono" style={{ fontSize: 10.5, color: 'var(--tx-2)' }}>
                {source.toUpperCase()} · WAITING FOR TRACK · F8 HIDE
              </span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--tx-1)', marginTop: 4 }}>
              {preRace.cfg.baselineLabel} · {raceLabel} (~{preRace.result.estimatedLaps} laps) ·{' '}
              <span className="mono">{preRace.cfg.fuelPerLapL.toFixed(2)} L/lap</span>
              {preRace.result.limitingFactor === 'virtualEnergy' && (
                <span className="mono" style={{ color: '#f5b700', marginLeft: 8 }}>
                  VE limit: {preRace.result.stintLapsByVe} laps/stint
                </span>
              )}
            </div>
          </div>

          <div
            style={{
              borderLeft: '1px solid rgba(255,255,255,0.12)',
              paddingLeft: 16,
              textAlign: 'right',
            }}
          >
            <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.14em', color: 'var(--tx-2)' }}>
              LOAD FUEL
            </div>
            <div className="mono" style={{ fontSize: 24, fontWeight: 800, color: 'var(--tx-0)', lineHeight: 1.05 }}>
              {preRace.result.startingFuelL.toFixed(1)}
              <span style={{ fontSize: 12, color: 'var(--accent)', marginLeft: 3 }}>L</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
