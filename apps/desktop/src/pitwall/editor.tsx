/* ============================================================
   PITWALL — OverlayScene, Layout Editor, Profiles, Live overlay.
   ============================================================ */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { HudStyleProvider, Icon, useT, WIDGET_CATALOG, type WidgetCatalogEntry } from '@pitwall/ui';
import { SIMS, StatTile, Toggle, PreviewTelemetry } from './screens';
import { ImageSlot } from './ImageSlot';
import {
  DEFAULT_LAYOUT,
  LAYOUT_PRESETS,
  matchPresetId,
  type LayoutPreset,
} from './presets';
import { useProfilesStore, formatRelative, type Profile } from '../store/profiles';
import { useTelemetryStore } from '../store/telemetry';

export { DEFAULT_LAYOUT, LAYOUT_PRESETS, type LayoutPreset } from './presets';

/** Widget placement: position as percentages of the 16:9 canvas, plus
 *  optional per-widget scale, background opacity, and frameless Pro HUD mode. */
export type Layout = Record<
  string,
  { x: number; y: number; scale?: number; opacity?: number; frameless?: boolean }
>;

const CATALOG_BY_ID: Record<string, WidgetCatalogEntry> = Object.fromEntries(
  WIDGET_CATALOG.map((w) => [w.id, w]),
);

const REF_W = 1920; // design width for overlay scale

/** Real display resolution — the overlay window fills this monitor. */
function screenRes(): { w: number; h: number } {
  if (typeof window === 'undefined' || !window.screen) return { w: 0, h: 0 };
  return { w: window.screen.width, h: window.screen.height };
}

interface OverlaySceneProps {
  layout: Layout;
  active: string[];
  scale: number;
  editable?: boolean;
  selected?: string | null;
  onPick?: (id: string) => void;
  onDragStart?: (e: React.PointerEvent, id: string) => void;
  children?: ReactNode;
}

/* shared scene: renders placed widgets over a background */
export function OverlayScene({ layout, active, scale, editable, selected, onPick, onDragStart, children }: OverlaySceneProps) {
  return (
    <>
      {children}
      {active.map((id) => {
        const pos = layout[id] ?? DEFAULT_LAYOUT[id];
        const W = CATALOG_BY_ID[id];
        if (!pos || !W) return null;
        const Comp = W.Comp;
        const isSel = selected === id;
        return (
          <div
            key={id}
            onPointerDown={editable && onDragStart ? (e) => onDragStart(e, id) : undefined}
            onClick={editable && onPick ? () => onPick(id) : undefined}
            style={{
              position: 'absolute',
              left: `${pos.x}%`,
              top: `${pos.y}%`,
              width: W.w,
              // Fit-to-canvas scale × the widget's own size multiplier.
              transform: `scale(${scale * (pos.scale ?? 1)})`,
              transformOrigin: 'top left',
              cursor: editable ? 'grab' : 'default',
              outline: isSel ? '2px solid var(--accent)' : 'none',
              outlineOffset: 4,
              borderRadius: 12,
              boxShadow: isSel ? '0 0 0 6px var(--accent-glow)' : 'none',
              transition: 'box-shadow .12s, outline .12s',
              touchAction: 'none',
              userSelect: 'none',
            }}
          >
            <HudStyleProvider
              value={{
                frameless: pos.frameless ?? true,
                opacity: pos.opacity ?? 0.84,
              }}
            >
              <Comp />
            </HudStyleProvider>
          </div>
        );
      })}
    </>
  );
}

/* track-cam style fallback background (used when no image is dropped) */
export function SceneBackdrop() {
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg,#0b1620 0%,#0a1118 40%,#06080c 100%)' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: '46%', height: 2, background: 'linear-gradient(90deg,transparent,rgba(120,160,190,0.35),transparent)' }} />
      <div style={{ position: 'absolute', left: '50%', bottom: 0, width: '160%', height: '54%', transform: 'translateX(-50%)', background: 'linear-gradient(180deg,#10161d,#05070a)', clipPath: 'polygon(38% 0, 62% 0, 100% 100%, 0% 100%)' }} />
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', bottom: `${i * 11}%`, width: `${6 + i * 5}px`, height: `${10 + i * 8}px`, background: 'rgba(255,255,255,0.22)', borderRadius: 2 }} />
      ))}
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(70% 50% at 50% 60%, transparent, rgba(0,0,0,0.55))' }} />
    </div>
  );
}

