/* ============================================================
   PITWALL — SIMS data, Dashboard, Widget Library, Settings.
   ============================================================ */
import { useEffect, useState, type ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  Icon,
  WIDGET_CATALOG,
  InputsWidget,
  TiresWidget,
  FuelWidget,
  DeltaWidget,
  ReferenceLapProvider,
  TelemetryProvider,
  fmtTime,
  useTelemetry,
} from '@pitwall/ui';
import type { SessionType, SimSource } from '@pitwall/telemetry';
import { DriverHome } from './DriverHome';
import { formatRelativeTime, type RecordedSession, type RecordedSessionSummary } from '@pitwall/analysis';
import { useTelemetryStore } from '../store/telemetry';
import { PreRaceCard } from './PreRaceCard';

export interface Sim {
  /** Telemetry source id — must be a real {@link SimSource} the engine streams. */
  id: SimSource;
  name: string;
  short: string;
  color: string;
  bg: string;
  /** Short first-run guidance shown when this sim is selected but offline. */
  setupHint: string;
}

// Only sources the engine can actually read: iRacing, ACC, and Le Mans Ultimate
// (real, Windows). The mock source still exists for browser dev via the bridge
// fallback, but isn't user-selectable. All session details (car / track /
// connection) come live from the telemetry store.
export const SIMS: Sim[] = [
  {
    id: 'lmu',
    name: 'Le Mans Ultimate',
    short: 'LMU',
    color: '#f5b700',
    bg: 'rgba(245,183,0,0.16)',
    setupHint: 'Run LMU in Borderless/Windowed and enable Settings → Gameplay → Enable Plugins (no extra DLL needed).',
  },
  {
    id: 'iracing',
    name: 'iRacing',
    short: 'iR',
    color: '#1f74d6',
    bg: 'rgba(31,116,214,0.16)',
    setupHint: 'Run iRacing in Borderless/Windowed mode · press F8 anytime to toggle the overlay.',
  },
  {
    id: 'acc',
    name: 'Assetto Corsa Comp.',
    short: 'ACC',
    color: '#d8323d',
    bg: 'rgba(216,50,61,0.16)',
    setupHint: 'Run ACC in Borderless/Windowed mode · press F8 anytime to toggle the overlay.',
  },
];

/** Display label for a session type. */
const SESSION_TYPE_LABEL: Record<SessionType, string> = {
  practice: 'Practice',
  qualifying: 'Qualifying',
  race: 'Race',
  unknown: 'Session',
};

