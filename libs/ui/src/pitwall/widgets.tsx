/* ============================================================
   PITWALL — the five live telemetry widgets (+ a bonus Relative)
   and the catalog metadata used by the library / editor.
   ============================================================ */
import { useEffect, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import { Icon, type IconName } from './icons';
import { WidgetFrame } from './WidgetFrame';
import { fmtTime, tireColor, useTelemetry } from './telemetry';

/* =================== 1. INPUTS (pedal trace) =================== */
export function InputsWidget({ compact }: { compact?: boolean } = {}) {
  const tel = useTelemetry(30);
  const histRef = useRef({ thr: [] as number[], brk: [] as number[], steer: [] as number[] });
  const [, force] = useState(0);
  useEffect(() => {
    const h = histRef.current;
    const N = 90;
    h.thr.push(tel.throttle);
    h.brk.push(tel.brake);
    h.steer.push(tel.steer);
    if (h.thr.length > N) {
      h.thr.shift();
      h.brk.shift();
      h.steer.shift();
    }
    force((n) => n + 1);
  }, [tel.t, tel.throttle, tel.brake, tel.steer]);
  const h = histRef.current;
  const W = 220;
  const H = compact ? 70 : 92;
  const path = (arr: number[], scale = 1, mid = 0) => {
    if (!arr.length) return '';
    const n = arr.length;
    return arr
      .map(
        (v, i) =>
          `${i === 0 ? 'M' : 'L'}${((i / (n - 1)) * W).toFixed(1)},${(H - (mid + v * scale) * H).toFixed(1)}`,
      )
      .join(' ');
  };
  return (
    <WidgetFrame title="Inputs" accentWord="PEDAL" tag={`G${tel.gear}`}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        height={H}
        preserveAspectRatio="none"
        style={{ display: 'block' }}
      >
        <defs>
          <linearGradient id="thrG" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#2ee6a0" stopOpacity="0.05" />
            <stop offset="1" stopColor="#2ee6a0" stopOpacity="0.35" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((g) => (
          <line key={g} x1="0" x2={W} y1={H * g} y2={H * g} stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
        ))}
        {h.thr.length > 1 && <path d={`${path(h.thr)} L${W},${H} L0,${H} Z`} fill="url(#thrG)" />}
        <path d={path(h.thr)} fill="none" stroke="#2ee6a0" strokeWidth="2" />
        <path d={path(h.brk)} fill="none" stroke="#ff3b46" strokeWidth="2" />
      </svg>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <Readout label="THR" value={`${Math.round(tel.throttle * 100)}%`} color="#2ee6a0" />
        <Readout label="BRK" value={`${Math.round(tel.brake * 100)}%`} color="#ff3b46" />
        <Readout label="STR" value={`${(tel.steer * 90).toFixed(0)}°`} color="var(--accent)" />
      </div>
    </WidgetFrame>
  );
}

function Readout({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div style={{ flex: 1, background: 'rgba(255,255,255,0.03)', borderRadius: 6, padding: '5px 8px' }}>
      <div style={{ fontSize: 9, letterSpacing: '0.12em', color: 'var(--tx-2)', fontWeight: 700 }}>{label}</div>
      <div className="mono" style={{ fontSize: 16, fontWeight: 700, color, lineHeight: 1.1 }}>
        {value}
      </div>
    </div>
  );
}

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

/* =================== 3. TRACK MAP =================== */
const TRACK_D =
  'M70,150 C70,80 120,40 200,40 C280,40 300,90 330,90 C370,90 380,50 420,55 C470,62 470,120 430,140 C390,160 360,140 320,160 C270,185 260,150 210,165 C150,182 130,160 100,200 C75,232 70,210 70,150 Z';

