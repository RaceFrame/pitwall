/* ============================================================
   PITWALL — Pre-Race Fuel & Stint Strategy Card (Dashboard).
   Auto-populates lap time, fuel/lap, and LMU Virtual Energy/lap
   from your locally recorded stints, and broadcasts updates to
   the armed overlay so you see how much fuel to load right in
   the sim's garage/setup menu before clicking Drive.
   ============================================================ */
import { useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { emit } from '@tauri-apps/api/event';
import { fmtTime, useT } from '@pitwall/ui';
import { useTelemetryStore } from '../store/telemetry';
import type { RecordedSession, RecordedSessionSummary } from '@pitwall/analysis';
import {
  calculateFuelStrategy,
  loadFuelBaseline,
  deriveRaceLengthFromSession,
  loadFuelConfig,
  saveFuelConfig,
  type FuelStrategyConfig,
} from './fuelStrategy';

const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

const DURATION_PRESETS = [20, 30, 40, 60, 144, 360];

function numberField(n:number){return Number.isFinite(n)?n:'';}
function fmtDuration(mins: number): string {
  if (mins >= 120) return `${(mins / 60).toFixed(mins % 60 === 0 ? 0 : 1)}h`;
  return `${mins}m`;
}

export function PreRaceCard() {
  const { t } = useT();
  const [cfg, setCfg] = useState<FuelStrategyConfig>(loadFuelConfig);
  const [autoMatched, setAutoMatched] = useState<
    | null
    | { kind: 'noStint'; car: string; track: string }
    | { kind: 'noFuel' }
    | { kind: 'trackEst'; sourceCar: string; car: string }
    | { kind: 'autoFilled'; label: string }
  >(null);
  const activeSession = useTelemetryStore((s) => s.session);
  const inGarage = useTelemetryStore((s) => s.status === 'garage');

  // Sync race length automatically when the sim enters a Race session with a
  // known duration or lap count (e.g. a 30m LMU race), without overriding
  // subsequent manual tweaks during the same session.
  useEffect(() => {
    const patch = deriveRaceLengthFromSession(activeSession);
    if (!patch) return;
    setCfg((prev) => {
      if (patch.mode === 'timed') {
        if (prev.mode === 'timed' && prev.raceMinutes === patch.raceMinutes) return prev;
        return { ...prev, mode: 'timed', raceMinutes: patch.raceMinutes };
      }
      if (prev.mode === 'laps' && prev.raceLaps === patch.raceLaps) return prev;
      return { ...prev, mode: 'laps', raceLaps: patch.raceLaps };
    });
  }, [activeSession?.sessionType, activeSession?.sessionDurationSec, activeSession?.totalLaps]);

  // Auto-seed lap time, fuel/lap, VE/lap & tank capacity from the best matching
  // local recorded stint (never mislabeling a newly picked car with an old one).
  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    (async () => {
      try {
        const list = await invoke<RecordedSessionSummary[]>('list_sessions');
        if (cancelled) return;
        const {match,base} = await loadFuelBaseline(list, activeSession,
          id => invoke<RecordedSession>('load_session', { id }), () => cancelled);
        if (cancelled) return;
        if (!match) {
          setAutoMatched(
            activeSession
              ? { kind: 'noStint', car: activeSession.carName, track: activeSession.trackName }
              : null,
          );
          if (activeSession) {
            setCfg((prev) => ({
              ...prev,
              tankCapacityL: activeSession.fuelCapacityL
                ? Math.round(activeSession.fuelCapacityL)
                : prev.tankCapacityL,
              baselineLabel: `${activeSession.carName} · ${activeSession.trackName}`,
            }));
          }
          return;
        }

        if (!base) {
          setAutoMatched({ kind: 'noFuel' });
          return;
        }

        const targetLabel = activeSession
          ? `${activeSession.carName} · ${activeSession.trackName}`
          : base.label;

        setAutoMatched(
          match.kind === 'track' && activeSession
            ? { kind: 'trackEst', sourceCar: match.summary.carName, car: activeSession.carName }
            : { kind: 'autoFilled', label: base.label },
        );

        setCfg((prev) => {
          const nextTank = activeSession?.fuelCapacityL
            ? Math.round(activeSession.fuelCapacityL)
            : prev.tankCapacityL;
          return {
            ...prev,
            lapTimeSec: base.lapTimeSec,
            fuelPerLapL: base.fuelPerLapL,
            vePerLapPct: base.vePerLapPct,
            tankCapacityL: nextTank,
            baselineLabel: targetLabel,
          };
        });
      } catch {
        /* ignore if no sessions recorded yet */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeSession?.source, activeSession?.gameVersion, activeSession?.carName, activeSession?.trackName, activeSession?.fuelCapacityL, inGarage]);

  const result = useMemo(() => calculateFuelStrategy(cfg), [cfg]);

  // Persist config and push it to the live overlay window so the Pre-Race HUD
  // over the sim garage reflects every tweak immediately.
  useEffect(() => {
    const ready = result && Number.isFinite(cfg.lapTimeSec);
    if (ready) saveFuelConfig(cfg);
    if (isTauri()) {
      emit('overlay:prerace', ready ? { cfg, result } : null).catch(() => undefined);
    }
  }, [cfg, result]);

  const update = (patch: Partial<FuelStrategyConfig>) =>
    setCfg((c) => ({ ...c, ...patch }));

  const inputStyle = {
    width: '100%',
    background: 'var(--bg-3)',
    border: '1px solid var(--line)',
    borderRadius: 7,
    padding: '6px 9px',
    color: 'var(--tx-0)',
    fontFamily: 'var(--mono)',
    fontSize: 13,
    outline: 'none',
  };

  const autoMatchedText = !autoMatched
    ? t('prerace.defaultSub')
    : autoMatched.kind === 'noStint'
      ? t('prerace.noStintYet', { car: autoMatched.car, track: autoMatched.track })
      : autoMatched.kind === 'noFuel'
        ? t('prerace.noFuelData')
        : autoMatched.kind === 'trackEst'
          ? t('prerace.estFromCar', { sourceCar: autoMatched.sourceCar, car: autoMatched.car })
          : t('prerace.autoFilled', { label: autoMatched.label });

  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden', marginTop: 22 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '15px 18px 13px',
          borderBottom: '1px solid var(--line)',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>{t('prerace.title')}</div>
          <div style={{ fontSize: 12, color: 'var(--tx-2)', marginTop: 2 }}>
            {autoMatchedText}
          </div>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {DURATION_PRESETS.map((m) => {
            const on = cfg.mode === 'timed' && cfg.raceMinutes === m;
            return (
              <button
                key={m}
                className="chip"
                onClick={() => update({ mode: 'timed', raceMinutes: m })}
                style={{
                  cursor: 'pointer',
                  fontWeight: on ? 700 : 400,
                  background: on ? 'var(--accent)' : 'var(--bg-3)',
                  color: on ? '#04141a' : 'var(--tx-1)',
                  borderColor: on ? 'transparent' : 'var(--line)',
                }}
              >
                {fmtDuration(m)}
              </button>
            );
          })}
          <button
            className="chip"
            onClick={() => update({ mode: cfg.mode === 'timed' ? 'laps' : 'timed' })}
            style={{ cursor: 'pointer' }}
          >
            {cfg.mode === 'timed' ? t('prerace.switchToLaps') : t('prerace.switchToTimed')}
          </button>
        </div>
      </div>

      <div
        className="fuel-settings-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: '1.35fr 1fr',
          gap: 18,
          padding: 18,
          alignItems: 'center',
        }}
      >
        {/* Editable strategy inputs */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
          <label>
            <div style={{ fontSize: 10.5, letterSpacing: '0.1em', color: 'var(--tx-2)', fontWeight: 700, marginBottom: 4 }}>
              {cfg.mode === 'timed' ? t('prerace.raceMin') : t('prerace.raceLaps')}
            </div>
            <input
              type="number"
              min={1}
              step={1}
              value={numberField(cfg.mode === 'timed' ? cfg.raceMinutes : cfg.raceLaps)}
              onChange={(e) => {
                const v = e.target.valueAsNumber;
                update(cfg.mode === 'timed' ? { raceMinutes: v } : { raceLaps: v });
              }}
              style={inputStyle}
            />
          </label>

          <label>
            <div style={{ fontSize: 10.5, letterSpacing: '0.1em', color: 'var(--tx-2)', fontWeight: 700, marginBottom: 4 }}>
              {t('prerace.lapTimeSec')}
            </div>
            <input
              type="number"
              disabled={cfg.mode==='laps'}
              min={10}
              step={0.5}
              value={numberField(cfg.lapTimeSec)}
              onChange={(e) => update({ lapTimeSec: e.target.valueAsNumber })}
              style={inputStyle}
            />
            <div className="mono" style={{ fontSize: 10, color: 'var(--tx-2)', marginTop: 3 }}>
              {Number.isFinite(cfg.lapTimeSec) && cfg.lapTimeSec>=10 ? fmtTime(cfg.lapTimeSec):'—'}
            </div>
          </label>

          <label>
            <div style={{ fontSize: 10.5, letterSpacing: '0.1em', color: 'var(--tx-2)', fontWeight: 700, marginBottom: 4 }}>
              {t('prerace.fuelPerLap')}
            </div>
            <input
              type="number"
              min={0.1}
              step={0.05}
              value={numberField(cfg.fuelPerLapL)}
              onChange={(e) => update({ fuelPerLapL: e.target.valueAsNumber })}
              style={inputStyle}
            />
          </label>

          <label>
            <div style={{ fontSize: 10.5, letterSpacing: '0.1em', color: 'var(--tx-2)', fontWeight: 700, marginBottom: 4 }}>
              {t('prerace.vePerLap')}
            </div>
            <input
              type="number"
              min={0}
              max={100}
              step={0.2}
              value={numberField(cfg.vePerLapPct)}
              onChange={(e) => update({ vePerLapPct: e.target.valueAsNumber })}
              style={inputStyle}
            />
          </label>

          <label>
            <div style={{ fontSize: 10.5, letterSpacing: '0.1em', color: 'var(--tx-2)', fontWeight: 700, marginBottom: 4 }}>
              {t('prerace.tankMax')}
            </div>
            <input
              type="number"
              min={5}
              max={250}
              step={1}
              value={numberField(cfg.tankCapacityL)}
              onChange={(e) => update({ tankCapacityL: e.target.valueAsNumber })}
              style={inputStyle}
            />
          </label>

          <label>
            <div style={{ fontSize: 10.5, letterSpacing: '0.1em', color: 'var(--tx-2)', fontWeight: 700, marginBottom: 4 }}>
              {t('prerace.marginLaps')}
            </div>
            <input
              type="number"
              min={0}
              max={5}
              step={0.5}
              value={numberField(cfg.marginLaps)}
              onChange={(e) => update({ marginLaps: e.target.valueAsNumber })}
              style={inputStyle}
            />
          </label>
        </div>

        {!result ? <p role="alert">{t('plan.error')}</p> : (
        <div
          style={{
            background: 'rgba(0,229,255,0.06)',
            border: '1px solid var(--accent-dim)',
            borderRadius: 12,
            padding: '16px 18px',
          }}
        >
          <div style={{ fontSize: 10.5, letterSpacing: '0.14em', color: 'var(--accent)', fontWeight: 700 }}>
            {t('prerace.loadAtStart')}
          </div>
          <div className="mono" style={{ fontSize: 36, fontWeight: 800, color: 'var(--tx-0)', lineHeight: 1.1, marginTop: 4 }}>
            {result.startingFuelL.toFixed(1)}
            <span style={{ fontSize: 16, color: 'var(--tx-2)', marginLeft: 4 }}>L</span>
          </div>
          <div className="mono" style={{ fontSize: 12, color: 'var(--tx-1)', marginTop: 8, lineHeight: 1.55 }}>
            <div>
              {t('prerace.estLapsPrefix')} <b>{result.estimatedLaps}</b>{' '}
              {t('prerace.estLapsMid', { margin: cfg.marginLaps })} <b>{result.totalFuelL.toFixed(1)} L</b>
            </div>
            <div>
              {t('prerace.pitStops')}{' '}
              <b style={{ color: result.pitStops > 0 ? '#f5b700' : 'var(--good)' }}>{result.pitStops}</b>
              {result.pitStops > 0 && ` ${t('prerace.lapsPerStint', { laps: result.effectiveStintLaps })}`}
            </div>
          </div>
          <p className="pw-note">{t('plan.assumptions')}</p>
          {result.limitingFactor === 'virtualEnergy' && (
            <div
              className="mono"
              style={{
                marginTop: 8,
                fontSize: 11,
                color: '#f5b700',
                background: 'rgba(245,183,0,0.12)',
                border: '1px solid rgba(245,183,0,0.3)',
                borderRadius: 6,
                padding: '5px 8px',
              }}
            >
              {t('prerace.veCapNotice', { laps: result.stintLapsByVe ?? 0 })}
            </div>
          )}
        </div>)}
      </div>
    </div>
  );
}
