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
import { fmtTime } from '@pitwall/ui';
import { useTelemetryStore } from '../store/telemetry';
import type { RecordedSession, RecordedSessionSummary } from '@pitwall/analysis';
import {
  calculateFuelStrategy,
  deriveBaselineFromSession,
  deriveRaceLengthFromSession,
  findMatchingSessionSummary,
  loadFuelConfig,
  saveFuelConfig,
  type FuelStrategyConfig,
} from './fuelStrategy';

const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

const DURATION_PRESETS = [20, 30, 40, 60, 144, 360];

function fmtDuration(mins: number): string {
  if (mins >= 120) return `${(mins / 60).toFixed(mins % 60 === 0 ? 0 : 1)}h`;
  return `${mins}m`;
}

export function PreRaceCard() {
  const [cfg, setCfg] = useState<FuelStrategyConfig>(loadFuelConfig);
  const [autoMatched, setAutoMatched] = useState<string | null>(null);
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
        const match = findMatchingSessionSummary(list, activeSession);
        if (!match) {
          setAutoMatched(
            activeSession
              ? `No recorded stint yet for ${activeSession.carName} · ${activeSession.trackName} (using manual estimate)`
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

        const full = await invoke<RecordedSession>('load_session', { id: match.summary.id });
        if (cancelled) return;
        const base = deriveBaselineFromSession(full);
        if (!base) {
          setAutoMatched('No reliable fuel data yet — using manual estimate');
          return;
        }

        const targetLabel = activeSession
          ? `${activeSession.carName} · ${activeSession.trackName}`
          : base.label;

        setAutoMatched(
          match.kind === 'track' && activeSession
            ? `Estimated from ${match.summary.carName} on this track — drive 1 lap in ${activeSession.carName} to calibrate`
            : `Auto-filled from recorded stint: ${base.label}`,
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
  }, [activeSession?.carName, activeSession?.trackName, activeSession?.fuelCapacityL, inGarage]);

  const result = useMemo(() => calculateFuelStrategy(cfg), [cfg]);

  // Persist config and push it to the live overlay window so the Pre-Race HUD
  // over the sim garage reflects every tweak immediately.
  useEffect(() => {
    saveFuelConfig(cfg);
    if (isTauri()) {
      emit('overlay:prerace', { cfg, result }).catch(() => undefined);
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
          <div style={{ fontSize: 15, fontWeight: 700 }}>Pre-Race Fuel &amp; Stint Calculator</div>
          <div style={{ fontSize: 12, color: 'var(--tx-2)', marginTop: 2 }}>
            {autoMatched ??
              'Shown automatically on your armed overlay while in the sim Pit Garage / Car Setup'}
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
            {cfg.mode === 'timed' ? 'Switch to Laps' : 'Switch to Timed'}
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
              {cfg.mode === 'timed' ? 'RACE (MIN)' : 'RACE (LAPS)'}
            </div>
            <input
              type="number"
              min={1}
              step={1}
              value={cfg.mode === 'timed' ? cfg.raceMinutes : cfg.raceLaps}
              onChange={(e) => {
                const v = Math.max(1, Number(e.target.value) || 1);
                update(cfg.mode === 'timed' ? { raceMinutes: v } : { raceLaps: v });
              }}
              style={inputStyle}
            />
          </label>

          <label>
            <div style={{ fontSize: 10.5, letterSpacing: '0.1em', color: 'var(--tx-2)', fontWeight: 700, marginBottom: 4 }}>
              LAP TIME (SEC)
            </div>
            <input
              type="number"
              min={15}
              step={0.5}
              value={cfg.lapTimeSec}
              onChange={(e) => update({ lapTimeSec: Math.max(10, Number(e.target.value) || 60) })}
              style={inputStyle}
            />
            <div className="mono" style={{ fontSize: 10, color: 'var(--tx-2)', marginTop: 3 }}>
              {fmtTime(cfg.lapTimeSec)}
            </div>
          </label>

          <label>
            <div style={{ fontSize: 10.5, letterSpacing: '0.1em', color: 'var(--tx-2)', fontWeight: 700, marginBottom: 4 }}>
              FUEL / LAP (L)
            </div>
            <input
              type="number"
              min={0.1}
              step={0.05}
              value={cfg.fuelPerLapL}
              onChange={(e) => update({ fuelPerLapL: Math.max(0.1, Number(e.target.value) || 1) })}
              style={inputStyle}
            />
          </label>

          <label>
            <div style={{ fontSize: 10.5, letterSpacing: '0.1em', color: 'var(--tx-2)', fontWeight: 700, marginBottom: 4 }}>
              LMU VE / LAP (%)
            </div>
            <input
              type="number"
              min={0}
              max={50}
              step={0.2}
              value={cfg.vePerLapPct}
              onChange={(e) => update({ vePerLapPct: Math.max(0, Number(e.target.value) || 0) })}
              style={inputStyle}
            />
          </label>

          <label>
            <div style={{ fontSize: 10.5, letterSpacing: '0.1em', color: 'var(--tx-2)', fontWeight: 700, marginBottom: 4 }}>
              TANK MAX (L)
            </div>
            <input
              type="number"
              min={10}
              step={1}
              value={cfg.tankCapacityL}
              onChange={(e) => update({ tankCapacityL: Math.max(10, Number(e.target.value) || 90) })}
              style={inputStyle}
            />
          </label>

          <label>
            <div style={{ fontSize: 10.5, letterSpacing: '0.1em', color: 'var(--tx-2)', fontWeight: 700, marginBottom: 4 }}>
              MARGIN (LAPS)
            </div>
            <input
              type="number"
              min={0}
              step={0.5}
              value={cfg.marginLaps}
              onChange={(e) => update({ marginLaps: Math.max(0, Number(e.target.value) || 0) })}
              style={inputStyle}
            />
          </label>
        </div>

        {/* Big cockpit recommendation callout */}
        <div
          style={{
            background: 'rgba(0,229,255,0.06)',
            border: '1px solid var(--accent-dim)',
            borderRadius: 12,
            padding: '16px 18px',
          }}
        >
          <div style={{ fontSize: 10.5, letterSpacing: '0.14em', color: 'var(--accent)', fontWeight: 700 }}>
            LOAD AT START
          </div>
          <div className="mono" style={{ fontSize: 36, fontWeight: 800, color: 'var(--tx-0)', lineHeight: 1.1, marginTop: 4 }}>
            {result.startingFuelL.toFixed(1)}
            <span style={{ fontSize: 16, color: 'var(--tx-2)', marginLeft: 4 }}>L</span>
          </div>
          <div className="mono" style={{ fontSize: 12, color: 'var(--tx-1)', marginTop: 8, lineHeight: 1.55 }}>
            <div>
              Est. <b>{result.estimatedLaps}</b> laps (+{cfg.marginLaps} margin) · Total <b>{result.totalFuelL.toFixed(1)} L</b>
            </div>
            <div>
              Pit stops: <b style={{ color: result.pitStops > 0 ? '#f5b700' : 'var(--good)' }}>{result.pitStops}</b>
              {result.pitStops > 0 && ` · ~${result.effectiveStintLaps} laps/stint`}
            </div>
          </div>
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
              LMU Virtual Energy limits stint to {result.stintLapsByVe} laps — fuel capped to avoid dead weight.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