function StatTile({ label, value, unit, color, sub }: { label: string; value: ReactNode; unit?: ReactNode; color?: string; sub?: ReactNode }) {
  return (
    <div className="card" style={{ padding: 16 }}>
      <div style={{ fontSize: 11, letterSpacing: '0.12em', color: 'var(--tx-2)', fontWeight: 700, textTransform: 'uppercase' }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, marginTop: 8 }}>
        <span className="kpi" style={{ fontSize: 30, color: color || 'var(--tx-0)' }}>{value}</span>
        {unit && <span style={{ fontSize: 14, color: 'var(--tx-2)' }}>{unit}</span>}
      </div>
      {sub && <div style={{ fontSize: 12, color: 'var(--tx-2)', marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

export { StatTile };

export function Toggle({ on, onClick }: { on: boolean; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{ width: 38, height: 22, borderRadius: 20, padding: 2, background: on ? 'var(--accent)' : 'var(--bg-4)', transition: 'background .15s', flex: '0 0 38px' }}
    >
      <div style={{ width: 18, height: 18, borderRadius: '50%', background: on ? '#04141a' : 'var(--tx-2)', transform: on ? 'translateX(16px)' : 'none', transition: 'transform .15s' }} />
    </button>
  );
}

export function SectionHead({ title, sub, action, onAction }: { title: string; sub?: ReactNode; action?: ReactNode; onAction?: () => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', padding: '16px 16px 14px' }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap' }}>{title}</div>
        {sub && <div style={{ fontSize: 12, color: 'var(--tx-2)', marginTop: 2, whiteSpace: 'nowrap' }}>{sub}</div>}
      </div>
      {action && (
        <button className="btn ghost" style={{ marginLeft: 'auto', padding: '6px 12px' }} onClick={onAction}>
          {action}
        </button>
      )}
    </div>
  );
}

function MiniStat({ label, value, sub, accent }: { label: string; value: ReactNode; sub?: ReactNode; accent?: boolean }) {
  return (
    <div style={{ background: 'var(--bg-2)', padding: '16px 18px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
      <div style={{ fontSize: 10.5, letterSpacing: '0.12em', color: 'var(--tx-2)', fontWeight: 700 }}>{label.toUpperCase()}</div>
      <div className="mono" style={{ fontSize: 19, fontWeight: 700, marginTop: 4, color: accent ? 'var(--accent)' : 'var(--tx-0)' }}>
        {value}
        {sub && <span style={{ fontSize: 12, color: 'var(--tx-2)', fontWeight: 400 }}> {sub}</span>}
      </div>
    </div>
  );
}

/**
 * When the sim is offline (or in menus with no active car), let widget previews
 * fall back to PITWALL's built-in 60 Hz simulator + synthetic reference lap so
 * the Widget Library, Layout Editor, and Profiles previews stay vivid away from
 * the rig. As soon as the sim enters the garage or track, previews switch back
 * to the live telemetry feed automatically.
 */
export function PreviewTelemetry({ children }: { children: ReactNode }) {
  const simStatus = useTelemetryStore((s) => s.status);
  const useMock = simStatus === 'offline' || simStatus === 'menu';
  if (!useMock) return <>{children}</>;
  return (
    <TelemetryProvider value={null}>
      <ReferenceLapProvider value={undefined}>{children}</ReferenceLapProvider>
    </TelemetryProvider>
  );
}

/* tiny static scene for the dashboard preview */
export function MiniScene() {
  return (
    <PreviewTelemetry>
      <div style={{ position: 'absolute', inset: 0, fontSize: 6, transform: 'scale(1)', pointerEvents: 'none' }}>
        <div style={{ position: 'absolute', left: '4%', bottom: '6%', width: '30%', transform: 'scale(0.62)', transformOrigin: 'bottom left' }}>
          <InputsWidget compact />
        </div>
        <div style={{ position: 'absolute', right: '4%', top: '8%', width: '26%', transform: 'scale(0.62)', transformOrigin: 'top right' }}>
          <TiresWidget />
        </div>
        <div style={{ position: 'absolute', right: '4%', bottom: '6%', width: '30%', transform: 'scale(0.62)', transformOrigin: 'bottom right' }}>
          <FuelWidget />
        </div>
        <div style={{ position: 'absolute', left: '4%', top: '8%', width: '22%', transform: 'scale(0.62)', transformOrigin: 'top left' }}>
          <DeltaWidget />
        </div>
      </div>
    </PreviewTelemetry>
  );
}

/* =================== DASHBOARD =================== */
export function Dashboard({
  sim,
  active,
  onToggle,
  onGoLive,
  onEditor,
  onAnalysis,
  onRace,
  onProfile,
}: {
  sim: Sim;
  active: string[];
  onToggle: (id: string) => void;
  onGoLive: () => void;
  onEditor: () => void;
  onAnalysis: (id?:string) => void;
  onRace: (id?:string) => void;
  onProfile: (id?:string) => void;
}) {
  const tel = useTelemetry(3);
  const [latestSession, setLatestSession] = useState<RecordedSessionSummary | null>(null);
  const [loadError,setLoadError]=useState(false);
  const [debrief, setDebrief] = useState<{session: RecordedSession; history: RecordedSessionSummary[]} | null>(null);
  // Live session + lifecycle state, straight from the store.
  const simStatus = useTelemetryStore((s) => s.status);
  const mock = useTelemetryStore(s=>s.statusSource==='mock');
  const driverView = sim.id === 'lmu' && (simStatus !== 'driving' || mock);
  const connected = !mock && (simStatus === 'garage' || simStatus === 'driving');
  const session = useTelemetryStore((s) => s.session);
  const position = useTelemetryStore((s) => s.frame.position);
  const totalLaps = session?.totalLaps ?? null;

  useEffect(() => {
    if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return;
    let cancelled = false;
    setLoadError(false);
    invoke<RecordedSessionSummary[]>('list_sessions')
      .then(async (list) => {
        if (cancelled) return;
        const latest = driverView ? list.find(row=>row.source==='lmu') : list[0];
        setLatestSession(latest ?? null);
        setDebrief(null);
        if (!driverView || !latest) return;
        const saved = await invoke<RecordedSession>('load_session', { id: latest.id });
        if (!cancelled && saved.id === latest.id) setDebrief({session:saved, history:list});
      })
      .catch(() => {if(!cancelled){setLoadError(true);setDebrief(null)}});
    return () => {
      cancelled = true;
    };
  }, [simStatus, sim.id, driverView]);

  const statusMeta =
    simStatus === 'driving'
      ? { label: 'ON TRACK · LIVE', color: 'var(--good)', dotClass: 'live', dotStyle: undefined }
      : simStatus === 'garage'
        ? {
            label: 'IN PIT GARAGE',
            color: 'var(--accent)',
            dotClass: 'live',
            dotStyle: { background: 'var(--accent)', boxShadow: '0 0 8px var(--accent)' },
          }
        : simStatus === 'menu'
          ? {
              label: `${sim.short} OPEN · IN MENU`,
              color: '#f5b700',
              dotClass: 'off',
              dotStyle: { background: '#f5b700', boxShadow: '0 0 8px rgba(245,183,0,0.55)' },
            }
          : { label: 'SIM OFFLINE', color: 'var(--tx-2)', dotClass: 'off', dotStyle: undefined };

  const heroTitle = session?.carName
    ? session.carName
    : simStatus === 'menu'
      ? 'In Game Menu'
      : 'No Active Session';
  const heroTrack = session?.trackName
    ? session.trackName
    : simStatus === 'menu'
      ? 'Select a car & circuit to load garage briefing'
      : 'Game closed — launch sim to connect';

  return (
    <div className="scroll page-anim pilot-scroll">
      {driverView && loadError && <p role="status">Saved telemetry unavailable. Showing a sample stint.</p>}
      {driverView && <DriverHome recording={debrief}
        onAnalysis={onAnalysis}
        onProfile={onProfile}
        onRace={onRace}
      />}
      {driverView && !connected && <div className="card home-heading" style={{marginBottom:16,flexWrap:'wrap'}}>
        <span>{mock ? 'Demo preview · Connect LMU in the desktop app to start recording.' : sim.setupHint}</span>
        <button className="btn ghost" onClick={onEditor}>Edit layout</button>
      </div>}
      {(!driverView || connected) && <>
      {/* session hero */}
      <div className="card stagger" style={{ padding: 0, overflow: 'hidden', marginBottom: 22, animationDelay: '0s' }}>
        <div className="dashboard-live" style={{ display: 'flex', alignItems: 'stretch', minHeight: 168 }}>
          <div style={{ flex: 1, padding: 26, display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <span className={`dot ${statusMeta.dotClass}`} style={statusMeta.dotStyle} />
              <span style={{ fontSize: 12, letterSpacing: '0.16em', color: statusMeta.color, fontWeight: 700 }}>
                {statusMeta.label}
              </span>
              {session && <span className="chip" style={{ marginLeft: 4 }}>{SESSION_TYPE_LABEL[session.sessionType]}</span>}
            </div>
            <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-0.01em' }}>{heroTitle}</div>
            <div style={{ fontSize: 16, color: 'var(--tx-1)', marginTop: 4 }}>
              {heroTrack} · <span style={{ color: 'var(--tx-2)' }}>{sim.name}</span>
            </div>
            {simStatus === 'offline' && (
              <div style={{ fontSize: 12.5, color: 'var(--tx-2)', marginTop: 8 }}>
                {sim.setupHint}
              </div>
            )}
            <div style={{ marginTop: 'auto', display: 'flex', gap: 10, paddingTop: 20 }}>
              <button className="btn primary" onClick={onGoLive}>
                <Icon name="play" size={16} fill />
                Arm overlay
              </button>
              <button className="btn" onClick={onEditor}>
                <Icon name="layout" size={16} />
                Edit layout
              </button>
            </div>
          </div>
          <div style={{ width: 320, flex: '0 0 320px', borderLeft: '1px solid var(--line)', background: 'rgba(0,0,0,0.25)', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
            <MiniStat label="Best lap" value={fmtTime(tel.bestLap > 0 ? tel.bestLap : null)} accent />
            <MiniStat label="Last lap" value={fmtTime(tel.lastLap > 0 ? tel.lastLap : null)} />
            <MiniStat label="Position" value={connected ? `P${position}` : '—'} />
            <MiniStat label="Lap" value={connected ? `${tel.lap}` : '—'} sub={connected && totalLaps ? `of ${totalLaps}` : undefined} />
          </div>
        </div>
      </div>

      {/* KPI row */}
      <div className="grid stagger dashboard-kpis" style={{ gridTemplateColumns: 'repeat(4,1fr)', marginBottom: 22 }}>
        <div style={{ animationDelay: '.04s' }}>
          <StatTile
            label="Fuel"
            value={tel.fuel.toFixed(1)}
            unit="L"
            sub={tel.fuelPerLap > 0 ? `${tel.lapsLeft} laps remaining` : 'Calibrating…'}
            color={tel.fuelPerLap > 0 && tel.lapsLeft < 8 ? 'var(--warn)' : 'var(--tx-0)'}
          />
        </div>
        <div style={{ animationDelay: '.08s' }}>
          <StatTile label="Front temp" value={Math.round((tel.tires[0] + tel.tires[1]) / 2)} unit="°C" sub="Front axle avg" color="var(--good)" />
        </div>
        <div style={{ animationDelay: '.12s' }}>
          <StatTile
            label="Delta"
            value={
              (tel.hasDelta ?? tel.bestLap > 0)
                ? (tel.delta < 0 ? '−' : '+') + Math.abs(tel.delta).toFixed(2)
                : '—'
            }
            unit={(tel.hasDelta ?? tel.bestLap > 0) ? 's' : undefined}
            sub="vs best lap"
            color={
              !(tel.hasDelta ?? tel.bestLap > 0)
                ? 'var(--tx-2)'
                : tel.delta < 0
                  ? 'var(--good)'
                  : 'var(--bad)'
            }
          />
        </div>
        <div style={{ animationDelay: '.16s' }}>
          <StatTile label="Track / Air" value={`${tel.trackTemp}°`} unit={`/ ${tel.airTemp}°`} sub="Track / ambient" />
        </div>
      </div>

      </>}
      {/* layout preview + active widgets */}
      <div className="grid home-overlay" style={{ gridTemplateColumns: '1.5fr 1fr', gap: 22 }}>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <SectionHead title="Active overlay" sub={session ? `${session.carName} · ${session.trackName}` : 'No active session'} action="Edit" onAction={onEditor} />
          <div
            onClick={onGoLive}
            style={{
              cursor: 'pointer',
              position: 'relative',
              aspectRatio: '16/9',
              background: 'radial-gradient(120% 90% at 50% 0%, #14202b, #06080c 70%)',
              margin: 16,
              marginTop: 0,
              borderRadius: 10,
              border: '1px solid var(--line)',
              overflow: 'hidden',
            }}
          >
            <MiniScene />
            <div
              style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', opacity: 0, transition: 'opacity .2s', background: 'rgba(0,0,0,0.35)' }}
              onMouseEnter={(e) => (e.currentTarget.style.opacity = '1')}
              onMouseLeave={(e) => (e.currentTarget.style.opacity = '0')}
            >
              <span className="btn primary">
                <Icon name="play" size={16} fill />
                Preview live
              </span>
            </div>
          </div>
        </div>
        <div className="card" style={{ padding: 0 }}>
          <SectionHead title="Widgets on screen" sub={`${active.length} active`} />
          <div style={{ padding: '4px 16px 16px' }}>
            {WIDGET_CATALOG.map((w) => {
              const on = active.includes(w.id);
              return (
                <div key={w.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--line)', opacity: on ? 1 : 0.5 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--bg-3)', display: 'grid', placeItems: 'center', color: on ? 'var(--accent)' : 'var(--tx-2)' }}>
                    <Icon name={w.icon} size={17} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>{w.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--tx-2)' }}>{on ? w.cat : 'Hidden'}</div>
                  </div>
                  <Toggle on={on} onClick={() => onToggle(w.id)} />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* latest post-session debrief shortcut */}
      {!driverView && <div
        className="card"
        style={{
          marginTop: 22,
          padding: '16px 20px',
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          flexWrap: 'wrap',
          borderColor: 'rgba(0,229,255,0.28)',
          background: 'linear-gradient(135deg, rgba(0,229,255,0.06), rgba(46,230,160,0.03))',
        }}
      >
        <div
          style={{
            width: 38,
            height: 38,
            borderRadius: 9,
            background: 'rgba(0,229,255,0.14)',
            color: 'var(--accent)',
            display: 'grid',
            placeItems: 'center',
            flex: '0 0 38px',
          }}
        >
          <Icon name="inputs" size={18} />
        </div>
        <div style={{ flex: 1, minWidth: 240 }}>
          <div style={{ fontSize: 10.5, letterSpacing: '0.12em', color: 'var(--accent)', fontWeight: 800 }}>
            POST-SESSION DEBRIEF
          </div>
          {latestSession ? (
            <>
              <div style={{ fontSize: 15, fontWeight: 700, marginTop: 2 }}>
                {latestSession.carName} · {latestSession.trackName}
              </div>
              <div className="mono" style={{ fontSize: 12, color: 'var(--tx-2)', marginTop: 2 }}>
                Best {latestSession.bestLapMs != null ? fmtTime(latestSession.bestLapMs / 1000) : '—'} ·{' '}
                {latestSession.lapCount} laps · {formatRelativeTime(latestSession.startedAtMs)}
              </div>
            </>
          ) : (
            <div style={{ fontSize: 13, color: 'var(--tx-1)', marginTop: 3 }}>
              Review your Stint Grade, Theoretical Best, Top 3 corner time losses &amp; 2D Ghost Replay after every stint.
            </div>
          )}
        </div>
        {sim.id === 'lmu' && <button className="btn ghost" onClick={()=>onRace()}>Plan a race</button>}
        <button className="btn primary" onClick={()=>onAnalysis()}>
          <Icon name="inputs" size={15} />
          {latestSession ? 'Open Stint Report' : 'Explore Demo Report'}
        </button>
      </div>}

      {/* pre-race fuel & LMU stint strategy */}
      <PreRaceCard />
    </div>
  );
}

/* =================== WIDGET LIBRARY =================== */
export function Library({ active, onToggle }: { active: string[]; onToggle: (id: string) => void; onEditor?: () => void }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('All');
  const simStatus = useTelemetryStore((s) => s.status);
  const usingDemoPreview = simStatus === 'offline' || simStatus === 'menu';
  const cats = ['All', 'Driving', 'Car', 'Track', 'Timing', 'Strategy'];
  const list = WIDGET_CATALOG.filter(
    (w) =>
      (cat === 'All' || w.cat === cat) &&
      (w.name.toLowerCase().includes(q.toLowerCase()) || w.desc.toLowerCase().includes(q.toLowerCase())),
  );
  return (
    <div className="scroll page-anim">
      <div style={{ display: 'flex', gap: 12, marginBottom: 20, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 10, padding: '9px 14px', flex: 1, maxWidth: 360 }}>
          <Icon name="search" size={17} style={{ color: 'var(--tx-2)' }} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={`Search ${WIDGET_CATALOG.length} widgets…`}
            style={{ background: 'none', border: 'none', outline: 'none', color: 'var(--tx-0)', fontSize: 14, fontFamily: 'var(--sans)', width: '100%' }}
          />
        </div>
        {usingDemoPreview && (
          <span className="chip" style={{ color: 'var(--tx-1)', borderColor: 'var(--line)' }} title="Sim is offline — showing simulated live data so you can preview every widget.">
            <span className="dot live" style={{ background: 'var(--accent)', boxShadow: '0 0 6px var(--accent)' }} />
            Simulated preview
          </span>
        )}
        <div style={{ display: 'flex', gap: 6, marginLeft: 'auto', flexWrap: 'wrap' }}>
          {cats.map((c) => (
            <button
              key={c}
              onClick={() => setCat(c)}
              className="chip"
              style={{ cursor: 'pointer', background: cat === c ? 'var(--accent)' : 'var(--bg-3)', color: cat === c ? '#04141a' : 'var(--tx-1)', borderColor: cat === c ? 'transparent' : 'var(--line)', fontWeight: cat === c ? 700 : 400 }}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <PreviewTelemetry>
        <div className="grid stagger" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))' }}>
          {list.map((w, i) => {
            const on = active.includes(w.id);
            const Comp = w.Comp;
            return (
              <div key={w.id} className="card inter" style={{ padding: 0, overflow: 'hidden', animationDelay: `${i * 0.04}s` }}>
                <div style={{ background: 'radial-gradient(100% 100% at 50% 0%, #131d27, #0a0d12)', padding: 18, display: 'grid', placeItems: 'center', minHeight: 184 }}>
                  <div style={{ width: '100%', maxWidth: Math.min(w.w, 310) }}>
                    <Comp />
                  </div>
                </div>
                <div style={{ padding: 16, borderTop: '1px solid var(--line)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 30, height: 30, borderRadius: 7, background: 'var(--bg-3)', display: 'grid', placeItems: 'center', color: 'var(--accent)' }}>
                      <Icon name={w.icon} size={16} />
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap' }}>{w.name}</div>
                    {w.popular && (
                      <span className="chip" style={{ marginLeft: 'auto', color: 'var(--accent)', borderColor: 'var(--accent-dim)' }}>
                        Popular
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--tx-1)', marginTop: 10, lineHeight: 1.5, minHeight: 38 }}>{w.desc}</div>
                  <button onClick={() => onToggle(w.id)} className={`btn ${on ? '' : 'primary'}`} style={{ width: '100%', marginTop: 12, justifyContent: 'center' }}>
                    {on ? (
                      <>
                        <Icon name="check" size={16} />
                        On overlay
                      </>
                    ) : (
                      <>
                        <Icon name="plus" size={16} />
                        Add to layout
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </PreviewTelemetry>
    </div>
  );
}

/* =================== SETTINGS =================== */
export interface MonitorInfo {
  id: string;
  label: string;
  width: number;
  height: number;
  x: number;
  y: number;
  isPrimary: boolean;
}

export function Settings({
  community,
  monitorId = null,
  onMonitorChange,
}: {
  community?: React.ReactNode;
  monitorId?: string | null;
  onMonitorChange?: (id: string | null) => void;
}) {
  const [opts, setOpts] = useState<Record<string, boolean>>({ launch: true, hotkeys: true, hardware: false, autohide: true, savetel: true });
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const inTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

  const refreshMonitors = () => {
    if (!inTauri) return;
    invoke<MonitorInfo[]>('list_monitors')
      .then((list) => setMonitors(Array.isArray(list) ? list : []))
      .catch(() => undefined);
  };

  useEffect(() => {
    if (!inTauri) return;
    invoke<boolean>('get_recording_enabled')
      .then((enabled) => setOpts((o) => ({ ...o, savetel: enabled })))
      .catch(() => undefined);
    refreshMonitors();
  }, [inTauri]);

  const flip = (k: string) => {
    setOpts((o) => {
      const next = !o[k];
      if (k === 'savetel' && inTauri) {
        invoke('set_recording_enabled', { enabled: next }).catch(() => undefined);
      }
      return { ...o, [k]: next };
    });
  };
  // Real connection state from the telemetry store (see App.tsx): a sim is only
  // "Linked" if it is the source actually streaming frames right now.
  const connected = useTelemetryStore((s) => s.connected);
  const activeSource = useTelemetryStore((s) => s.session?.source ?? null);
  const isSimLive = (id: string) => connected && activeSource === id;
  const rows = [
    { k: 'launch', t: 'Launch with Windows', d: 'Start PITWALL minimised on system boot.' },
    { k: 'hotkeys', t: 'Global hotkeys', d: 'Toggle overlay with F8, cycle layouts with F9.' },
    { k: 'autohide', t: 'Auto-hide in replays', d: 'Hide overlays during replay & spectator cam.' },
    { k: 'hardware', t: 'Stream Deck integration', d: 'Bind layout actions to Stream Deck buttons.' },
    { k: 'savetel', t: 'Record telemetry', d: 'Automatically save completed laps locally for post-session analysis.' },
  ];
  return (
    <div className="scroll page-anim" style={{ maxWidth: 760 }}>
      <div className="card" style={{ padding: 0, marginBottom: 22 }}>
        <SectionHead title="Connection" sub="PITWALL reads live telemetry from your sim." />
        <div style={{ padding: '0 16px 18px' }}>
          {SIMS.map((s) => (
            <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 13, padding: '12px 0', borderTop: '1px solid var(--line)' }}>
              <div className="sim-badge" style={{ background: s.bg, color: s.color }}>{s.short}</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 600 }}>{s.name}</div>
                <div style={{ fontSize: 12, color: 'var(--tx-2)' }}>{isSimLive(s.id) ? 'API detected · reading shared memory' : 'Not running'}</div>
              </div>
              <span className="chip" style={{ color: isSimLive(s.id) ? 'var(--good)' : 'var(--tx-2)', borderColor: isSimLive(s.id) ? 'rgba(46,230,160,0.4)' : 'var(--line)' }}>
                <span className={`dot ${isSimLive(s.id) ? 'live' : 'off'}`} />
                {isSimLive(s.id) ? 'Linked' : 'Offline'}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="card" style={{ padding: 0, marginBottom: 22 }}>
        <SectionHead
          title="Overlay Display"
          sub="Choose which screen hosts the live transparent HUD (ideal for multi-monitor & triple-screen rigs)."
          action={inTauri ? 'Refresh' : undefined}
          onAction={inTauri ? refreshMonitors : undefined}
        />
        <div style={{ padding: '0 16px 18px' }}>
          {!inTauri ? (
            <div style={{ padding: '12px 0 4px', borderTop: '1px solid var(--line)', fontSize: 12.5, color: 'var(--tx-2)' }}>
              Display selection is available in the Windows desktop app.
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onMonitorChange?.(null)}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '12px 10px',
                  borderTop: '1px solid var(--line)',
                  background: monitorId === null ? 'rgba(0,229,255,0.08)' : 'transparent',
                  borderRadius: 8,
                  cursor: 'pointer',
                  color: 'inherit',
                }}
              >
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>Auto (same display as PITWALL)</div>
                  <div style={{ fontSize: 12, color: 'var(--tx-2)' }}>Opens the overlay on whichever monitor PITWALL sits on.</div>
                </div>
                {monitorId === null && (
                  <span className="chip" style={{ color: 'var(--accent)', borderColor: 'var(--accent-dim)' }}>
                    <Icon name="check" size={13} />
                    Selected
                  </span>
                )}
              </button>
              {monitors.map((m) => {
                const selected = monitorId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onMonitorChange?.(m.id)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '12px 10px',
                      marginTop: 4,
                      borderTop: '1px solid var(--line)',
                      background: selected ? 'rgba(0,229,255,0.08)' : 'transparent',
                      borderRadius: 8,
                      cursor: 'pointer',
                      color: 'inherit',
                    }}
                  >
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 13.5, fontWeight: 600 }}>{m.label}</span>
                        {m.isPrimary && (
                          <span className="chip" style={{ fontSize: 10.5, padding: '1px 7px' }}>
                            Primary
                          </span>
                        )}
                      </div>
                      <div className="mono" style={{ fontSize: 11.5, color: 'var(--tx-2)', marginTop: 2 }}>
                        Position ({m.x}, {m.y})
                      </div>
                    </div>
                    {selected && (
                      <span className="chip" style={{ color: 'var(--accent)', borderColor: 'var(--accent-dim)' }}>
                        <Icon name="check" size={13} />
                        Selected
                      </span>
                    )}
                  </button>
                );
              })}
            </>
          )}
        </div>
      </div>

      {community}
      <div className="card" style={{ padding: 0 }}>
        <SectionHead title="Preferences" />
        <div style={{ padding: '0 16px 18px' }}>
          {rows.map((r) => (
            <div key={r.k} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '14px 0', borderTop: '1px solid var(--line)' }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 600 }}>{r.t}</div>
                <div style={{ fontSize: 12.5, color: 'var(--tx-2)', marginTop: 2 }}>{r.d}</div>
              </div>
              <Toggle on={opts[r.k]} onClick={() => flip(r.k)} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