/* =================== LAYOUT EDITOR =================== */
interface LayoutEditorProps {
  layout: Layout;
  setLayout: React.Dispatch<React.SetStateAction<Layout>>;
  active: string[];
  onToggle: (id: string) => void;
  onApplyPreset: (preset: LayoutPreset) => void;
  onGoLive: () => void;
}

export function LayoutEditor({
  layout,
  setLayout,
  active,
  onToggle,
  onApplyPreset,
  onGoLive,
}: LayoutEditorProps) {
  const { t } = useT();
  const canvasRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  const [selected, setSelected] = useState<string | null>('inputs');
  const [snap, setSnap] = useState(true);
  const activePresetId = matchPresetId(active);
  const res = `${screenRes().w} × ${screenRes().h}`;
  const drag = useRef<{ id: string; startX: number; startY: number; ox: number; oy: number; rect: DOMRect } | null>(null);

  useEffect(() => {
    const measure = () => {
      if (canvasRef.current) setScale(canvasRef.current.clientWidth / REF_W);
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (canvasRef.current) ro.observe(canvasRef.current);
    return () => ro.disconnect();
  }, []);

  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    let nx = d.ox + ((e.clientX - d.startX) / d.rect.width) * 100;
    let ny = d.oy + ((e.clientY - d.startY) / d.rect.height) * 100;
    if (snap) {
      nx = Math.round(nx / 2.5) * 2.5;
      ny = Math.round(ny / 2.5) * 2.5;
    }
    nx = Math.max(0, Math.min(92, nx));
    ny = Math.max(0, Math.min(90, ny));
    setLayout((L) => ({ ...L, [d.id]: { ...(L[d.id] ?? DEFAULT_LAYOUT[d.id]), x: nx, y: ny } }));
  };
  const onUp = () => {
    drag.current = null;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
  };
  const onDragStart = (e: React.PointerEvent, id: string) => {
    e.preventDefault();
    setSelected(id);
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const pos = layout[id] ?? DEFAULT_LAYOUT[id];
    if (!pos) return;
    drag.current = { id, startX: e.clientX, startY: e.clientY, ox: pos.x, oy: pos.y, rect };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className="page-anim" style={{ flex: 1, display: 'flex', minHeight: 0 }}>
      {/* canvas area */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, padding: 24, gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="chip">
            <Icon name="layout" size={14} />
            {res}
          </span>
          <button
            className="chip"
            onClick={() => setSnap((s) => !s)}
            style={{ cursor: 'pointer', color: snap ? 'var(--accent)' : 'var(--tx-1)', borderColor: snap ? 'var(--accent-dim)' : 'var(--line)' }}
          >
            <span className={`dot ${snap ? 'live' : 'off'}`} />
            {t('editor.snap')}
          </button>
          <span style={{ width: 1, height: 18, background: 'var(--line)', margin: '0 2px' }} />
          <span style={{ fontSize: 10.5, letterSpacing: '0.12em', color: 'var(--tx-2)', fontWeight: 700 }}>{t('editor.presets')}</span>
          {LAYOUT_PRESETS.map((preset) => {
            const isCurrent = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                className="chip"
                title={t(preset.taglineKey)}
                onClick={() => {
                  onApplyPreset(preset);
                  setSelected(preset.active[0] ?? null);
                }}
                style={{
                  cursor: 'pointer',
                  background: isCurrent ? 'var(--accent)' : 'var(--bg-3)',
                  color: isCurrent ? '#04141a' : 'var(--tx-1)',
                  borderColor: isCurrent ? 'transparent' : 'var(--line)',
                  fontWeight: isCurrent ? 700 : 500,
                }}
              >
                {t(preset.nameKey)}
              </button>
            );
          })}
          <button className="btn primary" style={{ marginLeft: 'auto' }} onClick={onGoLive}>
            <Icon name="play" size={16} fill />
            {t('dashboard.armOverlay')}
          </button>
        </div>
        <div style={{ flex: 1, display: 'grid', placeItems: 'center', minHeight: 0 }}>
          <div
            ref={canvasRef}
            style={{
              width: '100%',
              maxWidth: 'min(100%, 1100px)',
              aspectRatio: '16/9',
              position: 'relative',
              borderRadius: 12,
              overflow: 'hidden',
              border: '1px solid var(--line-2)',
              boxShadow: 'var(--shadow-2)',
              background: '#06080c',
              backgroundImage: snap
                ? 'linear-gradient(rgba(255,255,255,0.04) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,0.04) 1px,transparent 1px)'
                : 'none',
              backgroundSize: '5% 8.88%',
            }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelected(null);
            }}
          >
            <SceneBackdrop />
            <PreviewTelemetry>
              <OverlayScene layout={layout} active={active} scale={scale} editable selected={selected} onPick={setSelected} onDragStart={onDragStart} />
            </PreviewTelemetry>
          </div>
        </div>
      </div>
      {/* inspector */}
      <div style={{ width: 280, flex: '0 0 280px', borderLeft: '1px solid var(--line)', background: 'var(--bg-0)', padding: 18, overflowY: 'auto' }}>
        <div style={{ fontSize: 11, letterSpacing: '0.16em', color: 'var(--tx-2)', fontWeight: 700, marginBottom: 12 }}>{t('editor.widgetsOnCanvas')}</div>
        {WIDGET_CATALOG.map((w) => {
          const on = active.includes(w.id);
          return (
            <div
              key={w.id}
              onClick={() => on && setSelected(w.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 11,
                padding: '9px 10px',
                borderRadius: 9,
                marginBottom: 4,
                cursor: on ? 'pointer' : 'default',
                background: selected === w.id ? 'var(--bg-3)' : 'transparent',
                border: selected === w.id ? '1px solid var(--accent-dim)' : '1px solid transparent',
                opacity: on ? 1 : 0.5,
              }}
            >
              <div style={{ width: 28, height: 28, borderRadius: 7, background: 'var(--bg-3)', display: 'grid', placeItems: 'center', color: on ? 'var(--accent)' : 'var(--tx-2)' }}>
                <Icon name={w.icon} size={15} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t(w.nameKey)}</div>
                <div style={{ fontSize: 10.5, color: 'var(--tx-2)' }}>{on ? `x ${(layout[w.id] ?? DEFAULT_LAYOUT[w.id])?.x.toFixed(0)} · y ${(layout[w.id] ?? DEFAULT_LAYOUT[w.id])?.y.toFixed(0)}` : t('common.hidden')}</div>
              </div>
              <Toggle on={on} onClick={() => onToggle(w.id)} />
            </div>
          );
        })}
        <div style={{ marginTop: 18, paddingTop: 18, borderTop: '1px solid var(--line)' }}>
          <div style={{ fontSize: 11, letterSpacing: '0.16em', color: 'var(--tx-2)', fontWeight: 700, marginBottom: 10 }}>{t('editor.selected')}</div>
          {selected ? (
            <InspectorBody id={selected} pos={layout[selected] ?? DEFAULT_LAYOUT[selected]} setLayout={setLayout} />
          ) : (
            <div style={{ fontSize: 12.5, color: 'var(--tx-2)' }}>{t('editor.selectHint')}</div>
          )}
        </div>
      </div>
    </div>
  );
}

