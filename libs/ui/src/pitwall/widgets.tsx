/* ============================================================
   PITWALL — the five live telemetry widgets (+ a bonus Relative)
   and the catalog metadata used by the library / editor.
   ============================================================ */
import { memo, type ComponentType } from 'react';
import { formatSessionClock, type TranslationKey } from '@pitwall/core';
import { type IconName } from './icons';
import { useT } from './i18n';
import { WidgetFrame } from './WidgetFrame';
import { referenceDelta, useOptionalReferenceLap } from './referenceLap';
import { fmtTime, useTelemetry } from './telemetry';
import { InputsWidget } from './ProInputsWidget';
import { BrakeIndicatorWidget } from './BrakeIndicatorWidget';
import {
  RadarWidget,
  RelativeWidget,
  StandingsWidget,
  TrackMapWidget,
} from './multicarWidgets';
import {
  LmuRaceCraftWidget,
  TiresWidget,
  WeatherFlagsWidget,
} from './enduranceWidgets';

export { InputsWidget } from './ProInputsWidget';
export { BrakeIndicatorWidget } from './BrakeIndicatorWidget';
export {
  RadarWidget,
  RelativeWidget,
  StandingsWidget,
  TrackMapWidget,
} from './multicarWidgets';
export {
  LmuRaceCraftWidget,
  TiresWidget,
  WeatherFlagsWidget,
} from './enduranceWidgets';

// Keep this inside the widget body. Frameless layouts hide the header.
const TimingClock = memo(function TimingClock({ seconds }: { seconds?: number }) {
  const { t } = useT();
  const clock = formatSessionClock(seconds);
  if (!clock) return null;
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5, lineHeight: 1.1 }}>
      <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--tx-1)' }}>
        {t('overlay.timeLeft')}
      </span>
      <b className="mono" style={{ fontSize: 16, color: (seconds ?? 0) <= 60 ? '#f5b700' : 'var(--accent)' }}>{clock}</b>
    </div>
  );
});

/* =================== 4. DELTA (Esports Pro Delta Bar) =================== */
export function DeltaWidget() {
  const { t } = useT();
  const tel = useTelemetry(60);
  const ref = useOptionalReferenceLap();
  const pinned = ref?.pinned ? ref : null;
  const delta = referenceDelta(pinned,tel);
  const hasDelta = delta != null;
  const d = delta ?? 0;
  const best = pinned ? pinned.lapTimeMs / 1000 : tel.bestLap;
  const ahead = d <= 0;
  const mag = hasDelta ? Math.min(1, Math.abs(d) / 1.0) : 0;
  const barColor = !hasDelta ? 'var(--tx-2)' : ahead ? 'var(--good)' : 'var(--bad)';
  const estLap = hasDelta && best > 0 ? Math.max(0, best + d) : null;

  return (
    <WidgetFrame
      title={t('widget.delta.title')}
      accentWord={t('widget.delta.accent')}
      tag={tel.lapInvalidated ? t('widget.delta.offTrack') : `L${tel.lap}`}
    >
      <TimingClock seconds={tel.sessionRemainingSec} />
      {/* Top row: Big Delta + Estimated Lap / Invalid pill */}
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 }}>
        <div
          className="mono"
          style={{
            fontSize: 32,
            fontWeight: 900,
            letterSpacing: '-0.03em',
            color: barColor,
            lineHeight: 0.95,
            textShadow: !hasDelta
              ? 'none'
              : ahead
                ? '0 0 14px rgba(46,230,160,0.32)'
                : '0 0 14px rgba(255,59,70,0.32)',
          }}
        >
          {hasDelta ? `${ahead ? '−' : '+'}${Math.abs(d).toFixed(3)}` : '---'}
        </div>

        <div style={{ textAlign: 'right' }}>
          {tel.lapInvalidated ? (
            <span
              className="mono"
              style={{
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: '0.1em',
                padding: '2px 7px',
                borderRadius: 4,
                background: 'rgba(255,59,70,0.22)',
                color: '#ff3b46',
                border: '1px solid rgba(255,59,70,0.6)',
              }}
            >
              {t('widget.delta.offTrack')}
            </span>
          ) : (
            <>
              <div style={{ fontSize: 8.5, letterSpacing: '0.12em', color: 'var(--tx-2)', fontWeight: 700 }}>
                {t('widget.delta.estLap')}
              </div>
              <div className="mono" style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--tx-0)' }}>
                {estLap != null ? fmtTime(estLap) : '--:--.---'}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Bidirectional esports bar with ±0.25/0.5/0.75 tick marks */}
      <div
        className="bar-track"
        style={{
          height: 10,
          position: 'relative',
          borderRadius: 4,
          background: 'rgba(255,255,255,0.08)',
        }}
      >
        {[25, 75].map((pct) => (
          <div
            key={pct}
            style={{
              position: 'absolute',
              left: `${pct}%`,
              top: 1,
              bottom: 1,
              width: 1,
              background: 'rgba(255,255,255,0.12)',
            }}
          />
        ))}
        <div
          className="bar-fill"
          style={{
            position: 'absolute',
            height: '100%',
            background: ahead
              ? 'linear-gradient(270deg, rgba(46,230,160,0.55), #2ee6a0)'
              : 'linear-gradient(90deg, rgba(255,59,70,0.55), #ff3b46)',
            boxShadow: ahead ? '0 0 10px rgba(46,230,160,0.5)' : '0 0 10px rgba(255,59,70,0.5)',
            left: ahead ? '0%' : '50%',
            width: '50%',
            transformOrigin: ahead ? 'right' : 'left',
            transform: `scaleX(${mag})`,
            transition: 'none',
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: -1,
            bottom: -1,
            width: 2,
            marginLeft: -1,
            background: '#ffffff',
          }}
        />
      </div>

      {/* Compact timing footer */}
      <div
        className="mono"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          marginTop: 7,
          fontSize: 10.5,
          color: 'var(--tx-2)',
        }}
      >
        <span>
          {pinned?.label ?? t('widget.delta.best')} <b style={{ color: 'var(--accent)' }}>{fmtTime(best > 0 ? best : null)}</b>
        </span>
        <span>
          {t('widget.delta.last')} <b style={{ color: 'var(--tx-0)' }}>{fmtTime(tel.lastLap > 0 ? tel.lastLap : null)}</b>
        </span>
      </div>
    </WidgetFrame>
  );
}