export function TrackMapWidget() {
  const tel = useTelemetry(30);
  const pathRef = useRef<SVGPathElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);
  useEffect(() => {
    const p = pathRef.current;
    const d = dotRef.current;
    // getTotalLength/getPointAtLength are unavailable in non-rendering
    // environments (e.g. jsdom under test); skip rather than throw.
    if (!p || !d || typeof p.getTotalLength !== 'function') return;
    const len = p.getTotalLength();
    const pt = p.getPointAtLength(tel.lapPhase * len);
    d.setAttribute('cx', String(pt.x));
    d.setAttribute('cy', String(pt.y));
  });
  return (
    <WidgetFrame title="Track" accentWord="MAP" tag={`LAP ${tel.lap}`}>
      <svg viewBox="40 20 420 200" width="100%" height="120" style={{ display: 'block' }}>
        <path d={TRACK_D} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="11" strokeLinejoin="round" />
        <path
          ref={pathRef}
          d={TRACK_D}
          fill="none"
          stroke="rgba(0,229,255,0.5)"
          strokeWidth="3"
          strokeLinejoin="round"
          strokeDasharray="2 6"
        />
        {/* start line */}
        <line x1="62" y1="150" x2="78" y2="150" stroke="#fff" strokeWidth="3" />
        {/* rivals */}
        <circle cx="320" cy="160" r="4" fill="var(--warn)" />
        <circle cx="200" cy="40" r="4" fill="var(--tx-1)" />
        <circle
          ref={dotRef}
          cx="70"
          cy="150"
          r="6"
          fill="var(--accent)"
          stroke="#04141a"
          strokeWidth="2"
          style={{ filter: 'drop-shadow(0 0 6px var(--accent-glow))' }}
        />
      </svg>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: 11 }}>
        <span className="mono" style={{ color: 'var(--tx-2)' }}>
          S1 <b style={{ color: 'var(--good)' }}>28.4</b>
        </span>
        <span className="mono" style={{ color: 'var(--tx-2)' }}>
          S2 <b style={{ color: 'var(--tx-0)' }}>31.9</b>
        </span>
        <span className="mono" style={{ color: 'var(--tx-2)' }}>
          S3 <b style={{ color: 'var(--warn)' }}>30.8</b>
        </span>
      </div>
    </WidgetFrame>
  );
}

/* =================== 4. DELTA =================== */
export function DeltaWidget() {
  const tel = useTelemetry(14);
  const d = tel.delta;
  const ahead = d < 0;
  const mag = Math.min(1, Math.abs(d) / 1.0);
  return (
    <WidgetFrame title="Delta" accentWord="LAP" tag="vs BEST">
      <div style={{ textAlign: 'center', padding: '4px 0 10px' }}>
        <div
          className="mono"
          style={{
            fontSize: 40,
            fontWeight: 800,
            letterSpacing: '-0.02em',
            color: ahead ? 'var(--good)' : 'var(--bad)',
            lineHeight: 1,
          }}
        >
          {ahead ? '−' : '+'}
          {Math.abs(d).toFixed(3)}
        </div>
        <div style={{ fontSize: 10, color: 'var(--tx-2)', letterSpacing: '0.16em', marginTop: 4 }}>
          {ahead ? 'GAINING' : 'LOSING'}
        </div>
      </div>
      <div className="bar-track" style={{ height: 8, position: 'relative' }}>
        <div style={{ position: 'absolute', left: '50%', top: -2, bottom: -2, width: 2, background: 'rgba(255,255,255,0.3)' }} />
        <div
          className="bar-fill"
          style={{
            position: 'absolute',
            height: '100%',
            background: ahead ? 'var(--good)' : 'var(--bad)',
            left: ahead ? `${50 - mag * 50}%` : '50%',
            width: `${mag * 50}%`,
          }}
        />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10, fontSize: 11 }}>
        <span className="mono" style={{ color: 'var(--tx-2)' }}>
          LAST <b style={{ color: 'var(--tx-0)' }}>{fmtTime(tel.lastLap)}</b>
        </span>
        <span className="mono" style={{ color: 'var(--tx-2)' }}>
          BEST <b style={{ color: 'var(--accent)' }}>{fmtTime(tel.bestLap)}</b>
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

