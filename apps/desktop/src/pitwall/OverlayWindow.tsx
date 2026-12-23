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
 * Adapts automatically to the live simulator lifecycle (`status` from Rust):
 * - `offline`: Compact standby pill (no stale car/fuel data).
 * - `menu`: Compact armed pill while browsing sim menus / lobby.
 * - `garage`: Full **Pit Garage Fuel Briefing** refreshed with the live car,
 *   track, tank level, and recommended starting fuel right while editing setup.
 * - `driving`: Briefing vanishes cleanly and the race HUD widgets take over.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatSessionTypeUpper,
  isLocale,
  setLocale,
  type Locale,
} from '@pitwall/core';
import type { RecordedSession, RecordedSessionSummary } from '@pitwall/analysis';
import type { SimSource } from '@pitwall/telemetry';
import { useT } from '@pitwall/ui';
import { useTelemetryStore } from '../store/telemetry';
import { OverlayScene, DEFAULT_LAYOUT, type Layout } from './editor';
import { SessionClock } from './SessionClock';
import {
  calculateFuelStrategy,
  loadFuelBaseline,
  deriveRaceLengthFromSession,
  formatLiveSessionLength,
  loadFuelConfig,
  type FuelStrategyConfig,
  type FuelStrategyResult,
} from './fuelStrategy';

/** Design reference dimensions the layout percentages were authored against. */
const REF_W = 1920;
const REF_H = 1080;
/** Frames older than this mean telemetry stopped flowing unexpectedly. */
const STALE_FRAME_MS = 3_000;

const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

const SIM_NAMES: Record<SimSource, string> = {
  lmu: 'Le Mans Ultimate',
  iracing: 'iRacing',
  acc: 'Assetto Corsa Competizione',
  mock: 'Demo Sim',
};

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

interface GarageCalibration {
  kind: 'exact' | 'track' | 'none';
  sourceCar?: string;
}

