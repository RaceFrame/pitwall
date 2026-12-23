/* ============================================================
   PITWALL — Wave 3 Endurance & LMU Killer Overlays:
   1. TiresWidget        — Tyres (Surface + Carcass + Compound),
                           Brake Disc Temps & 8-Zone Body Damage
   2. WeatherFlagsWidget — Live Rain, Track Wetness, Grip, Wind
                           & Sector / Full Course Yellow Flags
   3. LmuRaceCraftWidget — LMU Track Limits Penalty Meter &
                           Lift-and-Coast (LiCo) Guide
   ============================================================ */
import { t as translate, type Locale } from '@pitwall/core';
import { useT } from './i18n';
import { WidgetFrame } from './WidgetFrame';
import { displayedTyreTemp, tireColor, useTelemetry } from './telemetry';

/* ---------- pure display helpers (unit-tested) ---------- */

export function brakeDiscColor(tempC: number): string {
  if (!Number.isFinite(tempC) || tempC <= 0) return 'var(--tx-2)';
  if (tempC < 220) return '#4aa3ff'; // cold
  if (tempC < 520) return '#2ee6a0'; // optimal
  if (tempC < 720) return '#ffb020'; // hot
  return '#ff3b46'; // overheating
}

export function compoundStyle(name?: string): { short: string; color: string; bg: string } {
  const up = (name ?? '').trim().toUpperCase();
  // INTERMEDIATE also contains MED.
  if (up.includes('INTER')) return { short: 'INT', color: '#2ee6a0', bg: 'rgba(46,230,160,0.18)' };
  if (up.includes('SOFT')) return { short: 'SOFT', color: '#ff3b46', bg: 'rgba(255,59,70,0.18)' };
  if (up.includes('MED')) return { short: 'MED', color: '#f5b700', bg: 'rgba(245,183,0,0.18)' };
  if (up.includes('HARD')) return { short: 'HARD', color: '#f1f3f6', bg: 'rgba(255,255,255,0.12)' };
  if (up.includes('WET') || up.includes('RAIN'))
    return { short: 'WET', color: '#3898ff', bg: 'rgba(56,152,255,0.20)' };
  return { short: up ? up.slice(0, 4) : 'STD', color: 'var(--tx-1)', bg: 'rgba(255,255,255,0.08)' };
}

export function gripLevelLabel(level: number, locale?: Locale): string {
  switch (level) {
    case 0:
      return translate('widget.weather.grip.0', undefined, locale);
    case 1:
      return translate('widget.weather.grip.1', undefined, locale);
    case 2:
      return translate('widget.weather.grip.2', undefined, locale);
    case 3:
      return translate('widget.weather.grip.3', undefined, locale);
    default:
      return translate('widget.weather.grip.4', undefined, locale);
  }
}

export function skyLabel(cloudCoverage: number, locale?: Locale): string {
  switch (cloudCoverage) {
    case 0:
      return translate('widget.weather.sky.0', undefined, locale);
    case 1:
      return translate('widget.weather.sky.1', undefined, locale);
    case 2:
      return translate('widget.weather.sky.2', undefined, locale);
    case 3:
      return translate('widget.weather.sky.3', undefined, locale);
    case 4:
      return translate('widget.weather.sky.4', undefined, locale);
    case 5:
      return translate('widget.weather.sky.5', undefined, locale);
    case 6:
      return translate('widget.weather.sky.6', undefined, locale);
    case 7:
      return translate('widget.weather.sky.7', undefined, locale);
    case 8:
      return translate('widget.weather.sky.8', undefined, locale);
    case 9:
      return translate('widget.weather.sky.9', undefined, locale);
    case 10:
      return translate('widget.weather.sky.10', undefined, locale);
    default:
      return `${Math.max(0, Math.min(100, Math.round(cloudCoverage)))}%`;
  }
}

export function wetnessLabel(avgWetness: number, locale?: Locale): { label: string; color: string } {
  if (avgWetness < 0.05) return { label: translate('widget.weather.wet.dry', undefined, locale), color: 'var(--good)' };
  if (avgWetness < 0.25) return { label: translate('widget.weather.wet.damp', undefined, locale), color: '#6aa6ff' };
  if (avgWetness < 0.6) return { label: translate('widget.weather.wet.wet', undefined, locale), color: '#3898ff' };
  return { label: translate('widget.weather.wet.soaked', undefined, locale), color: '#00e5ff' };
}

export function computeTrackLimitsSummary(
  steps = 0,
  stepsPerPenalty = 6,
  stepsPerPoint = 2,
): { points: number; maxPoints: number; ratio: number; severity: 'ok' | 'warn' | 'danger' } {
  const perPt = Math.max(1, stepsPerPoint || 2);
  const perPen = Math.max(1, stepsPerPenalty || 6);
  const points = steps / perPt;
  const maxPoints = perPen / perPt;
  const ratio = Math.max(0, Math.min(1, steps / perPen));
  const severity = ratio >= 0.8 ? 'danger' : ratio >= 0.5 ? 'warn' : 'ok';
  return { points, maxPoints, ratio, severity };
}