/* =================== 5. FUEL =================== */
export function FuelWidget() {
  const { t } = useT();
  const tel = useTelemetry(4);
  const pct = tel.fuelCapacity && tel.fuelCapacity > 0
    ? Math.max(0, Math.min(1, tel.fuel / tel.fuelCapacity)) : null;
  const calibrated = tel.fuelPerLap > 0;
  const low = calibrated && tel.lapsLeft < 2;
  return (
    <WidgetFrame title={t('widget.fuel.title')} accentWord={t('widget.fuel.accent')} tag={t('widget.fuel.tag')}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', marginBottom: 12 }}>
        <div>
          <div className="mono" style={{ fontSize: 34, fontWeight: 800, lineHeight: 1, color: 'var(--tx-0)' }}>
            {tel.fuel.toFixed(1)}
            <span style={{ fontSize: 15, color: 'var(--tx-2)' }}>L</span>
          </div>
          <div style={{ fontSize: 10, color: 'var(--tx-2)', letterSpacing: '0.1em', marginTop: 3 }}>{t('widget.fuel.inTank')}</div>
        </div>
        <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
          <div
            className="mono"
            style={{ fontSize: 22, fontWeight: 800, color: low ? 'var(--warn)' : 'var(--tx-0)', lineHeight: 1 }}
          >
            {calibrated ? tel.lapsLeft : '--'}
          </div>
          <div style={{ fontSize: 10, color: 'var(--tx-2)', letterSpacing: '0.1em' }}>{t('widget.fuel.lapsLeft')}</div>
        </div>
      </div>
      {pct !== null && <div className="bar-track" style={{ height: 8 }}>
        <div
          className="bar-fill"
          style={{
            width: `${pct * 100}%`,
            background: low ? 'var(--warn)' : 'var(--accent)',
          }}
        />
      </div>}
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10, fontSize: 11 }}>
        <span className="mono" style={{ color: 'var(--tx-2)' }}>
          {t('widget.fuel.perLap')} <b style={{ color: 'var(--tx-0)' }}>{calibrated ? tel.fuelPerLap.toFixed(2) + 'L' : '--'}</b>
        </span>
        <span className="mono" style={{ color: 'var(--tx-2)' }}>
          {t('widget.fuel.capacity')} <b>{pct !== null ? tel.fuelCapacity?.toFixed(1) + 'L' : '--'}</b>
        </span>
      </div>
    </WidgetFrame>
  );
}

