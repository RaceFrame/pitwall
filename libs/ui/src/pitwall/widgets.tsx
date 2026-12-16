/* ============================================================
   PITWALL — the five live telemetry widgets (+ a bonus Relative)
   and the catalog metadata used by the library / editor.
   ============================================================ */
import type { ComponentType } from 'react';
import { type IconName } from './icons';
import { WidgetFrame } from './WidgetFrame';
import { fmtTime, tireColor, useTelemetry } from './telemetry';
import { InputsWidget } from './ProInputsWidget';
import { BrakeIndicatorWidget } from './BrakeIndicatorWidget';
import {
  RadarWidget,
  RelativeWidget,
  StandingsWidget,
  TrackMapWidget,
} from './multicarWidgets';

export { InputsWidget } from './ProInputsWidget';
export { BrakeIndicatorWidget } from './BrakeIndicatorWidget';
export {
  RadarWidget,
  RelativeWidget,
  StandingsWidget,
  TrackMapWidget,
} from './multicarWidgets';

/* =================== 2. TIRES =================== */
export function TiresWidget() {
  const tel = useTelemetry(8);
  const labels = ['FL', 'FR', 'RL', 'RR'];
  return (
    <WidgetFrame title="Tyres" accentWord="TEMP" tag="°C">
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        {tel.tires.map((t, i) => {
          const c = tireColor(t);
          return (
            <div
              key={i}
              style={{
                background: 'rgba(255,255,255,0.03)',
                borderRadius: 8,
                padding: 8,
                display: 'flex',
                gap: 9,
                alignItems: 'center',
              }}
            >
              <div
                style={{
                  position: 'relative',
                  width: 26,
                  height: 38,
                  borderRadius: 4,
                  background: '#1a1d24',
                  overflow: 'hidden',
                  flex: '0 0 26px',
                  border: '1px solid rgba(255,255,255,0.08)',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: `linear-gradient(0deg, ${c} ${t - 60}%, transparent ${t - 60}%)`,
                    opacity: 0.85,
                  }}
                />
                {[0.33, 0.66].map((g) => (
                  <div
                    key={g}
                    style={{ position: 'absolute', left: 0, right: 0, top: `${g * 100}%`, height: 1, background: 'rgba(0,0,0,0.4)' }}
                  />
                ))}
              </div>
              <div>
                <div style={{ fontSize: 10, color: 'var(--tx-2)', fontWeight: 700, letterSpacing: '0.1em' }}>{labels[i]}</div>
                <div className="mono" style={{ fontSize: 17, fontWeight: 700, color: c, lineHeight: 1.1 }}>
                  {Math.round(t)}°
                </div>
                <div className="mono" style={{ fontSize: 10, color: 'var(--tx-2)' }}>
                  {tel.tirePress[i].toFixed(1)} psi · {Math.round(tel.tireWear[i])}%
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </WidgetFrame>
  );
}

/* =================== 4. DELTA (Esports Pro Delta Bar) =================== */
export function DeltaWidget() {
  const tel = useTelemetry(20);
  const d = tel.delta;
  const ahead = d <= 0;
  const mag = Math.min(1, Math.abs(d) / 1.0);
  const barColor = ahead ? 'var(--good)' : 'var(--bad)';
  const estLap = tel.bestLap > 0 ? Math.max(0, tel.bestLap + d) : null;

  return (
    <WidgetFrame title="Delta" accentWord="LAP" tag={tel.lapInvalidated ? 'OFF TRACK' : `L${tel.lap}`}>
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
            textShadow: ahead
              ? '0 0 14px rgba(46,230,160,0.32)'
              : '0 0 14px rgba(255,59,70,0.32)',
          }}
        >
          {ahead ? '−' : '+'}
          {Math.abs(d).toFixed(3)}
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
              OFF TRACK
            </span>
          ) : (
            <>
              <div style={{ fontSize: 8.5, letterSpacing: '0.12em', color: 'var(--tx-2)', fontWeight: 700 }}>
                EST LAP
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
            left: ahead ? `${50 - mag * 50}%` : '50%',
            width: `${mag * 50}%`,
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
          BEST <b style={{ color: 'var(--accent)' }}>{fmtTime(tel.bestLap)}</b>
        </span>
        <span>
          LAST <b style={{ color: 'var(--tx-0)' }}>{fmtTime(tel.lastLap)}</b>
        </span>
      </div>
    </WidgetFrame>
  );
}

/* =================== 5. FUEL =================== */
export function FuelWidget() {
  const tel = useTelemetry(4);
  const pct = Math.min(1, tel.fuel / 60);
  const enough = tel.lapsLeft >= 8;
  return (
    <WidgetFrame title="Fuel" accentWord="CALC" tag="STRATEGY">
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', marginBottom: 12 }}>
        <div>
          <div className="mono" style={{ fontSize: 34, fontWeight: 800, lineHeight: 1, color: 'var(--tx-0)' }}>
            {tel.fuel.toFixed(1)}
            <span style={{ fontSize: 15, color: 'var(--tx-2)' }}>L</span>
          </div>
          <div style={{ fontSize: 10, color: 'var(--tx-2)', letterSpacing: '0.1em', marginTop: 3 }}>IN TANK</div>
        </div>
        <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
          <div
            className="mono"
            style={{ fontSize: 22, fontWeight: 800, color: enough ? 'var(--good)' : 'var(--warn)', lineHeight: 1 }}
          >
            {tel.lapsLeft}
          </div>
          <div style={{ fontSize: 10, color: 'var(--tx-2)', letterSpacing: '0.1em' }}>LAPS LEFT</div>
        </div>
      </div>
      <div className="bar-track" style={{ height: 8 }}>
        <div
          className="bar-fill"
          style={{
            width: `${pct * 100}%`,
            background: enough ? 'linear-gradient(90deg,var(--accent-dim),var(--accent))' : 'var(--warn)',
          }}
        />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10, fontSize: 11 }}>
        <span className="mono" style={{ color: 'var(--tx-2)' }}>
          /LAP <b style={{ color: 'var(--tx-0)' }}>{tel.fuelPerLap.toFixed(2)}L</b>
        </span>
        <span className="mono" style={{ color: 'var(--tx-2)' }}>
          TO FINISH <b style={{ color: enough ? 'var(--good)' : 'var(--bad)' }}>{enough ? '+3.2L' : '−4.8L'}</b>
        </span>
      </div>
    </WidgetFrame>
  );
}

