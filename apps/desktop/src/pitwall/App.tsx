/* ============================================================
   PITWALL — app shell: navigation, state, screen routing.
   (The design's Tweaks panel was design-tool chrome; accent + density
   are kept here as real app state with sensible defaults.)
   ============================================================ */
import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen, emit } from '@tauri-apps/api/event';
import type { TranslationKey } from '@pitwall/core';
import { Icon, LanguageSwitcher, useT, WIDGET_CATALOG, type IconName } from '@pitwall/ui';
import { Dashboard, Library, Settings, SIMS } from './screens';
import { useCommunity } from './CommunitySettings';
import { Analysis } from './analysis';
import { SetupManager } from './SetupManager';
import { LayoutEditor, Profiles, LiveOverlay, DEFAULT_LAYOUT, type Layout, type LayoutPreset } from './editor';
import { SessionClock } from './SessionClock';
import { useTelemetryStore } from '../store/telemetry';
import { loadOverlayPrefs, saveOverlayPrefs } from '../store/overlayPrefs';

type ScreenId = 'dashboard' | 'race' | 'setups' | 'driver' | 'analysis' | 'library' | 'editor' | 'profiles' | 'settings';

/** Are we running inside the Tauri webview (vs a plain browser)? */
const isTauri = () =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/** Human label for the source actually streaming into the store. */
const SOURCE_LABEL: Record<string, string> = {
  iracing: 'iRacing',
  acc: 'Assetto Corsa Competizione',
  lmu: 'Le Mans Ultimate',
  mock: 'Mock (demo data)',
};

const NAV: { id: ScreenId; labelKey: TranslationKey; icon: IconName; badge?: string }[] = [
  { id: 'dashboard', labelKey: 'nav.dashboard', icon: 'dash' },
  { id: 'race', labelKey: 'nav.race', icon: 'map', badge: 'LMU' },
  { id: 'setups', labelKey: 'nav.setups', icon: 'settings', badge: 'LMU' },
  { id: 'driver', labelKey: 'nav.driver', icon: 'driver' },
  { id: 'analysis', labelKey: 'nav.analysis', icon: 'inputs' },
  { id: 'library', labelKey: 'nav.library', icon: 'grid', badge: String(WIDGET_CATALOG.length) },
  { id: 'editor', labelKey: 'nav.editor', icon: 'layout' },
  { id: 'profiles', labelKey: 'nav.profiles', icon: 'profile' },
  { id: 'settings', labelKey: 'nav.settings', icon: 'settings' },
];

const ACCENT = '#00e5ff';
const DENSITY = 'regular';