/* =================== 6. ENERGY & HYBRID (LMU) =================== */
export function EnergyWidget() {
  const { t } = useT();
  const tel = useTelemetry(8);
  const hasVe = tel.hasVirtualEnergy ?? tel.virtualEnergyPct > 0;
  const hasHybrid = tel.motorState !== 'unavailable' || tel.socPct > 0;
  const hasMap =
    tel.motorMap < 255 && (tel.motorMapMax != null ? tel.motorMapMax > 0 : tel.motorMap > 0);
  const ve = hasVe ? Math.max(0, Math.min(100, tel.virtualEnergyPct)) : 0;
  const soc = hasHybrid ? Math.max(0, Math.min(100, tel.socPct)) : 0;
  const modeMeta =
    tel.motorState === 'regen'
      ? { label: t('widget.energy.regen', { kw: Math.round(tel.regenKw) }), color: 'var(--good)' }
      : tel.motorState === 'propulsion'
        ? { label: t('widget.energy.deploy'), color: 'var(--accent)' }
        : tel.motorState === 'inactive'
          ? { label: t('widget.energy.idle'), color: 'var(--tx-2)' }
          : { label: t('widget.energy.ice'), color: 'var(--tx-2)' };
  return (
    <WidgetFrame title={t('widget.energy.title')} accentWord={t('widget.energy.accent')} tag={modeMeta.label}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 }}>
        <div>
          <div style={{ fontSize: 10, color: 'var(--tx-2)', letterSpacing: '0.1em', fontWeight: 700 }}>{t('widget.energy.virtualEnergy')}</div>
          <div
            className="mono"
            style={{
              fontSize: 32,
              fontWeight: 800,
              lineHeight: 1.05,
              color: !hasVe ? 'var(--tx-2)' : ve < 15 ? 'var(--warn)' : '#f5b700',
            }}
          >
            {hasVe ? (
              <>
                {ve.toFixed(1)}
                <span style={{ fontSize: 14, color: 'var(--tx-2)' }}>%</span>
              </>
            ) : (
              '--'
            )}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 10, color: 'var(--tx-2)', letterSpacing: '0.1em', fontWeight: 700 }}>{t('widget.energy.batterySoc')}</div>
          <div
            className="mono"
            style={{
              fontSize: 22,
              fontWeight: 800,
              lineHeight: 1.05,
              color: hasHybrid ? modeMeta.color : 'var(--tx-2)',
            }}
          >
            {hasHybrid ? (
              <>
                {Math.round(soc)}
                <span style={{ fontSize: 12, color: 'var(--tx-2)' }}>%</span>
              </>
            ) : (
              '--'
            )}
          </div>
        </div>
      </div>

      <div className="bar-track" style={{ height: 8, marginBottom: 8 }}>
        <div
          className="bar-fill"
          style={{
            width: `${hasVe ? ve : 0}%`,
            background: ve < 15 ? 'var(--warn)' : 'linear-gradient(90deg, #b58300, #f5b700)',
          }}
        />
      </div>

      <div className="bar-track" style={{ height: 6 }}>
        <div
          className="bar-fill"
          style={{
            width: `${hasHybrid ? soc : 0}%`,
            background: tel.motorState === 'regen' ? 'var(--good)' : 'linear-gradient(90deg, var(--accent-dim), var(--accent))',
          }}
        />
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 9, fontSize: 11 }}>
        <span className="mono" style={{ color: 'var(--tx-2)' }}>
          {t('widget.energy.fuel')} <b style={{ color: 'var(--tx-0)' }}>{tel.fuel.toFixed(1)}L</b>
        </span>
        <span className="mono" style={{ color: 'var(--tx-2)' }}>
          {t('widget.energy.map')} <b style={{ color: hasMap ? 'var(--accent)' : 'var(--tx-2)' }}>{hasMap ? `M${tel.motorMap}` : '--'}</b>
        </span>
      </div>
    </WidgetFrame>
  );
}