/* =================== 6. ENERGY & HYBRID (LMU) =================== */
export function EnergyWidget() {
  const tel = useTelemetry(8);
  const ve = Math.max(0, Math.min(100, tel.virtualEnergyPct));
  const soc = Math.max(0, Math.min(100, tel.socPct));
  const modeMeta =
    tel.motorState === 'regen'
      ? { label: `REGEN ${Math.round(tel.regenKw)} kW`, color: 'var(--good)' }
      : tel.motorState === 'propulsion'
        ? { label: 'DEPLOY', color: 'var(--accent)' }
        : tel.motorState === 'inactive'
          ? { label: 'IDLE', color: 'var(--tx-2)' }
          : { label: 'ICE', color: 'var(--tx-2)' };
  return (
    <WidgetFrame title="Energy" accentWord="HYBRID" tag={modeMeta.label}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 }}>
        <div>
          <div style={{ fontSize: 10, color: 'var(--tx-2)', letterSpacing: '0.1em', fontWeight: 700 }}>VIRTUAL ENERGY</div>
          <div className="mono" style={{ fontSize: 32, fontWeight: 800, lineHeight: 1.05, color: ve < 15 ? 'var(--warn)' : '#f5b700' }}>
            {ve.toFixed(1)}
            <span style={{ fontSize: 14, color: 'var(--tx-2)' }}>%</span>
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 10, color: 'var(--tx-2)', letterSpacing: '0.1em', fontWeight: 700 }}>BATTERY SoC</div>
          <div className="mono" style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.05, color: modeMeta.color }}>
            {Math.round(soc)}
            <span style={{ fontSize: 12, color: 'var(--tx-2)' }}>%</span>
          </div>
        </div>
      </div>

      <div className="bar-track" style={{ height: 8, marginBottom: 8 }}>
        <div
          className="bar-fill"
          style={{
            width: `${ve}%`,
            background: ve < 15 ? 'var(--warn)' : 'linear-gradient(90deg, #b58300, #f5b700)',
          }}
        />
      </div>

      <div className="bar-track" style={{ height: 6 }}>
        <div
          className="bar-fill"
          style={{
            width: `${soc}%`,
            background: tel.motorState === 'regen' ? 'var(--good)' : 'linear-gradient(90deg, var(--accent-dim), var(--accent))',
          }}
        />
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 9, fontSize: 11 }}>
        <span className="mono" style={{ color: 'var(--tx-2)' }}>
          FUEL <b style={{ color: 'var(--tx-0)' }}>{tel.fuel.toFixed(1)}L</b>
        </span>
        <span className="mono" style={{ color: 'var(--tx-2)' }}>
          MAP <b style={{ color: 'var(--accent)' }}>M{tel.motorMap}</b>
        </span>
      </div>
    </WidgetFrame>
  );
}