/* =================== bonus: RELATIVE =================== */
export function RelativeWidget() {
  const rows = [
    { p: 'P3', n: 'M. VERLINDEN', car: '488 GT3', gap: '−2.41', cls: 'ahead' },
    { p: 'P4', n: 'YOU', car: '911 GT3 R', gap: '0.00', cls: 'you' },
    { p: 'P5', n: 'K. OYELARAN', car: 'M4 GT3', gap: '+1.08', cls: 'behind' },
    { p: 'P6', n: 'S. NAKAMURA', car: 'R8 LMS', gap: '+3.92', cls: 'behind' },
  ];
  return (
    <WidgetFrame title="Relative" accentWord="GAP" tag="LIVE">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {rows.map((r) => (
          <div
            key={r.p}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '5px 8px',
              borderRadius: 5,
              background: r.cls === 'you' ? 'rgba(0,229,255,0.12)' : 'rgba(255,255,255,0.02)',
              border: r.cls === 'you' ? '1px solid var(--accent-dim)' : '1px solid transparent',
            }}
          >
            <span className="mono" style={{ fontSize: 11, color: 'var(--tx-2)', width: 22 }}>
              {r.p}
            </span>
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                flex: 1,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                color: r.cls === 'you' ? 'var(--accent)' : 'var(--tx-0)',
              }}
            >
              {r.n}
            </span>
            <span style={{ fontSize: 10, color: 'var(--tx-2)' }}>{r.car}</span>
            <span
              className="mono"
              style={{
                fontSize: 12,
                fontWeight: 700,
                width: 48,
                textAlign: 'right',
                color: r.cls === 'ahead' ? 'var(--good)' : r.cls === 'behind' ? 'var(--warn)' : 'var(--tx-0)',
              }}
            >
              {r.gap}
            </span>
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
  { id: 'inputs', name: 'Pedal Inputs', icon: 'inputs', cat: 'Driving', desc: 'Throttle, brake & steering trace with live percentages.', Comp: InputsWidget, w: 248, popular: true },
  { id: 'tires', name: 'Tyre Temps', icon: 'tire', cat: 'Car', desc: 'Per-corner surface temp, pressure & wear, colour-coded.', Comp: TiresWidget, w: 248, popular: true },
  // TODO: re-enable the Track Map once the live position rendering works properly.
  // { id: 'map', name: 'Track Map', icon: 'map', cat: 'Track', desc: 'Live position, rivals & sector splits on the circuit.', Comp: TrackMapWidget, w: 248, popular: true },
  { id: 'delta', name: 'Lap Delta', icon: 'delta', cat: 'Timing', desc: 'Gain/loss vs your best lap, updated continuously.', Comp: DeltaWidget, w: 248, popular: true },
  { id: 'fuel', name: 'Fuel Calc', icon: 'fuel', cat: 'Strategy', desc: 'Tank level, per-lap burn & laps-to-finish margin.', Comp: FuelWidget, w: 248, popular: true },
  { id: 'energy', name: 'Energy & Hybrid', icon: 'bolt', cat: 'Strategy', desc: 'LMU virtual energy, battery SoC & live hybrid deploy/regen.', Comp: EnergyWidget, w: 248, popular: true },
  { id: 'electronics', name: 'Electronics', icon: 'chip', cat: 'Car', desc: 'Live TC, TC Slip/Cut, ABS, brake bias & motor map.', Comp: ElectronicsWidget, w: 248, popular: true },
  // TODO: re-enable Relative once multi-car live standings are wired to the telemetry contract.
  // { id: 'relative', name: 'Relative', icon: 'grid', cat: 'Timing', desc: 'Cars immediately around you with live gaps.', Comp: RelativeWidget, w: 270, popular: false },
];