function InspectorBody({
  id,
  pos,
  setLayout,
}: {
  id: string;
  pos?: { x: number; y: number; scale?: number; opacity?: number; frameless?: boolean };
  setLayout: React.Dispatch<React.SetStateAction<Layout>>;
}) {
  const { t } = useT();
  const w = CATALOG_BY_ID[id];
  if (!pos || !w) return null;
  const patch = (next: Partial<Layout[string]>) =>
    setLayout((L) => ({ ...L, [id]: { ...(L[id] ?? DEFAULT_LAYOUT[id] ?? pos), ...next } }));
  const set = (axis: 'x' | 'y', v: number) =>
    patch({ [axis]: Math.max(0, Math.min(95, v)) });
  const setScale = (pct: number) =>
    patch({ scale: Math.max(60, Math.min(140, pct)) / 100 });
  const setOpacity = (pct: number) =>
    patch({ opacity: Math.max(0, Math.min(100, pct)) / 100 });
  const scalePct = Math.round((pos.scale ?? 1) * 100);
  const opacityPct = Math.round((pos.opacity ?? 0.84) * 100);
  const frameless = pos.frameless ?? true;
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 14 }}>
        <div style={{ width: 30, height: 30, borderRadius: 7, background: 'var(--bg-3)', display: 'grid', placeItems: 'center', color: 'var(--accent)' }}>
          <Icon name={w.icon} size={16} />
        </div>
        <div style={{ fontSize: 14, fontWeight: 700 }}>{t(w.nameKey)}</div>
      </div>
      {(['x', 'y'] as const).map((k) => (
        <div key={k} style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--tx-1)', marginBottom: 5 }}>
            <span>{k === 'x' ? t('editor.horizontal') : t('editor.vertical')}</span>
            <span className="mono" style={{ color: 'var(--accent)' }}>{pos[k].toFixed(0)}%</span>
          </div>
          <input type="range" min="0" max="95" value={pos[k]} onChange={(e) => set(k, +e.target.value)} style={{ width: '100%', accentColor: 'var(--accent)' }} />
        </div>
      ))}
      <div style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--tx-1)', marginBottom: 5 }}>
          <span>{t('editor.scale')}</span>
          <span className="mono" style={{ color: 'var(--accent)' }}>{scalePct}%</span>
        </div>
        <input
          type="range"
          min="60"
          max="140"
          value={scalePct}
          onChange={(e) => setScale(+e.target.value)}
          style={{ width: '100%', accentColor: 'var(--accent)' }}
        />
      </div>
      <div style={{ marginBottom: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--tx-1)', marginBottom: 5 }}>
          <span>{t('editor.bgOpacity')}</span>
          <span className="mono" style={{ color: 'var(--accent)' }}>{opacityPct}%</span>
        </div>
        <input
          type="range"
          min="0"
          max="100"
          value={opacityPct}
          onChange={(e) => setOpacity(+e.target.value)}
          style={{ width: '100%', accentColor: 'var(--accent)' }}
        />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, borderTop: '1px solid var(--line)' }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 600 }}>{t('editor.framelessTitle')}</div>
          <div style={{ fontSize: 10.5, color: 'var(--tx-2)' }}>{t('editor.framelessSub')}</div>
        </div>
        <Toggle on={frameless} onClick={() => patch({ frameless: !frameless })} />
      </div>
    </div>
  );
}