/* =================== 1. TYRES, BRAKES & DAMAGE PRO =================== */
const CORNER_LABELS = ['FL', 'FR', 'RL', 'RR'] as const;

export function TiresWidget() {
  const { t: tr } = useT();
  const tel = useTelemetry(10);
  const frontCmp = compoundStyle(tel.frontCompound);
  const rearCmp = compoundStyle(tel.rearCompound);
  const sameCompound = frontCmp.short === rearCmp.short;
  const dents = tel.dentSeverity ?? [0, 0, 0, 0, 0, 0, 0, 0];
  const maxDent = dents.reduce((m, v) => Math.max(m, v), 0);
  const hasDamage = maxDent > 0 || Boolean(tel.detached);

  return (
    <WidgetFrame
      title={tr('widget.tires.title')}
      accentWord={tr('widget.tires.accent')}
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
          {sameCompound
            ? tr('widget.tires.allCompound', { cmp: frontCmp.short })
            : tr('widget.tires.frontCompound', { cmp: frontCmp.short })}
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
            {tr('widget.tires.rearCompound', { cmp: rearCmp.short })}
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
          {tel.detached
            ? tr('widget.tires.detached')
            : maxDent >= 2
              ? tr('widget.tires.heavyDmg')
              : maxDent === 1
                ? tr('widget.tires.lightDmg')
                : tr('widget.tires.clean')}
        </span>
      </div>

      {/* 2x2 Per-Corner Tyre + Carcass + Brake Disc Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
        {tel.tires.map((t, i) => {
          const wear = Math.max(0, Math.min(100, Math.round(tel.tireWear[i] ?? 100)));
          const carcass = tel.tireCarcass?.[i];
          const hasCore = carcass != null && Number.isFinite(carcass) && carcass > 0;
          const estimate = tel.tireEstimateC?.[i];
          const primary = displayedTyreTemp(tel, i);
          const kpa = tel.tirePressureKpa?.[i];
          const pressure = kpa ?? tel.tirePress[i];
          const c = tireColor(primary, tel.tireOptimal?.[i]);
          const brkT = tel.brakeTemps?.[i];
          const hasBrake = brkT != null && Number.isFinite(brkT) && brkT > 0;
          const brkColor = hasBrake ? brakeDiscColor(brkT) : 'var(--tx-2)';
          const brkFill = hasBrake ? Math.max(8, Math.min(100, (brkT / 850) * 100)) : 0;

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
              {hasBrake && (
                <div
                  title={tr('widget.tires.brakeTitle', { temp: Math.round(brkT) })}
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

              <div style={{ minWidth: 0, flex: 1, whiteSpace: 'nowrap' }}>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 9.5, color: 'var(--tx-2)', fontWeight: 700 }}>
                    {CORNER_LABELS[i]}
                  </span>
                  <span className="mono" style={{ fontSize: 9.5, color: 'var(--tx-2)' }}>
                    {wear}%
                  </span>
                </div>
                <div className="mono" style={{ fontSize: 15, fontWeight: 800, color: c, lineHeight: 1.15 }}
                  title={estimate != null ? tr('widget.tires.estTitle', { core: carcass?.toFixed(1) ?? '--', surf: t.toFixed(1) }) : undefined}>
                  {estimate != null ? `≈${estimate.toFixed(1)}°C` : primary > 0 ? Math.round(primary) + '°' : '--'}
                  {estimate == null && primary > 0 && (
                    <span style={{ fontSize: 9, color: 'var(--tx-2)', marginLeft: 3 }}>
                      {hasCore ? tr('widget.tires.core') : tr('widget.tires.surf')}
                    </span>
                  )}
                </div>
                <div className="mono" style={{ fontSize: 9.5, color: 'var(--tx-2)', marginTop: 1 }}>
                  {estimate == null && hasCore && t > 0 && <div>{tr('widget.tires.surf')} {Math.round(t)}°</div>}
                  <div>{pressure > 0 && Number.isFinite(pressure) ? pressure.toFixed(1) : '--'} {kpa != null ? 'kPa' : 'psi'}</div>
                  {hasBrake && (
                    <div style={{ color: brkColor }}>B {brkT.toFixed(1)}°C</div>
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
            {tr('widget.tires.body')}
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
  const { locale, t } = useT();
  const tel = useTelemetry(4);
  const w = tel.weather;
  const hasWeather = w != null;
  const rainingPct = hasWeather ? Math.round(w.raining * 100) : 0;
  const wetnessPct = hasWeather ? Math.round(w.avgWetness * 100) : 0;
  const wet = hasWeather ? wetnessLabel(w.avgWetness, locale) : { label: '--', color: 'var(--tx-2)' };
  const trackTemp = hasWeather ? Math.round(w.trackTempC) : null;
  const airTemp = hasWeather ? Math.round(w.airTempC) : null;
  const windKmh = hasWeather ? Math.round(w.windSpeedMs * 3.6) : null;
  const sky = hasWeather ? skyLabel(w.cloudCoverage, locale) : '--';
  const grip = hasWeather ? gripLevelLabel(w.trackGripLevel, locale) : '--';

  const sectorFlags = w?.sectorFlags ?? [0, 0, 0];
  const yellowSectors = hasWeather
    ? (sectorFlags.map((f, i) => (f === 1 ? `S${i + 1}` : null)).filter(Boolean) as string[])
    : [];
  const redFlag = hasWeather && w.yellowFlagState === 7;
  const fcy = hasWeather && w.yellowFlagState > 0 && !redFlag;
  const hasYellow = fcy || yellowSectors.length > 0;

  return (
    <WidgetFrame
      title={t('widget.weather.title')}
      accentWord={t('widget.weather.accent')}
      tag={
        !hasWeather
          ? t('widget.weather.noData')
          : redFlag
            ? t('widget.weather.redFlag')
            : fcy
              ? 'FCY'
              : hasYellow
                ? yellowSectors.join('/')
                : wet.label
      }
      style={
        redFlag
          ? { borderColor: 'rgba(255,59,70,0.85)' }
          : hasYellow
            ? { borderColor: 'rgba(245,183,0,0.85)' }
            : undefined
      }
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
          background: !hasWeather
            ? 'rgba(255,255,255,0.05)'
            : redFlag
              ? 'rgba(255,59,70,0.22)'
              : hasYellow
                ? 'rgba(245,183,0,0.22)'
                : 'rgba(46,230,160,0.10)',
          color: !hasWeather
            ? 'var(--tx-2)'
            : redFlag
              ? '#ff3b46'
              : hasYellow
                ? '#f5b700'
                : 'var(--good)',
          border: `1px solid ${
            !hasWeather
              ? 'rgba(255,255,255,0.10)'
              : redFlag
                ? 'rgba(255,59,70,0.65)'
                : hasYellow
                  ? 'rgba(245,183,0,0.65)'
                  : 'rgba(46,230,160,0.28)'
          }`,
        }}
      >
        <span>
          {!hasWeather
            ? t('widget.weather.noWeatherData')
            : redFlag
              ? t('widget.weather.raceHaltRed')
              : fcy
                ? t('widget.weather.fcyFull')
                : hasYellow
                  ? t('widget.weather.yellowSectors', { sectors: yellowSectors.join(' ') })
                  : t('widget.weather.greenClear')}
        </span>
        <span style={{ color: wet.color }}>{wet.label}</span>
      </div>

      {/* Rain & Wetness bars */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
        <div>
          <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9.5, color: 'var(--tx-2)', marginBottom: 3 }}>
            <span>{t('widget.weather.rain')}</span>
            <b style={{ color: rainingPct > 5 ? '#3898ff' : 'var(--tx-1)' }}>{hasWeather ? `${rainingPct}%` : '--'}</b>
          </div>
          <div className="bar-track" style={{ height: 5 }}>
            <div className="bar-fill" style={{ width: `${rainingPct}%`, background: '#3898ff' }} />
          </div>
        </div>
        <div>
          <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9.5, color: 'var(--tx-2)', marginBottom: 3 }}>
            <span>{t('widget.weather.wetness')}</span>
            <b style={{ color: wet.color }}>{hasWeather ? `${wetnessPct}%` : '--'}</b>
          </div>
          <div className="bar-track" style={{ height: 5 }}>
            <div className="bar-fill" style={{ width: `${wetnessPct}%`, background: '#00e5ff' }} />
          </div>
        </div>
      </div>

      {/* 4 Environment readouts */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 5 }}>
        {[
          { k: t('widget.weather.trk'), v: trackTemp != null ? `${trackTemp}°` : '--' },
          { k: t('widget.weather.air'), v: airTemp != null ? `${airTemp}°` : '--' },
          { k: t('widget.weather.wind'), v: windKmh != null ? `${windKmh}k` : '--' },
          { k: t('widget.weather.grip'), v: grip },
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
        {t('widget.weather.sky')} {sky}
      </div>
    </WidgetFrame>
  );
}

