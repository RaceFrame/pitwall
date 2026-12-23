/* ============================================================
   PITWALL — SIMS data, Dashboard, Widget Library, Settings.
   ============================================================ */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { formatSessionType, type TranslationKey } from '@pitwall/core';
import {
  Icon,
  LanguageSwitcher,
  WIDGET_CATALOG,
  InputsWidget,
  TiresWidget,
  FuelWidget,
  DeltaWidget,
  ReferenceLapProvider,
  TelemetryProvider,
  displayedTyreTemp,
  tireColor,
  fmtTime,
  useT,
  useTelemetry,
} from '@pitwall/ui';
import type { SimSource } from '@pitwall/telemetry';
import { VoiceSettings } from './VoiceSettings';
import {ReferencePicker} from './ReferencePicker';
import {comboKey} from './driverMetrics';
import {referenceDelta, useOptionalReferenceLap} from '@pitwall/ui';
import { DriverHome } from './DriverHome';
import { formatRelativeTime, sessionWeather, type RecordedSession, type RecordedSessionSummary } from '@pitwall/analysis';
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
  setupHintKey: TranslationKey;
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
    setupHintKey: 'sim.hint.lmu',
  },
  {
    id: 'iracing',
    name: 'iRacing',
    short: 'iR',
    color: '#1f74d6',
    bg: 'rgba(31,116,214,0.16)',
    setupHint: 'Run iRacing in Borderless/Windowed mode · press F8 anytime to toggle the overlay.',
    setupHintKey: 'sim.hint.iracing',
  },
  {
    id: 'acc',
    name: 'Assetto Corsa Comp.',
    short: 'ACC',
    color: '#d8323d',
    bg: 'rgba(216,50,61,0.16)',
    setupHint: 'Run ACC in Borderless/Windowed mode · press F8 anytime to toggle the overlay.',
    setupHintKey: 'sim.hint.acc',
  },
];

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
        {sub && <div style={{ fontSize: 13, color: 'var(--tx-2)', marginTop: 3, lineHeight: 1.45 }}>{sub}</div>}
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
  const { locale, t } = useT();
  const tel = useTelemetry(3);
  const left = displayedTyreTemp(tel, 0);
  const right = displayedTyreTemp(tel, 1);
  const frontTemp = left > 0 && right > 0 ? (left + right) / 2 : 0;
  const frontTarget = tel.tireOptimal && tel.tireOptimal[0] > 0 && tel.tireOptimal[1] > 0
    ? (tel.tireOptimal[0] + tel.tireOptimal[1]) / 2 : undefined;
  const estimated = tel.tireEstimateC?.[0] != null || tel.tireEstimateC?.[1] != null;
  const [latestSession, setLatestSession] = useState<RecordedSessionSummary | null>(null);
  const [loading,setLoading] = useState(()=> '__TAURI_INTERNALS__' in window);
  const [loadError,setLoadError]=useState(false);
  const [debrief, setDebrief] = useState<{session: RecordedSession; history: RecordedSessionSummary[]} | null>(null);
  // Live session + lifecycle state, straight from the store.
  const simStatus = useTelemetryStore((s) => s.status);
  const mock = useTelemetryStore(s=>s.statusSource==='mock');
  const driverView = simStatus !== 'driving' || mock;
  const connected = !mock && (simStatus === 'garage' || simStatus === 'driving');
  const session = useTelemetryStore((s) => s.session);
  const position = useTelemetryStore((s) => s.frame.position);
  const ref = useOptionalReferenceLap();
  const gap = referenceDelta(ref,tel);
  const weather = useTelemetryStore(s=>s.frame.weather?(s.frame.weather.raining>0||s.frame.weather.avgWetness>=0.01?'wet':'dry'):undefined);
  const carClass = useTelemetryStore(s=>s.frame.field?.find(x=>x.isPlayer)?.carClass);
  const liveContext=useMemo<import('./challenge').Context | undefined>(()=>
    connected && session?.source==='lmu'?{...session,weather,carClass}:undefined,[session,weather,carClass,connected]);
  const review=liveContext && debrief && (comboKey(liveContext)!==comboKey(debrief.session)||
     liveContext.gameVersion!==debrief.session.gameVersion||liveContext.sessionType!==debrief.session.sessionType||
     liveContext.weather!==sessionWeather(debrief.session))?undefined:debrief?.session;
  const totalLaps = session?.totalLaps ?? null;

  useEffect(() => {
    if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return;
    let cancelled = false;
    setLoadError(false);
    setLoading(true);
    invoke<RecordedSessionSummary[]>('list_sessions')
      .then(async (list) => {
        if (cancelled) return;
        const latest = list.find(row=>row.source===sim.id) ?? list.find(row=>row.source!=='mock');
        setLatestSession(latest ?? null);
        setDebrief(null);
        if (!driverView || !latest) return;
        const saved = await invoke<RecordedSession>('load_session', { id: latest.id });
        if (!cancelled && saved.id === latest.id) setDebrief({session:saved, history:list});
      })
      .catch(() => {if(!cancelled){setLoadError(true);setDebrief(null)}})
      .finally(()=>{if(!cancelled) setLoading(false)});
    return () => {
      cancelled = true;
    };
  }, [simStatus, sim.id, driverView]);

  const statusMeta =
    simStatus === 'driving'
      ? { label: t('dashboard.statusDriving'), color: 'var(--good)', dotClass: 'live', dotStyle: undefined }
      : simStatus === 'garage'
        ? {
            label: t('dashboard.statusGarage'),
            color: 'var(--accent)',
            dotClass: 'live',
            dotStyle: { background: 'var(--accent)', boxShadow: '0 0 8px var(--accent)' },
          }
        : simStatus === 'menu'
          ? {
              label: t('dashboard.statusMenu', { short: sim.short }),
              color: '#f5b700',
              dotClass: 'off',
              dotStyle: { background: '#f5b700', boxShadow: '0 0 8px rgba(245,183,0,0.55)' },
            }
          : { label: t('dashboard.statusOffline'), color: 'var(--tx-2)', dotClass: 'off', dotStyle: undefined };

  const heroTitle = session?.carName
    ? session.carName
    : simStatus === 'menu'
      ? t('dashboard.heroInMenu')
      : t('dashboard.heroNoSession');
  const heroTrack = session?.trackName
    ? session.trackName
    : simStatus === 'menu'
      ? t('dashboard.heroTrackMenu')
      : t('dashboard.heroTrackOffline');

  return (
    <div className="scroll page-anim pilot-scroll">
      {driverView && loadError && <p role="status">{t('dashboard.telemetryUnavailable')}</p>}
      {driverView && loading && <p role="status">{t('local.load')}</p>}
      {(liveContext||(!connected&&review?.source==='lmu'))&&!mock&&
        <ReferencePicker session={review} live={liveContext} />}
      {driverView && !loading && !loadError && <DriverHome recording={debrief}
        onAnalysis={onAnalysis}
        onProfile={onProfile}
        onRace={onRace}
      />}
      {driverView && !connected && <div className="card home-heading" style={{marginBottom:16,flexWrap:'wrap'}}>
        <span>{mock ? t('dashboard.demoConnectHint') : t(sim.setupHintKey)}</span>
        <button className="btn ghost" onClick={onEditor}>{t('dashboard.editLayout')}</button>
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
              {session && <span className="chip" style={{ marginLeft: 4 }}>{formatSessionType(session.sessionType, locale)}</span>}
            </div>
            <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-0.01em' }}>{heroTitle}</div>
            <div style={{ fontSize: 16, color: 'var(--tx-1)', marginTop: 4 }}>
              {heroTrack} · <span style={{ color: 'var(--tx-2)' }}>{sim.name}</span>
            </div>
            <div style={{ marginTop: 'auto', display: 'flex', gap: 10, paddingTop: 20 }}>
              <button className="btn primary" onClick={onGoLive}>
                <Icon name="play" size={16} fill />
                {t('dashboard.armOverlay')}
              </button>
              <button className="btn" onClick={onEditor}>
                <Icon name="layout" size={16} />
                {t('dashboard.editLayout')}
              </button>
            </div>
          </div>
          <div style={{ width: 320, flex: '0 0 320px', borderLeft: '1px solid var(--line)', background: 'rgba(0,0,0,0.25)', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
            <MiniStat label={t('dashboard.bestLap')} value={fmtTime(tel.bestLap > 0 ? tel.bestLap : null)} accent />
            <MiniStat label={t('dashboard.lastLap')} value={fmtTime(tel.lastLap > 0 ? tel.lastLap : null)} />
            <MiniStat label={t('dashboard.position')} value={connected ? `P${position}` : '—'} />
            <MiniStat label={t('dashboard.lap')} value={connected ? `${tel.lap}` : '—'} sub={connected && totalLaps ? t('dashboard.ofLaps', { total: totalLaps }) : undefined} />
          </div>
        </div>
      </div>

      {/* KPI row */}
      <div className="grid stagger dashboard-kpis" style={{ gridTemplateColumns: 'repeat(4,1fr)', marginBottom: 22 }}>
        <div style={{ animationDelay: '.04s' }}>
          <StatTile
            label={t('dashboard.kpi.fuel')}
            value={tel.fuel.toFixed(1)}
            unit="L"
            sub={tel.fuelPerLap > 0 ? t('dashboard.kpi.lapsRemaining', { laps: tel.lapsLeft }) : t('dashboard.kpi.calibrating')}
            color={tel.fuelPerLap > 0 && tel.lapsLeft < 8 ? 'var(--warn)' : 'var(--tx-0)'}
          />
        </div>
        <div style={{ animationDelay: '.08s' }}>
          <StatTile
            label={t('dashboard.kpi.frontTemp')}
            value={frontTemp > 0 ? (estimated ? '≈' : '') + Math.round(frontTemp) : '—'}
            unit={frontTemp > 0 ? '°C' : undefined}
            sub={t('dashboard.kpi.frontAxleAvg')}
            color={tireColor(frontTemp, frontTarget)}
          />
        </div>
        <div style={{ animationDelay: '.12s' }}>
          <StatTile
            label={t('dashboard.kpi.delta')}
            value={
              (gap!=null)
                ? ((gap??0) < 0 ? '−' : '+') + Math.abs(gap??0).toFixed(2)
                : '—'
            }
            unit={(gap!=null) ? 's' : undefined}
            sub={ref?.pinned?ref.label:t('dashboard.kpi.vsBestLap')}
            color={
              !(gap!=null)
                ? 'var(--tx-2)'
                : (gap??0) < 0
                  ? 'var(--good)'
                  : 'var(--bad)'
            }
          />
        </div>
        <div style={{ animationDelay: '.16s' }}>
          <StatTile label={t('dashboard.kpi.trackAir')} value={`${tel.trackTemp}°`} unit={`/ ${tel.airTemp}°`} sub={t('dashboard.kpi.trackAmbient')} />
        </div>
      </div>

      </>}
      {/* layout preview + active widgets */}
      <details className="pw-more" open={!driverView || undefined}>
        <summary>{t('dashboard.activeOverlay')} · {t('dashboard.activeCount',{count:active.length})}</summary>
      <div className="grid home-overlay" style={{ gridTemplateColumns: '1.5fr 1fr', gap: 22 }}>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <SectionHead title={t('dashboard.previewLive')} sub={!connected ? t('library.simPreview') : session ? `${session.carName} · ${session.trackName}` : t('dashboard.noActiveSession')} action={t('common.edit')} onAction={onEditor} />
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
                {t('dashboard.previewLive')}
              </span>
            </div>
          </div>
        </div>
        <div className="card" style={{ padding: 0 }}>
          <SectionHead title={t('dashboard.widgetsOnScreen')} sub={t('dashboard.activeCount', { count: active.length })} />
          <div style={{ padding: '4px 16px 16px' }}>
            {WIDGET_CATALOG.map((w) => {
              const on = active.includes(w.id);
              return (
                <div key={w.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--line)', opacity: on ? 1 : 0.5 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--bg-3)', display: 'grid', placeItems: 'center', color: on ? 'var(--accent)' : 'var(--tx-2)' }}>
                    <Icon name={w.icon} size={17} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>{t(w.nameKey)}</div>
                    <div style={{ fontSize: 11, color: 'var(--tx-2)' }}>{on ? t(w.catKey) : t('common.hidden')}</div>
                  </div>
                  <Toggle on={on} onClick={() => onToggle(w.id)} />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      </details>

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
            {t('dashboard.debriefEyebrow')}
          </div>
          {latestSession ? (
            <>
              <div style={{ fontSize: 15, fontWeight: 700, marginTop: 2 }}>
                {latestSession.carName} · {latestSession.trackName}
              </div>
              <div className="mono" style={{ fontSize: 12, color: 'var(--tx-2)', marginTop: 2 }}>
                {t('dashboard.debriefBestMeta', {
                  best: latestSession.bestLapMs != null ? fmtTime(latestSession.bestLapMs / 1000) : '—',
                  laps: latestSession.lapCount,
                  when: formatRelativeTime(latestSession.startedAtMs, Date.now(), locale),
                })}
              </div>
            </>
          ) : (
            <div style={{ fontSize: 13, color: 'var(--tx-1)', marginTop: 3 }}>
              {t('dashboard.debriefEmpty')}
            </div>
          )}
        </div>
        {sim.id === 'lmu' && <button className="btn ghost" onClick={()=>onRace()}>{t('dashboard.planRace')}</button>}
        <button className="btn primary" onClick={()=>onAnalysis()}>
          <Icon name="inputs" size={15} />
          {latestSession ? t('dashboard.openStintReport') : t('dashboard.exploreDemoReport')}
        </button>
      </div>}

      {/* pre-race fuel & LMU stint strategy */}
      <details className="pw-more" open={connected || undefined}><summary>{t('local.garage')}</summary><PreRaceCard /></details>
    </div>
  );
}

/* =================== WIDGET LIBRARY =================== */
const LIBRARY_CATS: readonly { id: string; labelKey: TranslationKey }[] = [
  { id: 'All', labelKey: 'library.cat.All' },
  { id: 'Driving', labelKey: 'library.cat.Driving' },
  { id: 'Car', labelKey: 'library.cat.Car' },
  { id: 'Track', labelKey: 'library.cat.Track' },
  { id: 'Timing', labelKey: 'library.cat.Timing' },
  { id: 'Strategy', labelKey: 'library.cat.Strategy' },
];

export function Library({ active, onToggle,onEditor,onTemplates }: { active: string[]; onToggle: (id: string) => void; onEditor?: (id:string) => void; onTemplates?:()=>void }) {
  const { t } = useT();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('All');
  const simStatus = useTelemetryStore((s) => s.status);
  const simulated=useTelemetryStore(s=>s.statusSource==='mock');
  const usingDemoPreview = simulated || simStatus === 'offline' || simStatus === 'menu';
  const query = q.toLowerCase();
  const list = WIDGET_CATALOG.filter((w) => {
    const localizedName = t(w.nameKey).toLowerCase();
    const localizedDesc = t(w.descKey).toLowerCase();
    return (
      (cat === 'All' || w.cat === cat) &&
      (localizedName.includes(query) ||
        localizedDesc.includes(query) ||
        w.name.toLowerCase().includes(query) ||
        w.desc.toLowerCase().includes(query))
    );
  });
  return (
    <div className="scroll page-anim">
      <div style={{ display: 'flex', gap: 12, marginBottom: 20, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, background: 'var(--bg-2)', border: '1px solid var(--line)', borderRadius: 10, padding: '9px 14px', flex: 1, maxWidth: 360 }}>
          <Icon name="search" size={17} style={{ color: 'var(--tx-2)' }} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('library.searchPlaceholder', { count: WIDGET_CATALOG.length })}
            style={{ background: 'none', border: 'none', outline: 'none', color: 'var(--tx-0)', fontSize: 14, fontFamily: 'var(--sans)', width: '100%' }}
          />
        </div>
        {usingDemoPreview && (
          <span className="chip" style={{ color: 'var(--tx-1)', borderColor: 'var(--line)' }} title={t('library.simPreviewTitle')}>
            <span className="dot live" style={{ background: 'var(--accent)', boxShadow: '0 0 6px var(--accent)' }} />
            {t('library.simPreview')}
          </span>
        )}
        <div style={{ display: 'flex', gap: 6, marginLeft: 'auto', flexWrap: 'wrap' }}>
          {LIBRARY_CATS.map((c) => (
            <button
              key={c.id}
              onClick={() => setCat(c.id)}
              className="chip"
              style={{ cursor: 'pointer', background: cat === c.id ? 'var(--accent)' : 'var(--bg-3)', color: cat === c.id ? '#04141a' : 'var(--tx-1)', borderColor: cat === c.id ? 'transparent' : 'var(--line)', fontWeight: cat === c.id ? 700 : 400 }}
            >
              {t(c.labelKey)}
            </button>
          ))}
        </div>
      </div>

      {onTemplates && <button className="btn ghost" style={{marginBottom:14,whiteSpace:'normal'}} onClick={onTemplates}>{t('local.templates')} ›</button>}
      <PreviewTelemetry>
        <div className="grid stagger" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%,395px), 1fr))' }}>
          {list.map((w, i) => {
            const on = active.includes(w.id);
            const Comp = w.Comp;
            return (
              <div key={w.id} className="card inter" style={{ padding: 0, overflow: 'hidden', animationDelay: `${i * 0.04}s` }}>
                <div style={{ background: 'radial-gradient(100% 100% at 50% 0%, #131d27, #0a0d12)', padding: 18, display: 'grid', placeItems: 'center', minHeight: 232 }}>
                  <div style={{ width: '100%', maxWidth: Math.min(Math.max(w.w,330),450) }}>
                    <Comp />
                  </div>
                </div>
                <div style={{ padding: 16, borderTop: '1px solid var(--line)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 30, height: 30, borderRadius: 7, background: 'var(--bg-3)', display: 'grid', placeItems: 'center', color: 'var(--accent)' }}>
                      <Icon name={w.icon} size={16} />
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap' }}>{t(w.nameKey)}</div>
                    {w.popular && (
                      <span className="chip" style={{ marginLeft: 'auto', color: 'var(--accent)', borderColor: 'var(--accent-dim)' }}>
                        {t('library.popular')}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--tx-1)', marginTop: 10, lineHeight: 1.5, minHeight: 38 }}>{t(w.descKey)}</div>
                  <div className="library-actions">
                    <button className={on?'btn':'btn primary'} onClick={()=>{if(!on) onToggle(w.id);onEditor?.(w.id)}}>
                      <Icon name={on?'layout':'plus'} size={16}/>{t(on?'local.place':'local.add')}
                    </button>
                    {on && <button className="btn ghost" onClick={()=>onToggle(w.id)}>{t('local.remove')}</button>}
                  </div>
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
  const { t } = useT();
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
  const rows: { k: string; tKey: TranslationKey; dKey: TranslationKey }[] = [
    { k: 'launch', tKey: 'settings.pref.launch.title', dKey: 'settings.pref.launch.desc' },
    { k: 'hotkeys', tKey: 'settings.pref.hotkeys.title', dKey: 'settings.pref.hotkeys.desc' },
    { k: 'autohide', tKey: 'settings.pref.autohide.title', dKey: 'settings.pref.autohide.desc' },
    { k: 'hardware', tKey: 'settings.pref.hardware.title', dKey: 'settings.pref.hardware.desc' },
    { k: 'savetel', tKey: 'settings.pref.savetel.title', dKey: 'settings.pref.savetel.desc' },
  ];
  return (
    <div className="scroll page-anim settings-grid">
      <div className="card" style={{ padding: 0, marginBottom: 22 }}>
        <SectionHead title={t('lang.sectionTitle')} sub={t('lang.sectionSub')} />
        <div style={{ padding: '0 16px 18px' }}>
          <LanguageSwitcher variant="card" />
        </div>
      </div>

      <VoiceSettings />
      <div className="card" style={{ padding: 0, marginBottom: 22 }}>
        <SectionHead title={t('settings.connectionTitle')} sub={t('settings.connectionSub')} />
        <div style={{ padding: '0 16px 18px' }}>
          {SIMS.map((s) => (
            <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 13, padding: '12px 0', borderTop: '1px solid var(--line)' }}>
              <div className="sim-badge" style={{ background: s.bg, color: s.color }}>{s.short}</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 600 }}>{s.name}</div>
                <div style={{ fontSize: 12, color: 'var(--tx-2)' }}>{isSimLive(s.id) ? t('settings.apiDetected') : t('settings.notRunning')}</div>
              </div>
              <span className="chip" style={{ color: isSimLive(s.id) ? 'var(--good)' : 'var(--tx-2)', borderColor: isSimLive(s.id) ? 'rgba(46,230,160,0.4)' : 'var(--line)' }}>
                <span className={`dot ${isSimLive(s.id) ? 'live' : 'off'}`} />
                {isSimLive(s.id) ? t('settings.linked') : t('common.offline')}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="card" style={{ padding: 0, marginBottom: 22 }}>
        <SectionHead
          title={t('settings.displayTitle')}
          sub={t('settings.displaySub')}
          action={inTauri ? t('common.refresh') : undefined}
          onAction={inTauri ? refreshMonitors : undefined}
        />
        <div style={{ padding: '0 16px 18px' }}>
          {!inTauri ? (
            <div style={{ padding: '12px 0 4px', borderTop: '1px solid var(--line)', fontSize: 12.5, color: 'var(--tx-2)' }}>
              {t('settings.displayDesktopOnly')}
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
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>{t('settings.displayAuto')}</div>
                  <div style={{ fontSize: 12, color: 'var(--tx-2)' }}>{t('settings.displayAutoSub')}</div>
                </div>
                {monitorId === null && (
                  <span className="chip" style={{ color: 'var(--accent)', borderColor: 'var(--accent-dim)' }}>
                    <Icon name="check" size={13} />
                    {t('common.selected')}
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
                            {t('settings.primary')}
                          </span>
                        )}
                      </div>
                      <div className="mono" style={{ fontSize: 11.5, color: 'var(--tx-2)', marginTop: 2 }}>
                        {t('settings.positionCoords', { x: m.x, y: m.y })}
                      </div>
                    </div>
                    {selected && (
                      <span className="chip" style={{ color: 'var(--accent)', borderColor: 'var(--accent-dim)' }}>
                        <Icon name="check" size={13} />
                        {t('common.selected')}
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
        <SectionHead title={t('settings.prefsTitle')} />
        <div style={{ padding: '0 16px 18px' }}>
          {rows.map((r) => (
            <div key={r.k} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '14px 0', borderTop: '1px solid var(--line)' }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 600 }}>{t(r.tKey)}</div>
                <div style={{ fontSize: 12.5, color: 'var(--tx-2)', marginTop: 2 }}>{t(r.dKey)}</div>
              </div>
              <Toggle on={opts[r.k]} onClick={() => flip(r.k)} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