/* =================== PROFILES =================== */
interface ProfilesProps {
  /** Current overlay layout — snapshotted when saving a new profile. */
  layout: Layout;
  /** Currently active widgets — snapshotted when saving a new profile. */
  active: string[];
  /** Load a saved profile back into the live overlay/editor state. */
  onApply: (p: Profile) => void;
  /** Load one of the built-in starter presets in 1 click. */
  onApplyPreset: (preset: LayoutPreset) => void;
  onEditor: () => void;
}

export function Profiles({ layout, active, onApply, onApplyPreset, onEditor }: ProfilesProps) {
  const { locale, t } = useT();
  const profiles = useProfilesStore((s) => s.profiles);
  const save = useProfilesStore((s) => s.save);
  const remove = useProfilesStore((s) => s.remove);
  const source = useTelemetryStore((s) => s.source);
  const session = useTelemetryStore((s) => s.session);

  const [selId, setSelId] = useState<string | null>(null);
  const selProfile = profiles.find((p) => p.id === selId) ?? (!selId ? profiles[0] ?? null : null);
  const selPreset = selProfile
    ? null
    : LAYOUT_PRESETS.find((p) => `preset:${p.id}` === selId) ??
      (profiles.length === 0 ? LAYOUT_PRESETS[0] : null);
  const [scale, setScale] = useState(0.4);
  const prevRef = useRef<HTMLDivElement>(null);
  const sim = selProfile ? SIMS.find((s) => s.id === selProfile.source) ?? SIMS[0] : SIMS[0];
  const { w: screenW, h: screenH } = screenRes();
  const activeKey = selProfile?.id ?? (selPreset ? `preset:${selPreset.id}` : null);

  useEffect(() => {
    const measure = () => {
      if (prevRef.current) setScale(prevRef.current.clientWidth / REF_W);
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (prevRef.current) ro.observe(prevRef.current);
    return () => ro.disconnect();
  }, [activeKey]);

  /** Snapshot the current layout / widgets / sim as a new saved profile. */
  const handleNew = () => {
    const simName = SIMS.find((s) => s.id === source)?.name ?? 'Overlay';
    const name = session?.trackName
      ? `${simName} · ${session.trackName}`
      : t('profiles.defaultName', { sim: simName });
    const created = save({ name, source, layout, active });
    setSelId(created.id);
  };

  return (
    <div className="page-anim" style={{ flex: 1, display: 'flex', minHeight: 0 }}>
      <div style={{ width: 360, flex: '0 0 360px', borderRight: '1px solid var(--line)', overflowY: 'auto', padding: 22 }}>
        <button className="btn primary" style={{ width: '100%', justifyContent: 'center', marginBottom: 16 }} onClick={handleNew}>
          <Icon name="plus" size={16} />
          {t('profiles.saveCurrent')}
        </button>

        <div style={{ fontSize: 11, letterSpacing: '0.14em', color: 'var(--tx-2)', fontWeight: 700, marginBottom: 10 }}>
          {t('profiles.savedHeading')}
        </div>
        {profiles.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--tx-2)', lineHeight: 1.55, padding: '2px 2px 16px' }}>
            {t('profiles.emptyStart')}{' '}
            <b style={{ color: 'var(--tx-1)' }}>{t('profiles.saveCurrent')}</b>.
          </div>
        ) : (
          <div className="stagger" style={{ marginBottom: 18 }}>
            {profiles.map((p, i) => {
              const ps = SIMS.find((s) => s.id === p.source) ?? SIMS[0];
              const on = selProfile?.id === p.id;
              return (
                <div
                  key={p.id}
                  onClick={() => setSelId(p.id)}
                  className="card inter"
                  style={{ padding: 14, marginBottom: 10, cursor: 'pointer', borderColor: on ? 'var(--accent-dim)' : 'var(--line)', background: on ? 'var(--bg-3)' : 'var(--bg-2)', animationDelay: `${i * 0.05}s` }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                    <div className="sim-badge" style={{ background: ps.bg, color: ps.color, width: 34, height: 34, flex: '0 0 34px', fontSize: 11 }}>{ps.short}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14.5, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--tx-2)' }}>{ps.name}</div>
                    </div>
                    <button
                      className="btn ghost"
                      style={{ padding: 6 }}
                      title={t('profiles.deleteProfile')}
                      onClick={(e) => {
                        e.stopPropagation();
                        remove(p.id);
                        if (selId === p.id) setSelId(null);
                      }}
                    >
                      <Icon name="close" size={14} />
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 11 }}>
                    <span className="chip">
                      <Icon name="grid" size={12} />
                      {t('profiles.widgetsCount', { count: p.active.length })}
                    </span>
                    <span className="chip" style={{ marginLeft: 'auto', color: 'var(--tx-2)' }}>{formatRelative(p.savedAt, Date.now(), locale)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div style={{ fontSize: 11, letterSpacing: '0.14em', color: 'var(--tx-2)', fontWeight: 700, marginBottom: 10, marginTop: 6 }}>
          {t('profiles.starterPresets')}
        </div>
        <div>
          {LAYOUT_PRESETS.map((preset) => {
            const key = `preset:${preset.id}`;
            const on = selPreset?.id === preset.id;
            return (
              <div
                key={preset.id}
                onClick={() => setSelId(key)}
                className="card inter"
                style={{
                  padding: 13,
                  marginBottom: 10,
                  cursor: 'pointer',
                  borderColor: on ? 'var(--accent-dim)' : 'var(--line)',
                  background: on ? 'var(--bg-3)' : 'var(--bg-2)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div className="sim-badge" style={{ background: 'rgba(245,183,0,0.16)', color: '#f5b700', width: 32, height: 32, flex: '0 0 32px', fontSize: 10.5 }}>
                    LMU
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{t(preset.nameKey)}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--tx-2)' }}>{t('profiles.builtIn', { count: preset.active.length })}</div>
                  </div>
                  <button
                    type="button"
                    className="chip"
                    style={{ cursor: 'pointer', color: 'var(--accent)', borderColor: 'var(--accent-dim)' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onApplyPreset(preset);
                    }}
                  >
                    {t('common.apply')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div style={{ flex: 1, minWidth: 0, padding: 28, overflowY: 'auto' }}>
        {selProfile ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}>
              <div>
                <div style={{ fontSize: 24, fontWeight: 700 }}>{selProfile.name}</div>
                <div style={{ fontSize: 14, color: 'var(--tx-1)', marginTop: 3 }}>
                  {t('profiles.widgetsCount', { count: selProfile.active.length })} · <span style={{ color: sim.color }}>{sim.name}</span> · {t('profiles.savedMeta', { when: formatRelative(selProfile.savedAt, Date.now(), locale) })}
                </div>
              </div>
              <button className="btn" style={{ marginLeft: 'auto' }} onClick={() => { onApply(selProfile); onEditor(); }}>
                <Icon name="layout" size={16} />
                {t('profiles.openInEditor')}
              </button>
            </div>
            <div ref={prevRef} style={{ marginTop: 20, width: '100%', aspectRatio: '16/9', position: 'relative', borderRadius: 12, overflow: 'hidden', border: '1px solid var(--line-2)', boxShadow: 'var(--shadow-2)' }}>
              <SceneBackdrop />
              <PreviewTelemetry>
                <OverlayScene layout={selProfile.layout} active={selProfile.active} scale={scale} editable={false} />
              </PreviewTelemetry>
              <button
                className="chip"
                style={{ position: 'absolute', left: 14, bottom: 14, cursor: 'pointer', background: 'rgba(0,0,0,0.6)' }}
                onClick={() => onApply(selProfile)}
              >
                <Icon name="check" size={13} />
                {t('profiles.applyToOverlay')}
              </button>
            </div>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(3,1fr)', marginTop: 20 }}>
              <StatTile label={t('profiles.statWidgets')} value={selProfile.active.length} sub={t('profiles.statOnLayout')} />
              <StatTile label={t('profiles.statResolution')} value={screenW} unit={`× ${screenH}`} sub={t('profiles.statThisDisplay')} />
              <StatTile label={t('profiles.statSaved')} value={formatRelative(selProfile.savedAt, Date.now(), locale)} />
            </div>
          </>
        ) : selPreset ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 6 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 24, fontWeight: 700 }}>{t(selPreset.nameKey)}</span>
                  <span className="chip" style={{ color: 'var(--accent)', borderColor: 'var(--accent-dim)' }}>{t('profiles.starterPresetBadge')}</span>
                </div>
                <div style={{ fontSize: 13.5, color: 'var(--tx-1)', marginTop: 4 }}>{t(selPreset.taglineKey)}</div>
              </div>
              <button className="btn primary" style={{ marginLeft: 'auto', flexShrink: 0 }} onClick={() => { onApplyPreset(selPreset); onEditor(); }}>
                <Icon name="layout" size={16} />
                {t('profiles.loadInEditor')}
              </button>
            </div>
            <div ref={prevRef} style={{ marginTop: 20, width: '100%', aspectRatio: '16/9', position: 'relative', borderRadius: 12, overflow: 'hidden', border: '1px solid var(--line-2)', boxShadow: 'var(--shadow-2)' }}>
              <SceneBackdrop />
              <PreviewTelemetry>
                <OverlayScene layout={selPreset.layout} active={selPreset.active} scale={scale} editable={false} />
              </PreviewTelemetry>
              <button
                className="chip"
                style={{ position: 'absolute', left: 14, bottom: 14, cursor: 'pointer', background: 'rgba(0,0,0,0.68)', color: 'var(--accent)', borderColor: 'var(--accent-dim)' }}
                onClick={() => onApplyPreset(selPreset)}
              >
                <Icon name="check" size={13} />
                {t('profiles.applyPresetNow')}
              </button>
            </div>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(3,1fr)', marginTop: 20 }}>
              <StatTile label={t('profiles.statWidgets')} value={selPreset.active.length} sub={t('profiles.statPreArranged')} />
              <StatTile label={t('profiles.statResolution')} value={screenW} unit={`× ${screenH}`} sub={t('profiles.statAutoScaled')} />
              <StatTile label={t('profiles.statMode')} value={t('profiles.statFrameless')} sub={t('profiles.statEditablePerWidget')} />
            </div>
          </>
        ) : (
          <div style={{ display: 'grid', placeItems: 'center', height: '100%', color: 'var(--tx-2)', fontSize: 14, textAlign: 'center' }}>
            <div>
              <Icon name="profile" size={32} style={{ color: 'var(--tx-2)', marginBottom: 12 }} />
              <div>{t('profiles.noneSelected')}</div>
              <div style={{ fontSize: 12.5, marginTop: 4 }}>{t('profiles.noneSelectedSub')}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* =================== LIVE OVERLAY =================== */
export function LiveOverlay({ layout, active, onExit }: { layout: Layout; active: string[]; onExit: () => void }) {
  const { t } = useT();
  const [scale, setScale] = useState(1);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const measure = () => {
      if (ref.current) setScale(ref.current.clientWidth / REF_W);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  return (
    <div ref={ref} style={{ position: 'absolute', inset: 0, background: '#05070a', overflow: 'hidden', zIndex: 60 }} className="page-anim">
      <SceneBackdrop />
      <ImageSlot style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} fit="cover" placeholder={t('liveOverlay.dropScreenshot')} />
      <OverlayScene layout={layout} active={active} scale={scale} editable={false} />
      {/* armed status bar */}
      <div
        style={{
          position: 'absolute',
          top: 16,
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          background: 'rgba(5,8,12,0.78)',
          border: '1px solid var(--line-2)',
          borderRadius: 30,
          padding: '8px 16px',
          backdropFilter: 'blur(8px)',
          zIndex: 70,
        }}
      >
        <span className="tb-logo" style={{ width: 18, height: 18 }} />
        <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.16em' }}>
          PITWALL <b style={{ color: 'var(--good)' }}>{t('liveOverlay.armed')}</b>
        </span>
        <span className="dot live" />
        <span style={{ fontSize: 11.5, color: 'var(--tx-2)', fontFamily: 'var(--mono)' }}>{t('liveOverlay.hotkey')}</span>
      </div>
      <button className="btn" onClick={onExit} style={{ position: 'absolute', top: 16, right: 16, zIndex: 70, background: 'rgba(5,8,12,0.78)', backdropFilter: 'blur(8px)' }}>
        <Icon name="close" size={16} />
        {t('overlayBar.exit')}
      </button>
      <div style={{ position: 'absolute', bottom: 16, left: 16, zIndex: 70, fontSize: 11.5, color: 'var(--tx-2)', fontFamily: 'var(--mono)', background: 'rgba(5,8,12,0.6)', padding: '6px 12px', borderRadius: 8 }}>
        {t('liveOverlay.dropHint')}
      </div>
    </div>
  );
}
