/* ============================================================
   PITWALL — Wave 3 Endurance & LMU Killer Overlays:
   1. TiresWidget        — Tyres (Surface + Carcass + Compound),
                           Brake Disc Temps & 8-Zone Body Damage
   2. WeatherFlagsWidget — Live Rain, Track Wetness, Grip, Wind
                           & Sector / Full Course Yellow Flags
   3. LmuRaceCraftWidget — LMU Track Limits Penalty Meter &
                           Lift-and-Coast (LiCo) Guide
   ============================================================ */
import { WidgetFrame } from './WidgetFrame';
import { tireColor, useTelemetry } from './telemetry';

/* ---------- pure display helpers (unit-tested) ---------- */

export function brakeDiscColor(tempC: number): string {
  if (tempC < 220) return '#4aa3ff'; // cold
  if (tempC < 520) return '#2ee6a0'; // optimal
  if (tempC < 720) return '#ffb020'; // hot
  return '#ff3b46'; // overheating
}

export function compoundStyle(name?: string): { short: string; color: string; bg: string } {
  const up = (name ?? '').trim().toUpperCase();
  if (up.includes('SOFT')) return { short: 'SOFT', color: '#ff3b46', bg: 'rgba(255,59,70,0.18)' };
  if (up.includes('MED')) return { short: 'MED', color: '#f5b700', bg: 'rgba(245,183,0,0.18)' };
  if (up.includes('HARD')) return { short: 'HARD', color: '#f1f3f6', bg: 'rgba(255,255,255,0.12)' };
  if (up.includes('WET') || up.includes('RAIN'))
    return { short: 'WET', color: '#3898ff', bg: 'rgba(56,152,255,0.20)' };
  if (up.includes('INTER'))
    return { short: 'INT', color: '#2ee6a0', bg: 'rgba(46,230,160,0.18)' };
  return { short: up ? up.slice(0, 4) : 'STD', color: 'var(--tx-1)', bg: 'rgba(255,255,255,0.08)' };
}

export function gripLevelLabel(level: number): string {
  switch (level) {
    case 0:
      return 'GREEN';
    case 1:
      return 'LOW';
    case 2:
      return 'MED';
    case 3:
      return 'HIGH';
    default:
      return 'SAT';
  }
}

export function wetnessLabel(avgWetness: number): { label: string; color: string } {
  if (avgWetness < 0.05) return { label: 'DRY', color: 'var(--good)' };
  if (avgWetness < 0.25) return { label: 'DAMP', color: '#6aa6ff' };
  if (avgWetness < 0.6) return { label: 'WET', color: '#3898ff' };
  return { label: 'SOAKED', color: '#00e5ff' };
}

export function computeTrackLimitsSummary(
  steps = 0,
  stepsPerPenalty = 6,
  stepsPerPoint = 2,
): { points: number; maxPoints: number; ratio: number; severity: 'ok' | 'warn' | 'danger' } {
  const perPt = Math.max(1, stepsPerPoint || 2);
  const perPen = Math.max(perPt, stepsPerPenalty || 6);
  const points = steps / perPt;
  const maxPoints = perPen / perPt;
  const ratio = Math.max(0, Math.min(1, steps / perPen));
  const severity = ratio >= 0.8 ? 'danger' : ratio >= 0.5 ? 'warn' : 'ok';
  return { points, maxPoints, ratio, severity };
}

/* =================== 1. TYRES, BRAKES & DAMAGE PRO =================== */
const CORNER_LABELS = ['FL', 'FR', 'RL', 'RR'] as const;