/* =================== 3. LMU TRACK LIMITS & LIFT-AND-COAST =================== */
export function LmuRaceCraftWidget() {
  const { t } = useT();
  const tel = useTelemetry(12);
  const steps = tel.trackLimitsSteps;
  const limit = tel.trackLimitsPerPenalty;
  const unit = tel.trackLimitsPerPoint;
  const tl = steps != null && steps >= 0 && steps < 255 &&
    limit != null && limit > 0 && limit < 255 && unit != null && unit > 0 && unit < 255
    ? computeTrackLimitsSummary(steps, limit, unit) : null;
  const progress = tel.liftAndCoastPct;
  const lico = progress != null && progress >= 0 && progress <= 100 ? progress : null;
  const coasting = tel.speed > 30 && tel.gear > 0 && !tel.speedLimiterActive &&
    tel.throttle < 0.02 && tel.brake < 0.02 && (tel.clutch ?? 0) < 0.1;
  const tlColor = !tl ? 'var(--tx-2)' :
    tl.severity === 'danger' ? '#ff3b46' : tl.severity === 'warn' ? '#ffb020' : '#2ee6a0';
  const totalSlots = tl && limit ? Math.min(12, limit) : 0;
  const points = tl ? Number(tl.points.toFixed(2)) + ' / ' + Number(tl.maxPoints.toFixed(2)) + ' PTS' : '--';

  return (
    <WidgetFrame
      title={t('widget.lmu_hud.title')}
      accentWord={t('widget.lmu_hud.accent')}
      tag={tl?.severity === 'danger' ? t('widget.lmu_hud.penaltyRisk') : points}
      style={tl?.severity === 'danger' ? { borderColor: 'rgba(255,59,70,0.85)' } : undefined}
    >
      {/* Track Limits Penalty Meter */}
      <div style={{ marginBottom: 9 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }}>
          <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--tx-2)' }}>
            {t('widget.lmu_hud.trackLimits')}
          </span>
          <span
            className={`mono${tl?.severity === 'danger' ? ' brake-pulse' : ''}`}
            style={{
              fontSize: 11,
              fontWeight: 800,
              color: tlColor,
              padding: tl?.severity === 'danger' ? '1px 6px' : 0,
              borderRadius: 4,
              background: tl?.severity === 'danger' ? 'rgba(255,59,70,0.18)' : 'transparent',
            }}
          >
            {points}
          </span>
        </div>

        <div style={{ display: 'flex', gap: 3 }}>
          {totalSlots > 0 ? Array.from({ length: totalSlots }).map((_, i) => {
            const fraction = Math.min(1, Math.max(0, (tl?.ratio ?? 0) * totalSlots - i));
            const slotColor =
              i >= totalSlots - 1 ? '#ff3b46' : i >= Math.floor(totalSlots / 2) ? '#ffb020' : '#2ee6a0';
            return (
              <div
                key={i}
                style={{
                  flex: 1,
                  height: 8,
                  borderRadius: 2.5,
                  background: 'linear-gradient(to right, ' + slotColor + ' ' + fraction * 100 + '%, rgba(255,255,255,0.08) 0)',
                }}
              />
            );
          }) : (
            <div style={{ flex: 1, height: 8, borderRadius: 2.5, background: 'rgba(255,255,255,0.06)' }} />
          )}
        </div>
      </div>

      {/* Lift & Coast (LiCo) Progress Bar */}
      <div style={{ marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--tx-2)' }}>
            {t('widget.lmu_hud.liftAndCoast')}
          </span>
          <span
            className="mono"
            style={{ fontSize: 11, fontWeight: 700, color: coasting || (lico ?? 0) > 0 ? 'var(--accent)' : 'var(--tx-2)' }}
          >
            {coasting && t('widget.lmu_hud.coast')}
            {lico == null ? '--' : lico + '%'}
          </span>
        </div>
        <div className="bar-track" style={{ height: 6 }}>
          <div
            className="bar-fill"
            style={{
              width: `${lico ?? 0}%`,
              background: 'linear-gradient(90deg, var(--accent-dim), var(--accent))',
              boxShadow: (lico ?? 0) > 10 ? '0 0 8px var(--accent-glow)' : 'none',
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
          {tel.lapInvalidated == null
            ? t('widget.lmu_hud.lapUnknown')
            : tel.lapInvalidated
              ? t('widget.lmu_hud.lapInvalid')
              : t('widget.lmu_hud.lapValid')}
        </span>
        {tel.speedLimiterActive && (
          <span style={{ padding: '2px 6px', borderRadius: 4, background: 'rgba(245,183,0,0.22)', color: '#f5b700' }}>
            {t('widget.lmu_hud.pitLimiter')}
          </span>
        )}
        {tel.overheating && (
          <span style={{ padding: '2px 6px', borderRadius: 4, background: 'rgba(255,59,70,0.24)', color: '#ff3b46' }}>
            {t('widget.lmu_hud.overheat')}
          </span>
        )}
      </div>
    </WidgetFrame>
  );
}