/* =================== 7. ELECTRONICS (TC / ABS / BB) =================== */
export function ElectronicsWidget() {
  const tel = useTelemetry(12);
  const tiles = [
    { label: 'TC', value: String(tel.tc), active: tel.tcActive, color: '#ffb020' },
    { label: 'TC SLIP', value: String(tel.tcSlip), active: false, color: 'var(--tx-0)' },
    { label: 'TC CUT', value: String(tel.tcCut), active: false, color: 'var(--tx-0)' },
    { label: 'ABS', value: String(tel.abs), active: tel.absActive, color: '#ff3b46' },
    { label: 'BIAS', value: `${tel.brakeBiasPct.toFixed(1)}%`, active: false, color: 'var(--accent)' },
    { label: 'MAP', value: `M${tel.motorMap}`, active: false, color: 'var(--good)' },
  ];
  return (
    <WidgetFrame
      title="Electronics"
      accentWord="CAR"
      tag={tel.absActive ? 'ABS' : tel.tcActive ? 'TC' : 'LIVE'}
    >
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 7 }}>
        {tiles.map((t) => (
          <div
            key={t.label}
            style={{
              background: t.active ? 'rgba(255,176,32,0.16)' : 'rgba(255,255,255,0.03)',
              border: `1px solid ${t.active ? t.color : 'rgba(255,255,255,0.06)'}`,
              borderRadius: 7,
              padding: '6px 8px',
            }}
          >
            <div style={{ fontSize: 9, letterSpacing: '0.11em', color: 'var(--tx-2)', fontWeight: 700 }}>{t.label}</div>
            <div className="mono" style={{ fontSize: 16, fontWeight: 800, color: t.color, lineHeight: 1.15, marginTop: 2 }}>
              {t.value}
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
  icon: IconName;
  cat: string;
  desc: string;
  Comp: ComponentType;
  /** Design width in px on the overlay canvas. */
  w: number;
  popular: boolean;
}

export const WIDGET_CATALOG: WidgetCatalogEntry[] = [
  { id: 'inputs', name: 'Pro Inputs & RPM', icon: 'inputs', cat: 'Driving', desc: '60fps pedal trace with Ghost look-ahead, RPM shift lights, gear, wheel & live bars.', Comp: InputsWidget, w: 410, popular: true },
  { id: 'brake', name: 'Brake Coach', icon: 'speed', cat: 'Driving', desc: 'Reference brake point countdown, pressure match & live speed/gear vs reference.', Comp: BrakeIndicatorWidget, w: 320, popular: true },
  { id: 'radar', name: 'Proximity Radar', icon: 'live', cat: 'Driving', desc: '360° blind-spot radar with dynamic left/right side-by-side danger arcs.', Comp: RadarWidget, w: 210, popular: true },
  { id: 'delta', name: 'Delta Bar', icon: 'delta', cat: 'Timing', desc: 'Esports delta bar, predicted lap time & off-track alert vs best lap.', Comp: DeltaWidget, w: 300, popular: true },
  { id: 'relative', name: 'Multiclass Relative', icon: 'grid', cat: 'Timing', desc: 'Cars immediately ahead & behind on track with HYP/P2/GT3 badges & lap flags.', Comp: RelativeWidget, w: 304, popular: true },
  { id: 'standings', name: 'Live Standings', icon: 'trophy', cat: 'Timing', desc: 'Multiclass leaderboard with overall/class rank, best laps, gaps & pit status.', Comp: StandingsWidget, w: 336, popular: true },
  { id: 'map', name: 'Live Track Map', icon: 'map', cat: 'Track', desc: 'Real circuit outline with live class-colored positions for the entire field.', Comp: TrackMapWidget, w: 248, popular: true },
  { id: 'tires', name: 'Tyre Temps', icon: 'tire', cat: 'Car', desc: 'Per-corner surface temp, pressure & wear, colour-coded.', Comp: TiresWidget, w: 248, popular: true },
  { id: 'fuel', name: 'Fuel Calc', icon: 'fuel', cat: 'Strategy', desc: 'Tank level, per-lap burn & laps-to-finish margin.', Comp: FuelWidget, w: 248, popular: true },
  { id: 'energy', name: 'Energy & Hybrid', icon: 'bolt', cat: 'Strategy', desc: 'LMU virtual energy, battery SoC & live hybrid deploy/regen.', Comp: EnergyWidget, w: 248, popular: true },
  { id: 'electronics', name: 'Electronics', icon: 'chip', cat: 'Car', desc: 'Live TC, TC Slip/Cut, ABS, brake bias & motor map.', Comp: ElectronicsWidget, w: 248, popular: true },
];