export function TiresWidget() {
  const tel = useTelemetry(10);
  const frontCmp = compoundStyle(tel.frontCompound);
  const rearCmp = compoundStyle(tel.rearCompound);
  const sameCompound = frontCmp.short === rearCmp.short;
  const dents = tel.dentSeverity ?? [0, 0, 0, 0, 0, 0, 0, 0];
  const maxDent = dents.reduce((m, v) => Math.max(m, v), 0);
  const hasDamage = maxDent > 0 || Boolean(tel.detached);

  return (
    <WidgetFrame
      title="Tyres & Brakes"
      accentWord="PRO"
      tag={
        sameCompound ? frontCmp.short : `${frontCmp.short}/${rearCmp.short}`
      }
    >
      {/* Compound header pills */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 7 }}>
        <span
          className="mono"
          style={{
            fontSize: 9.5,
            fontWeight: 800,
            padding: '1px 6px',
            borderRadius: 4,
            background: frontCmp.bg,
            color: frontCmp.color,
          }}
        >
          {sameCompound ? `ALL · ${frontCmp.short}` : `F · ${frontCmp.short}`}
        </span>
        {!sameCompound && (
          <span
            className="mono"
            style={{
              fontSize: 9.5,
              fontWeight: 800,
              padding: '1px 6px',
              borderRadius: 4,
              background: rearCmp.bg,
              color: rearCmp.color,
            }}
          >
            R · {rearCmp.short}
          </span>
        )}
        <span
          className="mono"
          style={{
            marginLeft: 'auto',
            fontSize: 9.5,
            fontWeight: 700,
            color: hasDamage ? '#ff3b46' : 'var(--good)',
          }}
        >
          {tel.detached ? 'PART DETACHED' : maxDent >= 2 ? 'HEAVY DMG' : maxDent === 1 ? 'LIGHT DMG' : 'CAR CLEAN'}
        </span>
      </div>

      {/* 2x2 Per-Corner Tyre + Carcass + Brake Disc Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
        {tel.tires.map((t, i) => {
          const c = tireColor(t);
          const wear = Math.max(0, Math.min(100, Math.round(tel.tireWear[i] ?? 100)));
          const carcass = tel.tireCarcass?.[i];
          const brkT = tel.brakeTemps?.[i];
          const brkColor = brkT != null ? brakeDiscColor(brkT) : 'var(--tx-2)';
          const brkFill = brkT != null ? Math.max(8, Math.min(100, (brkT / 850) * 100)) : 0;

          return (
            <div
              key={CORNER_LABELS[i]}
              style={{
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.06)',
                borderRadius: 7,
                padding: '6px 7px',
                display: 'flex',
                gap: 6,
                alignItems: 'center',
              }}
            >
              {/* Tyre wear/temp vertical bar */}
              <div
                style={{
                  position: 'relative',
                  width: 18,
                  height: 44,
                  borderRadius: 4,
                  background: '#171b24',
                  overflow: 'hidden',
                  flex: '0 0 18px',
                  border: '1px solid rgba(255,255,255,0.1)',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: `${wear}%`,
                    background: c,
                    opacity: 0.85,
                  }}
                />
              </div>

              {/* Brake disc glow strip */}
              {brkT != null && (
                <div
                  title={`Brake ${Math.round(brkT)}°C`}
                  style={{
                    position: 'relative',
                    width: 5,
                    height: 44,
                    borderRadius: 3,
                    background: 'rgba(255,255,255,0.08)',
                    overflow: 'hidden',
                    flex: '0 0 5px',
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      bottom: 0,
                      height: `${brkFill}%`,
                      background: brkColor,
                      boxShadow: brkT > 550 ? `0 0 6px ${brkColor}` : 'none',
                    }}
                  />
                </div>
              )}

              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 9.5, color: 'var(--tx-2)', fontWeight: 700 }}>
                    {CORNER_LABELS[i]}
                  </span>
                  <span className="mono" style={{ fontSize: 9.5, color: 'var(--tx-2)' }}>
                    {wear}%
                  </span>
                </div>
                <div className="mono" style={{ fontSize: 16, fontWeight: 800, color: c, lineHeight: 1.05 }}>
                  {Math.round(t)}°
                  {carcass != null && carcass > 10 && (
                    <span style={{ fontSize: 9.5, color: 'var(--tx-2)', fontWeight: 600, marginLeft: 3 }}>
                      C{Math.round(carcass)}
                    </span>
                  )}
                </div>
                <div className="mono" style={{ fontSize: 9.5, color: 'var(--tx-2)', marginTop: 1 }}>
                  {tel.tirePress[i].toFixed(1)}psi
                  {brkT != null && (
                    <span style={{ color: brkColor, marginLeft: 4 }}>
                      {Math.round(brkT)}°
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 8-Zone Body Damage Indicator Strip (visible whenever damage is present) */}
      {hasDamage && (
        <div
          style={{
            marginTop: 7,
            paddingTop: 6,
            borderTop: '1px solid rgba(255,255,255,0.07)',
            display: 'flex',
            alignItems: 'center',
            gap: 4,
          }}
        >
          <span className="mono" style={{ fontSize: 9, color: 'var(--tx-2)', marginRight: 4 }}>
            BODY
          </span>
          {dents.slice(0, 8).map((sev, idx) => (
            <div
              key={idx}
              style={{
                flex: 1,
                height: 6,
                borderRadius: 2,
                background:
                  sev >= 2
                    ? '#ff3b46'
                    : sev === 1
                      ? '#ffb020'
                      : 'rgba(46,230,160,0.28)',
              }}
            />
          ))}
        </div>
      )}
    </WidgetFrame>
  );
}