export function OverlayWindow() {
  const { locale, t } = useT();
  const [{ layout, active }, setParams] = useState(readParams);
  const [preRace, setPreRace] = useState<{ cfg: FuelStrategyConfig; result: FuelStrategyResult | null }>(() => {
    const cfg = loadFuelConfig();
    return { cfg, result: calculateFuelStrategy(cfg) };
  });
  const [calibration, setCalibration] = useState<GarageCalibration>({ kind: 'none' });
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  const simStatus = useTelemetryStore((s) => s.status);
  const source = useTelemetryStore((s) => s.statusSource ?? s.source);
  const session = useTelemetryStore((s) => s.session);
  const hasSessionClock = useTelemetryStore((s) => s.frame.sessionRemainingSec != null);
  const fuelLiters = useTelemetryStore((s) =>
    s.status === 'garage' ? s.frame.fuelLiters : 0,
  );
  const liveBurn = useTelemetryStore((s) =>
    s.status === 'garage' && s.session?.source === 'lmu' && s.frame.source === 'lmu'
      ? s.frame.fuelPerLapL : 0,
  );
  const [isDriving, setIsDriving] = useState(false);

  // Only re-render on transitions. A stopped stream produces no store updates,
  // so keep the one-second fallback from the live overlay.
  useEffect(() => {
    let current: boolean | undefined;
    const sync = () => {
      const { status, lastFrameAt } = useTelemetryStore.getState();
      const next = status === 'driving' && lastFrameAt > 0 && Date.now() - lastFrameAt < STALE_FRAME_MS;
      if (next !== current) {
        current = next;
        setIsDriving(next);
      }
    };
    sync();
    const unsubscribe = useTelemetryStore.subscribe(sync);
    const id = window.setInterval(sync, 1_000);
    return () => {
      unsubscribe();
      window.clearInterval(id);
    };
  }, []);

  // Automatically sync race duration / lap count from live Race sessions
  // (e.g. 30m LMU race) even when the Dashboard isn't open.
  useEffect(() => {
    const patch = deriveRaceLengthFromSession(session);
    if (!patch) return;
    setPreRace((prev) => {
      if (patch.mode === 'timed') {
        if (prev.cfg.mode === 'timed' && prev.cfg.raceMinutes === patch.raceMinutes) return prev;
        const nextCfg: FuelStrategyConfig = {
          ...prev.cfg,
          mode: 'timed',
          raceMinutes: patch.raceMinutes,
        };
        return { cfg: nextCfg, result: calculateFuelStrategy(nextCfg) };
      }
      if (prev.cfg.mode === 'laps' && prev.cfg.raceLaps === patch.raceLaps) return prev;
      const nextCfg: FuelStrategyConfig = {
        ...prev.cfg,
        mode: 'laps',
        raceLaps: patch.raceLaps,
      };
      return { cfg: nextCfg, result: calculateFuelStrategy(nextCfg) };
    });
  }, [session?.sessionType, session?.sessionDurationSec, session?.totalLaps]);

  // Automatically recalibrate fuel strategy directly inside the overlay whenever
  // the driver switches car or circuit in the sim (even if Dashboard isn't open).
  const inGarage = simStatus === 'garage';
  useEffect(() => {
    setCalibration({ kind: 'none' });
    if (!isTauri() || !session || !inGarage) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const list = await invoke<RecordedSessionSummary[]>('list_sessions');
        if (cancelled) return;
        const {match,base} = await loadFuelBaseline(list, session,
          id => invoke<RecordedSession>('load_session', { id }), () => cancelled);
        if (cancelled) return;

        if (!match) {
          setCalibration({ kind: 'none' });
          setPreRace((prev) => {
            const nextCfg: FuelStrategyConfig = {
              ...prev.cfg,
              tankCapacityL: session.fuelCapacityL
                ? Math.round(session.fuelCapacityL)
                : prev.cfg.tankCapacityL,
              baselineLabel: `${session.carName} · ${session.trackName}`,
            };
            return { cfg: nextCfg, result: calculateFuelStrategy(nextCfg) };
          });
          return;
        }

        if (!base) {
          setCalibration({ kind: 'none' });
          return;
        }

        setCalibration({
          kind: match.kind === 'exact' ? 'exact' : 'track',
          sourceCar: match.kind === 'track' ? match.summary.carName : undefined,
        });

        setPreRace((prev) => {
          const nextCfg: FuelStrategyConfig = {
            ...prev.cfg,
            lapTimeSec: base.lapTimeSec,
            fuelPerLapL: base.fuelPerLapL,
            vePerLapPct: base.vePerLapPct,
            tankCapacityL: session.fuelCapacityL
              ? Math.round(session.fuelCapacityL)
              : prev.cfg.tankCapacityL,
            baselineLabel: `${session.carName} · ${session.trackName}`,
          };
          return { cfg: nextCfg, result: calculateFuelStrategy(nextCfg) };
        });
      } catch {
        /* ignore if no local sessions recorded yet */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session?.source, session?.gameVersion, session?.carName, session?.trackName, session?.fuelCapacityL, inGarage]);

  // Pick up initial ?lang= query param and live layout/active/locale/pre-race
  // edits pushed by the control window.
  useEffect(() => {
    const langParam = new URLSearchParams(window.location.search).get('lang');
    if (isLocale(langParam)) {
      setLocale(langParam, { persist: false });
    }
    let unLayout: (() => void) | undefined;
    let unPreRace: (() => void) | undefined;
    let unLocale: (() => void) | undefined;
    import('@tauri-apps/api/event')
      .then(async ({ listen }) => {
        unLayout = await listen<{ layout: Layout; active: string[] }>('overlay:layout', (e) =>
          setParams(e.payload),
        );
        unPreRace = await listen<{ cfg: FuelStrategyConfig; result: FuelStrategyResult } | null>(
          'overlay:prerace',
          // Empty fields must hide the prediction without sending NaN as JSON null.
          (e) => setPreRace(previous => e.payload ?? { ...previous, result: null }),
        );
        unLocale = await listen<{ locale: Locale }>('overlay:locale', (e) => {
          if (isLocale(e.payload?.locale)) {
            setLocale(e.payload.locale, { persist: false });
          }
        });
      })
      .catch(() => undefined);
    return () => {
      unLayout?.();
      unPreRace?.();
      unLocale?.();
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

  const liveSessionLength = useMemo(
    () => hasSessionClock && !session?.totalLaps ? null : formatLiveSessionLength(session, locale),
    [hasSessionClock, session?.sessionType, session?.sessionDurationSec, session?.totalLaps, locale],
  );
  const hasLiveRaceLength = useMemo(
    () => deriveRaceLengthFromSession(session) !== null,
    [session?.sessionType, session?.sessionDurationSec, session?.totalLaps],
  );
  const useLiveBurn = calibration.kind !== 'exact' && liveBurn > 0.05 && liveBurn < 40;
  const burn = useLiveBurn ? liveBurn : calibration.kind !== 'none' && preRace.result
    ? preRace.cfg.fuelPerLapL : null;
  const hasCalibration = burn != null;
  // Only predict starting fuel when every input is genuinely known:
  // an active Race session with a real sim duration/lap count AND a real
  // fuel/lap calibration. Never display guessed defaults (e.g. "40m race").
  const showFuelPrediction =
    session?.sessionType === 'race' && hasLiveRaceLength && hasCalibration && !useLiveBurn;

  const tankRangeLaps =
    fuelLiters > 0.1 && burn != null && burn > 0.1
      ? Math.floor(fuelLiters / burn)
      : null;

  const raceLabel = useMemo(() => {
    const { cfg } = preRace;
    if (cfg.mode === 'laps') return t('overlay.raceLaps', { laps: cfg.raceLaps });
    return cfg.raceMinutes >= 120
      ? t('overlay.raceHours', {
          hours: (cfg.raceMinutes / 60).toFixed(cfg.raceMinutes % 60 === 0 ? 0 : 1),
        })
      : t('overlay.raceMins', { mins: cfg.raceMinutes });
  }, [preRace, t]);

  const tankDiff = fuelLiters - (preRace.result?.startingFuelL ?? 0);
  const tankStatusColor =
    fuelLiters <= 0.1
      ? 'var(--tx-2)'
      : Math.abs(tankDiff) <= 2.0
        ? 'var(--good)'
        : tankDiff < -2.0
          ? '#ff3b46'
          : '#f5b700';

  return (
    <div
      ref={ref}
      style={{ position: 'fixed', inset: 0, background: 'transparent', overflow: 'hidden' }}
    >
      {isDriving ? (
        <OverlayScene layout={layout} active={active} scale={scale} editable={false}>
          {active.length > 0 && !active.includes('delta') && <SessionClock floating />}
        </OverlayScene>
      ) : simStatus === 'garage' && session ? (
        /* ================= PIT GARAGE LIVE FUEL BRIEFING ================= */
        <div
          style={{
            position: 'absolute',
            top: 20,
            left: '50%',
            transform: `translateX(-50%) scale(${Math.max(0.75, scale)})`,
            transformOrigin: 'top center',
            background: 'rgba(8, 11, 16, 0.92)',
            border: '1px solid rgba(0, 229, 255, 0.42)',
            borderRadius: 14,
            padding: '11px 18px',
            boxShadow: '0 14px 38px rgba(0, 0, 0, 0.6)',
            display: 'flex',
            alignItems: 'center',
            gap: 18,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                className="dot live"
                style={{ background: 'var(--accent)', boxShadow: '0 0 8px var(--accent)' }}
              />
              <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.15em', color: 'var(--accent)' }}>
                {t('overlay.pitGarage')}
              </span>
              <span className="mono" style={{ fontSize: 10.5, color: 'var(--tx-2)' }}>
                {source.toUpperCase()} · {formatSessionTypeUpper(session.sessionType, locale)} · {t('overlay.f8Hide')}
              </span>
              <SessionClock />
            </div>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--tx-0)', marginTop: 4 }}>
              {session.carName}{' '}
              <span style={{ fontWeight: 400, color: 'var(--tx-1)' }}>· {session.trackName}</span>
            </div>
            {showFuelPrediction && preRace.result ? (
              <div className="mono" style={{ fontSize: 11, color: 'var(--tx-2)', marginTop: 3 }}>
                {raceLabel} ({t('overlay.lapsShort', { laps: preRace.result.estimatedLaps })}) ·{' '}
                <span style={{ color: 'var(--tx-1)' }}>
                  {t('overlay.perLapUnit', { fuel: preRace.cfg.fuelPerLapL.toFixed(2) })}
                </span>
                {preRace.result.limitingFactor === 'virtualEnergy' && (
                  <span style={{ color: '#f5b700', marginLeft: 8 }}>
                    {t('overlay.veLimit', { laps: preRace.result.stintLapsByVe ?? 0 })}
                  </span>
                )}
                {calibration.kind === 'track' && calibration.sourceCar && (
                  <span style={{ color: '#f5b700', marginLeft: 8 }}>
                    {t('overlay.estCar', { car: calibration.sourceCar })}
                  </span>
                )}
              </div>
            ) : (liveSessionLength || hasSessionClock || hasCalibration) && (
              <div className="mono" style={{ fontSize: 11, color: 'var(--tx-2)', marginTop: 3 }}>
                {liveSessionLength && (session.totalLaps ? liveSessionLength : t('overlay.totalDuration', { length: liveSessionLength }))}
                {liveSessionLength && hasCalibration && ' · '}
                {burn != null && (
                  <span style={{ color: 'var(--tx-1)' }}>
                    {t('overlay.perLapUnit', { fuel: burn.toFixed(2) })}
                    {useLiveBurn && ' · LMU'}
                  </span>
                )}
                {!useLiveBurn && calibration.kind === 'track' && calibration.sourceCar && (
                  <span style={{ color: '#f5b700', marginLeft: 8 }}>
                    {t('overlay.estCar', { car: calibration.sourceCar })}
                  </span>
                )}
                {!hasCalibration && (
                  <span style={{ color: '#f5b700', marginLeft: 8 }}>
                    {preRace.result ? t('overlay.driveToCalibrate') : t('common.unavailable')}
                  </span>
                )}
              </div>
            )}
          </div>

          {showFuelPrediction && preRace.result ? (
            <div
              style={{
                borderLeft: '1px solid rgba(255,255,255,0.12)',
                paddingLeft: 16,
                textAlign: 'right',
              }}
            >
              <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.14em', color: 'var(--tx-2)' }}>
                {t('overlay.loadFuel')}
              </div>
              <div className="mono" style={{ fontSize: 24, fontWeight: 800, color: 'var(--tx-0)', lineHeight: 1.05 }}>
                {preRace.result.startingFuelL.toFixed(1)}
                <span style={{ fontSize: 12, color: 'var(--accent)', marginLeft: 3 }}>L</span>
              </div>
              {fuelLiters > 0.1 && (
                <div className="mono" style={{ fontSize: 10.5, color: tankStatusColor, marginTop: 2 }}>
                  {t('overlay.inTankAmount', { fuel: fuelLiters.toFixed(1) })}
                </div>
              )}
            </div>
          ) : fuelLiters > 0.1 && (
            <div
              style={{
                borderLeft: '1px solid rgba(255,255,255,0.12)',
                paddingLeft: 16,
                textAlign: 'right',
              }}
            >
              <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '0.14em', color: 'var(--tx-2)' }}>
                {t('overlay.inTank')}
              </div>
              <div className="mono" style={{ fontSize: 22, fontWeight: 800, color: 'var(--tx-0)', lineHeight: 1.05 }}>
                {fuelLiters.toFixed(1)}
                <span style={{ fontSize: 12, color: 'var(--accent)', marginLeft: 3 }}>L</span>
              </div>
              {tankRangeLaps !== null && (
                <div className="mono" style={{ fontSize: 10.5, color: 'var(--tx-2)', marginTop: 2 }}>
                  {t('overlay.approxLapsUpper', { laps: tankRangeLaps })}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* ================= STANDBY / IN-MENU STATUS PILL ================= */
        <div
          style={{
            position: 'absolute',
            top: 20,
            left: '50%',
            transform: `translateX(-50%) scale(${Math.max(0.75, scale)})`,
            transformOrigin: 'top center',
            background: 'rgba(8, 11, 16, 0.86)',
            border:
              simStatus === 'menu'
                ? '1px solid rgba(245, 183, 0, 0.38)'
                : '1px solid rgba(255, 255, 255, 0.14)',
            borderRadius: 12,
            padding: '9px 16px',
            boxShadow: '0 10px 28px rgba(0, 0, 0, 0.5)',
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              className="dot off"
              style={
                simStatus === 'menu'
                  ? { background: '#f5b700', boxShadow: '0 0 8px rgba(245,183,0,0.6)' }
                  : undefined
              }
            />
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: '0.15em',
                color: simStatus === 'menu' ? '#f5b700' : 'var(--tx-1)',
              }}
            >
              {simStatus === 'menu' ? t('overlay.armedTitle') : t('overlay.standbyTitle')}
            </span>
            <span className="mono" style={{ fontSize: 10.5, color: 'var(--tx-2)' }}>
              {source.toUpperCase()} · {simStatus === 'menu' ? t('overlay.inMenuUpper') : t('overlay.offlineUpper')} · {t('overlay.f8Hide')}
            </span>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--tx-2)', marginTop: 3 }}>
            {simStatus === 'menu'
              ? t('overlay.menuHint')
              : t('overlay.waitingForSim', {
                  sim: source === 'mock' ? t('sim.source.mockShort') : (SIM_NAMES[source] ?? source.toUpperCase()),
                })}
          </div>
        </div>
      )}
    </div>
  );
}