/* =================== 7. ELECTRONICS (TC / ABS / BB) =================== */
export function ElectronicsWidget() {
  const { t } = useT();
  const tel = useTelemetry(12);
  const avail = (val: number, max?: number) => val < 255 && (max == null || max > 0);
  const tcOn = avail(tel.tc, tel.tcMax);
  const tcSlipOn = avail(tel.tcSlip, tel.tcSlipMax);
  const tcCutOn = avail(tel.tcCut, tel.tcCutMax);
  const absOn = avail(tel.abs, tel.absMax);
  const mapOn = avail(tel.motorMap, tel.motorMapMax);
  const bbOn = tel.hasBrakeBias ?? true;
  const tiles = [
    { label: 'TC', value: tcOn ? String(tel.tc) : '--', active: tcOn && tel.tcActive, color: tcOn ? '#ffb020' : 'var(--tx-2)', activeBg: 'rgba(255,176,32,0.16)' },
    { label: 'TC SLIP', value: tcSlipOn ? String(tel.tcSlip) : '--', active: false, color: tcSlipOn ? 'var(--tx-0)' : 'var(--tx-2)', activeBg: 'transparent' },
    { label: 'TC CUT', value: tcCutOn ? String(tel.tcCut) : '--', active: false, color: tcCutOn ? 'var(--tx-0)' : 'var(--tx-2)', activeBg: 'transparent' },
    { label: 'ABS', value: absOn ? String(tel.abs) : '--', active: absOn && tel.absActive, color: absOn ? '#ff3b46' : 'var(--tx-2)', activeBg: 'rgba(255,59,70,0.18)' },
    { label: t('widget.electronics.bias'), value: bbOn ? `${tel.brakeBiasPct.toFixed(1)}%` : '--', active: false, color: bbOn ? 'var(--accent)' : 'var(--tx-2)', activeBg: 'transparent' },
    { label: t('widget.electronics.map'), value: mapOn ? `M${tel.motorMap}` : '--', active: false, color: mapOn ? 'var(--good)' : 'var(--tx-2)', activeBg: 'transparent' },
  ];
  return (
    <WidgetFrame
      title={t('widget.electronics.title')}
      accentWord={t('widget.electronics.accent')}
      tag={absOn && tel.absActive ? 'ABS' : tcOn && tel.tcActive ? 'TC' : t('widget.electronics.live')}
    >
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 7 }}>
        {tiles.map((tile) => (
          <div
            key={tile.label}
            style={{
              background: tile.active ? tile.activeBg : 'rgba(255,255,255,0.03)',
              border: `1px solid ${tile.active ? tile.color : 'rgba(255,255,255,0.06)'}`,
              borderRadius: 7,
              padding: '6px 8px',
            }}
          >
            <div style={{ fontSize: 9, letterSpacing: '0.11em', color: 'var(--tx-2)', fontWeight: 700 }}>{tile.label}</div>
            <div className="mono" style={{ fontSize: 16, fontWeight: 800, color: tile.color, lineHeight: 1.15, marginTop: 2 }}>
              {tile.value}
            </div>
          </div>
        ))}
      </div>
    </WidgetFrame>
  );
}

/** Catalog metadata for the widget library and the layout editor. */
export interface WidgetCatalogEntry {
  id: string;
  name: string;
  nameKey: TranslationKey;
  icon: IconName;
  cat: string;
  catKey: TranslationKey;
  desc: string;
  descKey: TranslationKey;
  Comp: ComponentType;
  /** Design width in px on the overlay canvas. */
  w: number;
  popular: boolean;
}