/* =================== 2. WEATHER, WETNESS & TRACK FLAGS =================== */
export function WeatherFlagsWidget() {
  const tel = useTelemetry(4);
  const w = tel.weather;
  const rainingPct = Math.round((w?.raining ?? 0) * 100);
  const wetnessPct = Math.round((w?.avgWetness ?? 0) * 100);
  const wet = wetnessLabel(w?.avgWetness ?? 0);
  const trackTemp = Math.round(w?.trackTempC ?? tel.trackTemp);
  const airTemp = Math.round(w?.airTempC ?? tel.airTemp);
  const windKmh = Math.round((w?.windSpeedMs ?? 0) * 3.6);
  const clouds = w?.cloudCoverage ?? 0;
  const grip = gripLevelLabel(w?.trackGripLevel ?? 3);

  const sectorFlags = w?.sectorFlags ?? [0, 0, 0];
  const yellowSectors = sectorFlags
    .map((f, i) => (f === 1 ? `S${i + 1}` : null))
    .filter(Boolean) as string[];
  const fcy = (w?.yellowFlagState ?? 0) > 0;
  const hasYellow = fcy || yellowSectors.length > 0;

  return (
    <WidgetFrame
      title="Weather & Flags"
      accentWord="TRACK"
      tag={fcy ? 'FCY' : hasYellow ? yellowSectors.join('/') : wet.label}
      style={hasYellow ? { borderColor: 'rgba(245,183,0,0.85)' } : undefined}
    >
      {/* Flag Status Banner */}
      <div
        className="mono"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '5px 8px',
          borderRadius: 6,
          marginBottom: 8,
          fontSize: 10.5,
          fontWeight: 800,
          letterSpacing: '0.09em',
          background: hasYellow ? 'rgba(245,183,0,0.22)' : 'rgba(46,230,160,0.10)',
          color: hasYellow ? '#f5b700' : 'var(--good)',
          border: `1px solid ${hasYellow ? 'rgba(245,183,0,0.65)' : 'rgba(46,230,160,0.28)'}`,
        }}
      >
        <span>
          {fcy
            ? 'FULL COURSE YELLOW'
            : hasYellow
              ? `YELLOW · ${yellowSectors.join(' ')}`
              : 'GREEN · TRACK CLEAR'}
        </span>
        <span style={{ color: wet.color }}>{wet.label}</span>
      </div>

      {/* Rain & Wetness bars */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
        <div>
          <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9.5, color: 'var(--tx-2)', marginBottom: 3 }}>
            <span>RAIN</span>
            <b style={{ color: rainingPct > 5 ? '#3898ff' : 'var(--tx-1)' }}>{rainingPct}%</b>
          </div>
          <div className="bar-track" style={{ height: 5 }}>
            <div className="bar-fill" style={{ width: `${rainingPct}%`, background: '#3898ff' }} />
          </div>
        </div>
        <div>
          <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9.5, color: 'var(--tx-2)', marginBottom: 3 }}>
            <span>WETNESS</span>
            <b style={{ color: wet.color }}>{wetnessPct}%</b>
          </div>
          <div className="bar-track" style={{ height: 5 }}>
            <div className="bar-fill" style={{ width: `${wetnessPct}%`, background: '#00e5ff' }} />
          </div>
        </div>
      </div>

      {/* 4 Environment readouts */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 5 }}>
        {[
          { k: 'TRK', v: `${trackTemp}°` },
          { k: 'AIR', v: `${airTemp}°` },
          { k: 'WIND', v: `${windKmh}k` },
          { k: 'GRIP', v: grip },
        ].map((item) => (
          <div
            key={item.k}
            style={{
              background: 'rgba(255,255,255,0.03)',
              borderRadius: 6,
              padding: '4px 5px',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: 8.5, color: 'var(--tx-2)', fontWeight: 700 }}>{item.k}</div>
            <div className="mono" style={{ fontSize: 12, fontWeight: 800, color: 'var(--tx-0)' }}>
              {item.v}
            </div>
          </div>
        ))}
      </div>
      <div className="mono" style={{ fontSize: 9.5, color: 'var(--tx-2)', marginTop: 6, textAlign: 'right' }}>
        CLOUDS {clouds}%
      </div>
    </WidgetFrame>
  );
}