export function App() {
  const { locale, t } = useT();
  const [screen, setScreen] = useState<ScreenId>('dashboard');
  const [widgetToPlace,setWidgetToPlace]=useState<string>();
  const [homeRecording,setHomeRecording]=useState<string>();
  const openRecording=(screen:'analysis'|'driver'|'race',id?:string)=>{
    setHomeRecording(id);
    setScreen(screen);
  };
  const [live, setLive] = useState(false);
  const [simPop, setSimPop] = useState(false);
  // Overlay prefs persist across restarts (RaceLab-style: everything starts
  // disabled; the user enables only what they want, once).
  const [layout, setLayout] = useState<Layout>(() => ({
    ...DEFAULT_LAYOUT,
    ...(loadOverlayPrefs().layout ?? {}),
  }));
  const [active, setActive] = useState<string[]>(() => {
    // Drop ids that no longer exist in the catalog (e.g. retired widgets).
    const known = new Set(WIDGET_CATALOG.map((w) => w.id));
    return (loadOverlayPrefs().active ?? []).filter((id) => known.has(id));
  });
  // Optional target display id for multi-monitor / triple-screen rigs (`null` = auto).
  const [monitorId, setMonitorId] = useState<string | null>(() => loadOverlayPrefs().monitorId ?? null);
  // The transparent overlay window is open (Tauri only).
  const [armed, setArmed] = useState(false);
  // Signed update available via `tauri-plugin-updater` (Tauri desktop only).
  const [availableUpdate, setAvailableUpdate] = useState<{ version: string; notes?: string | null } | null>(null);
  const [updating, setUpdating] = useState(false);

  // The selected sim *is* the telemetry source — picking one in the switcher
  // calls `setSource`, which restarts the engine on that source (see the bridge
  // in app/app.tsx). No more decorative-only selection.
  const source = useTelemetryStore((s) => s.source);
  const setSource = useTelemetryStore((s) => s.setSource);
  const sim = SIMS.find((s) => s.id === source) || SIMS[0];

  // Real connection & lifecycle state straight from the Rust telemetry engine.
  const simStatus = useTelemetryStore((s) => s.status);
  const community = useCommunity(simStatus !== 'driving');
  const statusSource = useTelemetryStore((s) => s.statusSource);
  const activeSource = useTelemetryStore((s) => s.session?.source ?? s.statusSource);
  const isSimOpen = (id: string) => simStatus !== 'offline' && (statusSource ?? activeSource) === id;
  const simStatusLabel = (id: string) => {
    if (!isSimOpen(id)) return t('sim.status.offline');
    if (simStatus === 'menu') return t('sim.status.menu');
    if (simStatus === 'garage') return t('sim.status.garage');
    return t('sim.status.driving');
  };
  const sourceLabel = (src: string) =>
    src === 'mock' ? t('sim.source.mock') : SOURCE_LABEL[src] ?? src;

  useEffect(() => {
    document.documentElement.style.setProperty('--accent', ACCENT);
  }, []);

  // Check once on startup for a newer signed GitHub Release (no-op outside
  // Tauri or in builds without an embedded updater pubkey).
  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    invoke<{ version: string; notes?: string | null } | null>('check_update')
      .then((info) => {
        if (!cancelled && info) setAvailableUpdate(info);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const installUpdate = useCallback(() => {
    if (updating) return;
    setUpdating(true);
    invoke('install_update').catch((err) => {
      console.error('install_update failed', err);
      setUpdating(false);
    });
  }, [updating]);

  // Keep the armed state in sync if the overlay is closed elsewhere (F8 only
  // toggles visibility, so this fires on open/close).
  useEffect(() => {
    if (!isTauri()) return;
    let un: (() => void) | undefined;
    listen<boolean>('overlay:state', (e) => setArmed(e.payload)).then((u) => {
      un = u;
    });
    return () => un?.();
  }, []);

  const toggle = (id: string) => setActive((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));
  const applyPreset = useCallback((preset: LayoutPreset) => {
    setLayout(preset.layout);
    setActive(preset.active);
  }, []);

  // Persist the overlay setup so a restart restores it as-is.
  useEffect(() => {
    saveOverlayPrefs({ layout, active, monitorId });
  }, [layout, active, monitorId]);

  /**
   * "Go Live": in the Tauri app, open the real transparent overlay window
   * (floats over the game). In a plain browser, fall back to the in-app preview.
   */
  const goLive = useCallback(() => {
    if (isTauri()) {
      const params = new URLSearchParams({
        overlay: '1',
        layout: JSON.stringify(layout),
        active: active.join(','),
        lang: locale,
      });
      invoke('open_overlay', { url: `index.html?${params.toString()}`, monitorId })
        .then(() => setArmed(true))
        .catch((err) => console.error('open_overlay failed', err));
    } else {
      setLive(true);
    }
  }, [layout, active, monitorId, locale]);

  // --overlay reuses the saved layout, language and monitor on this launch only.
  useEffect(() => {
    if (!isTauri()) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('launchOverlay') !== '1') return;
    url.searchParams.delete('launchOverlay');
    window.history.replaceState(window.history.state, '', url);
    goLive();
  }, [goLive]);

  const exitOverlay = useCallback(() => {
    invoke('close_overlay').catch(() => undefined);
    setArmed(false);
  }, []);

  // While the overlay window is armed, push layout/active edits to it so changes
  // apply live (no close/reopen). These are user-driven edits, not a 60 Hz
  // stream, so the global event pump is fine here.
  useEffect(() => {
    if (!isTauri() || !armed) return;
    emit('overlay:layout', { layout, active }).catch(() => undefined);
  }, [layout, active, armed]);

  // Sync language changes live to the armed transparent overlay window.
  useEffect(() => {
    if (!isTauri() || !armed) return;
    emit('overlay:locale', { locale }).catch(() => undefined);
  }, [locale, armed]);

  // If the user switches target display while the overlay is armed, move it live.
  useEffect(() => {
    if (!isTauri() || !armed) return;
    invoke('move_overlay_monitor', { monitorId }).catch(() => undefined);
  }, [monitorId, armed]);

  const dashboardSub =
    simStatus === 'driving'
      ? t('page.dashboard.subDriving', { sim: sim.name })
      : simStatus === 'garage'
        ? t('page.dashboard.subGarage', { sim: sim.name })
        : simStatus === 'menu'
          ? t('page.dashboard.subMenu', { sim: sim.name })
          : t('page.dashboard.subOffline', { sim: sim.name });

  const titles: Record<ScreenId, [string, string]> = {
    dashboard: [t('page.dashboard.title'), statusSource === 'mock' ? t('page.dashboard.subDemo') : dashboardSub],
    race: [t('page.race.title'), t('page.race.sub')],
    setups: [t('page.setups.title'), t('page.setups.sub')],
    driver: [t('page.driver.title'), t('page.driver.sub')],
    analysis: [t('page.analysis.title'), t('page.analysis.sub')],
    library: [t('page.library.title'), t('page.library.sub')],
    editor: [t('page.editor.title'), t('page.editor.sub')],
    profiles: [t('page.profiles.title'), t('page.profiles.sub')],
    settings: [t('page.settings.title'), t('page.settings.sub')],
  };
  const [pt, ps] = titles[screen];

  return (
    <div className={`app density-${DENSITY} ${screen === "editor" ? "editing" : ""}`}>
      {/* ===== titlebar ===== */}
      <div className="titlebar">
        <div className="tb-brand">
          <div className="tb-logo" />
          <span className="tb-name">
            PIT<b>WALL</b>
          </span>
        </div>
        <div className="tb-sep" />
        <div className="tb-conn">
          <span
            className={`dot ${simStatus === 'driving' || simStatus === 'garage' ? 'live' : 'off'}`}
            style={
              simStatus === 'menu'
                ? { background: '#f5b700', boxShadow: '0 0 8px rgba(245,183,0,0.6)' }
                : simStatus === 'garage'
                  ? { background: 'var(--accent)', boxShadow: '0 0 8px var(--accent)' }
                  : undefined
            }
          />
          {simStatus === 'driving' ? (
            <>
              {t('titlebar.onTrack')}{' '}
              <b style={{ color: 'var(--tx-0)', fontWeight: 600 }}>
                &nbsp;{activeSource ? sourceLabel(activeSource) : t('titlebar.telemetry')}
              </b>
            </>
          ) : simStatus === 'garage' ? (
            <>
              {t('titlebar.inGarage')}{' '}
              <b style={{ color: 'var(--tx-0)', fontWeight: 600 }}>
                &nbsp;{activeSource ? sourceLabel(activeSource) : sim.name}
              </b>
            </>
          ) : simStatus === 'menu' ? (
            <>
              <b style={{ color: 'var(--tx-0)', fontWeight: 600 }}>
                {activeSource ? sourceLabel(activeSource) : sim.name}
              </b>
              &nbsp;· {t('titlebar.inMenu')}
            </>
          ) : (
            t('titlebar.simOffline')
          )}
          <SessionClock />
        </div>
        <div className="tb-spacer" />
      </div>

      {/* ===== body ===== */}
      <div className="body">
        {/* sidebar */}
        <div className="sidebar">
          <div className="side-label">{t('nav.section.workspace')}</div>
          {NAV.map((n) => (
            <div
              key={n.id}
              title={t(n.labelKey)}
              role="button"
              aria-label={t(n.labelKey)}
              tabIndex={0}
              onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.currentTarget.click()}}}
              className={`nav-item ${screen === n.id && !live ? 'active' : ''}`}
              onClick={() => {
                setHomeRecording(undefined);
                setScreen(n.id);
                setLive(false);
              }}
            >
              <Icon name={n.icon} size={19} />
              <span>{t(n.labelKey)}</span>
              {n.badge && <span className="badge">{n.badge}</span>}
            </div>
          ))}

          <div className="side-label">{t('nav.section.overlay')}</div>
          <div className={`nav-item ${live || armed ? 'active' : ''}`} onClick={goLive}>
            <Icon name="live" size={19} />
            <span>{t('nav.goLive')}</span>
            <span className="dot live" style={{ marginLeft: 'auto' }} />
          </div>

          {/* sim switcher */}
          <div className="sim-switch">
            <div className="side-label" style={{ paddingLeft: 12, paddingBottom: 8 }}>{t('nav.section.activeSim')}</div>
            <div className="sim-card" onClick={() => setSimPop((v) => !v)}>
              <div className="sim-badge" style={{ background: sim.bg, color: sim.color }}>{sim.short}</div>
              <div className="sim-meta">
                <div className="nm">{sim.name}</div>
                <div className="st">
                  {isSimOpen(sim.id) ? (
                    <>
                      <span
                        style={{
                          color:
                            simStatus === 'driving'
                              ? 'var(--good)'
                              : simStatus === 'garage'
                                ? 'var(--accent)'
                                : '#f5b700',
                        }}
                      >
                        ●
                      </span>{' '}
                      {simStatusLabel(sim.id)}
                    </>
                  ) : (
                    `○ ${t('sim.status.offline')}`
                  )}
                </div>
              </div>
              <Icon
                name="chevronD"
                size={18}
                style={{ marginLeft: 'auto', color: 'var(--tx-2)', transform: simPop ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}
              />
            </div>
          </div>
          {simPop && (
            <div className="sim-pop">
              {SIMS.map((s) => (
                <div
                  key={s.id}
                  className="sim-opt"
                  onClick={() => {
                    setSource(s.id);
                    setSimPop(false);
                  }}
                >
                  <div className="sim-badge" style={{ background: s.bg, color: s.color }}>{s.short}</div>
                  <div className="sim-meta" style={{ flex: 1 }}>
                    <div className="nm">{s.name}</div>
                    <div className="st">{simStatusLabel(s.id)}</div>
                  </div>
                  {s.id === source && <Icon name="check" size={16} style={{ color: 'var(--accent)' }} />}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* main */}
        <div className="main">
          <div className="topbar">
            <div>
              <div className="page-title">{pt}</div>
              <div className="page-sub">{ps}</div>
            </div>
            <div className="topbar-actions">
              {availableUpdate && (
                <button
                  className="btn"
                  onClick={installUpdate}
                  disabled={updating}
                  title={availableUpdate.notes ?? t('topbar.installUpdateTitle', { version: availableUpdate.version })}
                  style={{ borderColor: 'var(--accent-dim)', color: 'var(--accent)' }}
                >
                  {updating
                    ? t('topbar.updating')
                    : t('topbar.updateVersion', { version: availableUpdate.version })}
                </button>
              )}
              <LanguageSwitcher variant="compact" />
              <button className="btn ghost" onClick={goLive}>
                <Icon name="play" size={16} fill />
                {t('nav.goLive')}
              </button>
            </div>
          </div>

          {screen === 'dashboard' && (
            <Dashboard
              sim={sim}
              active={active}
              onToggle={toggle}
              onGoLive={goLive}
              onEditor={() => setScreen('editor')}
              onAnalysis={id=>openRecording('analysis',id)}
              onProfile={id=>openRecording('driver',id)}
              onRace={id=>openRecording('race',id)}
            />
          )}
          {(screen === 'analysis' || screen === 'driver' || screen === 'race') && (
            <Analysis initialSessionId={homeRecording} profile={screen === 'driver'} race={screen === 'race'} onAnalyze={() => setScreen('analysis')} />
          )}
          {screen === 'setups' && <SetupManager />}
          {screen === 'library' && <Library active={active} onToggle={toggle}
            onTemplates={()=>setScreen('profiles')}
            onEditor={id=>{setWidgetToPlace(id);setScreen('editor')}} />}
          {screen === 'editor' && (
            <LayoutEditor
              initialWidget={widgetToPlace}
              layout={layout}
              active={active}
              monitorId={monitorId}
              onChange={(next, ids) => {setLayout(next); setActive(ids);}}
              armed={armed}
              onClose={() => {setScreen(widgetToPlace?'library':'dashboard');setWidgetToPlace(undefined)}}
              onGoLive={armed ? exitOverlay : goLive}
            />
          )}
          {screen === 'profiles' && (
            <Profiles
              layout={layout}
              active={active}
              onApply={(p) => {
                setLayout(p.layout);
                setActive(p.active);
                setSource(p.source);
              }}
              onApplyPreset={applyPreset}
              onEditor={() => setScreen('editor')}
            />
          )}
          {screen === 'settings' && (
            <Settings
              community={community}
              monitorId={monitorId}
              onMonitorChange={setMonitorId}
            />
          )}
        </div>
      </div>

      {/* In-app preview (browser fallback for "Go Live"). */}
      {live && <LiveOverlay layout={layout} active={active} onExit={() => setLive(false)} />}

      {/* Real overlay is live in its own transparent window (Tauri). */}
      {armed && screen !== 'editor' && (
        <div
          style={{
            position: 'absolute',
            bottom: 18,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 80,
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            whiteSpace: 'nowrap',
            background: 'rgba(5,8,12,0.92)',
            border: '1px solid var(--line-2)',
            borderRadius: 30,
            padding: '10px 10px 10px 18px',
            boxShadow: 'var(--shadow-pop)',
          }}
        >
          <span className="dot live" />
          <span style={{ fontSize: 13, fontWeight: 700, letterSpacing: '0.14em' }}>
            OVERLAY <b style={{ color: 'var(--good)' }}>{t('overlayBar.live')}</b>
          </span>
          <span style={{ fontSize: 11.5, color: 'var(--tx-2)', fontFamily: 'var(--mono)' }}>{t('overlayBar.hotkey')}</span>
          <button className="btn" onClick={exitOverlay} style={{ padding: '6px 12px' }}>
            <Icon name="close" size={14} />
            {t('overlayBar.exit')}
          </button>
        </div>
      )}
    </div>
  );
}