export const WIDGET_CATALOG: WidgetCatalogEntry[] = [
  { id: 'inputs', name: 'Pro Inputs & RPM', nameKey: 'widget.inputs.name', icon: 'inputs', cat: 'Driving', catKey: 'library.cat.Driving', desc: '60fps pedal trace with Ghost look-ahead, RPM shift lights, gear, wheel & live bars.', descKey: 'widget.inputs.desc', Comp: InputsWidget, w: 410, popular: true },
  { id: 'brake', name: 'Brake Coach', nameKey: 'widget.brake.name', icon: 'speed', cat: 'Driving', catKey: 'library.cat.Driving', desc: 'Reference brake point countdown, pressure match & live speed/gear vs reference.', descKey: 'widget.brake.desc', Comp: BrakeIndicatorWidget, w: 320, popular: false },
  { id: 'radar', name: 'Proximity Radar', nameKey: 'widget.radar.name', icon: 'live', cat: 'Driving', catKey: 'library.cat.Driving', desc: '360° blind-spot radar with dynamic left/right side-by-side danger arcs.', descKey: 'widget.radar.desc', Comp: RadarWidget, w: 210, popular: false },
  { id: 'delta', name: 'Delta Bar', nameKey: 'widget.delta.name', icon: 'delta', cat: 'Timing', catKey: 'library.cat.Timing', desc: 'Esports delta bar, predicted lap time & off-track alert vs best lap.', descKey: 'widget.delta.desc', Comp: DeltaWidget, w: 300, popular: true },
  { id: 'relative', name: 'Multiclass Relative', nameKey: 'widget.relative.name', icon: 'grid', cat: 'Timing', catKey: 'library.cat.Timing', desc: 'Cars immediately ahead & behind on track with HYP/P2/GT3 badges & lap flags.', descKey: 'widget.relative.desc', Comp: RelativeWidget, w: 304, popular: true },
  { id: 'standings', name: 'Live Standings', nameKey: 'widget.standings.name', icon: 'trophy', cat: 'Timing', catKey: 'library.cat.Timing', desc: 'Multiclass leaderboard with overall/class rank, best laps, gaps & pit status.', descKey: 'widget.standings.desc', Comp: StandingsWidget, w: 336, popular: false },
  { id: 'map', name: 'Live Track Map', nameKey: 'widget.map.name', icon: 'map', cat: 'Track', catKey: 'library.cat.Track', desc: 'Real circuit outline with live class-colored positions for the entire field.', descKey: 'widget.map.desc', Comp: TrackMapWidget, w: 248, popular: false },
  { id: 'tires', name: 'Tyres, Brakes & Damage', nameKey: 'widget.tires.name', icon: 'tire', cat: 'Car', catKey: 'library.cat.Car', desc: 'Surface + carcass temps, brake disc heat, compound badge, wear & 8-zone damage.', descKey: 'widget.tires.desc', Comp: TiresWidget, w: 276, popular: true },
  { id: 'weather', name: 'Weather & Flags', nameKey: 'widget.weather.name', icon: 'weather', cat: 'Track', catKey: 'library.cat.Track', desc: 'Live rain, track wetness, grip level, wind & sector/FCY flag alerts.', descKey: 'widget.weather.desc', Comp: WeatherFlagsWidget, w: 262, popular: false },
  { id: 'lmu_hud', name: 'LMU Track Limits & LiCo', nameKey: 'widget.lmu_hud.name', icon: 'flag', cat: 'Strategy', catKey: 'library.cat.Strategy', desc: 'Track-limit penalty points counter, lift-and-coast meter & overheat/pit alerts.', descKey: 'widget.lmu_hud.desc', Comp: LmuRaceCraftWidget, w: 268, popular: false },
  { id: 'fuel', name: 'Fuel Calc', nameKey: 'widget.fuel.name', icon: 'fuel', cat: 'Strategy', catKey: 'library.cat.Strategy', desc: 'Tank level, per-lap burn & estimated laps left.', descKey: 'widget.fuel.desc', Comp: FuelWidget, w: 248, popular: false },
  { id: 'energy', name: 'Energy & Hybrid', nameKey: 'widget.energy.name', icon: 'bolt', cat: 'Strategy', catKey: 'library.cat.Strategy', desc: 'LMU virtual energy, battery SoC & live hybrid deploy/regen.', descKey: 'widget.energy.desc', Comp: EnergyWidget, w: 248, popular: false },
  { id: 'electronics', name: 'Electronics', nameKey: 'widget.electronics.name', icon: 'chip', cat: 'Car', catKey: 'library.cat.Car', desc: 'Live TC, TC Slip/Cut, ABS, brake bias & motor map.', descKey: 'widget.electronics.desc', Comp: ElectronicsWidget, w: 248, popular: false },
];