/* =================== 3. LMU TRACK LIMITS & LIFT-AND-COAST =================== */
export function LmuRaceCraftWidget() {
  const tel = useTelemetry(12);
  const tl = computeTrackLimitsSummary(
    tel.trackLimitsSteps ?? 0,
    tel.trackLimitsPerPenalty ?? 6,
    tel.trackLimitsPerPoint ?? 2,
  );
  const lico = Math.max(0, Math.min(100, tel.liftAndCoastPct ?? 0));

  const tlColor =
    tl.severity === 'danger' ? '#ff3b46' : tl.severity === 'warn' ? '#ffb020' : '#2ee6a0';
  const totalSlots = Math.max(3, Math.min(12, tel.trackLimitsPerPenalty ?? 6));
  const usedSlots = Math.min(totalSlots, tel.trackLimitsSteps ?? 0);

  return (
    <WidgetFrame
      title="RaceCraft"
      accentWord="LMU"
      tag={tl.severity === 'danger' ? 'PENALTY RISK' : `${tl.points.toFixed(1)}/${tl.maxPoints.toFixed(0)} PT`}
      style={tl.severity === 'danger' ? { borderColor: 'rgba(255,59,70,0.85)' } : undefined}
    >
      {/* Track Limits Penalty Meter */}
      <div style={{ marginBottom: 9 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }}>
          <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--tx-2)' }}>
            TRACK LIMITS
          </span>
          <span
            className={`mono${tl.severity === 'danger' ? ' brake-pulse' : ''}`}
            style={{
              fontSize: 11,
              fontWeight: 800,
              color: tlColor,
              padding: tl.severity === 'danger' ? '1px 6px' : 0,
              borderRadius: 4,
              background: tl.severity === 'danger' ? 'rgba(255,59,70,0.18)' : 'transparent',
            }}
          >
            {tl.points.toFixed(1)} / {tl.maxPoints.toFixed(1)} PTS
          </span>
        </div>

        <div style={{ display: 'flex', gap: 3 }}>
          {Array.from({ length: totalSlots }).map((_, i) => {
            const filled = i < usedSlots;
            const slotColor =
              i >= totalSlots - 1 ? '#ff3b46' : i >= Math.floor(totalSlots / 2) ? '#ffb020' : '#2ee6a0';
            return (
              <div
                key={i}
                style={{
                  flex: 1,
                  height: 8,
                  borderRadius: 2.5,
                  background: filled ? slotColor : 'rgba(255,255,255,0.08)',
                  boxShadow: filled ? `0 0 6px ${slotColor}` : 'none',
                }}
              />
            );
          })}
        </div>
      </div>

      {/* Lift & Coast (LiCo) Progress Bar */}
      <div style={{ marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--tx-2)' }}>
            LIFT &amp; COAST
          </span>
          <span
            className="mono"
            style={{ fontSize: 11, fontWeight: 700, color: lico > 0 ? 'var(--accent)' : 'var(--tx-2)' }}
          >
            {lico > 0 ? `${lico}%` : 'IDLE'}
          </span>
        </div>
        <div className="bar-track" style={{ height: 6 }}>
          <div
            className="bar-fill"
            style={{
              width: `${lico}%`,
              background: 'linear-gradient(90deg, var(--accent-dim), var(--accent))',
              boxShadow: lico > 10 ? '0 0 8px var(--accent-glow)' : 'none',
            }}
          />
        </div>
      </div>

      {/* Status Alert Pills */}
      <div className="mono" style={{ display: 'flex', gap: 5, flexWrap: 'wrap', fontSize: 9.5, fontWeight: 800 }}>
        <span
          style={{
            padding: '2px 6px',
            borderRadius: 4,
            background: tel.lapInvalidated ? 'rgba(255,59,70,0.22)' : 'rgba(255,255,255,0.04)',
            color: tel.lapInvalidated ? '#ff3b46' : 'var(--tx-2)',
          }}
        >
          {tel.lapInvalidated ? 'LAP INVALID' : 'LAP VALID'}
        </span>
        {tel.speedLimiterActive && (
          <span style={{ padding: '2px 6px', borderRadius: 4, background: 'rgba(245,183,0,0.22)', color: '#f5b700' }}>
            PIT LIMITER
          </span>
        )}
        {tel.overheating && (
          <span style={{ padding: '2px 6px', borderRadius: 4, background: 'rgba(255,59,70,0.24)', color: '#ff3b46' }}>
            OVERHEAT
          </span>
        )}
      </div>
    </WidgetFrame>
  );
}
