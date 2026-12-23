/* ============================================================
   PITWALL — OverlayScene, Layout Editor, Profiles, Live overlay.
   ============================================================ */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { HudStyleProvider, Icon, useT, WIDGET_CATALOG, type WidgetCatalogEntry } from '@pitwall/ui';
import { invoke } from '@tauri-apps/api/core';
import { fitCanvas, hudScale, limits, place, type Point, type Size } from './layoutGeometry';
import './layoutEditor.css';
import { SIMS, StatTile, PreviewTelemetry, type MonitorInfo } from './screens';
import { ImageSlot } from './ImageSlot';
import { DEFAULT_LAYOUT, LAYOUT_PRESETS, type LayoutPreset } from './presets';
import { useProfilesStore, formatRelative, type Profile } from '../store/profiles';
import { useTelemetryStore } from '../store/telemetry';

export { DEFAULT_LAYOUT, LAYOUT_PRESETS, type LayoutPreset } from './presets';

/** Widget placement: position as percentages of the target display, plus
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
  resizeLabel?: string;
  onDragStart?: (e: React.PointerEvent, id: string, resize?: boolean) => void;
  children?: ReactNode;
}

/* shared scene: renders placed widgets over a background */
export function OverlayScene({
  layout,
  active,
  scale,
  editable,
  selected,
  resizeLabel,
  onDragStart,
  children,
}: OverlaySceneProps) {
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
            data-widget={id}
            className={editable ? 'hud-movable' : undefined}
            style={{
              position: 'absolute',
              left: `${pos.x}%`,
              top: `${pos.y}%`,
              width: W.w,
              // Fit-to-canvas scale × the widget's own size multiplier.
              transform: `scale(${scale * (pos.scale ?? 1)})`,
              transformOrigin: 'top left',
              cursor: editable ? 'grab' : 'default',
              zIndex: isSel ? 2 : undefined,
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
            {editable && isSel && onDragStart && (
              <button
                className="hud-resize"
                title={resizeLabel}
                aria-label={resizeLabel}
                style={{ transform: 'scale(' + 1 / (scale * (pos.scale ?? 1)) + ')' }}
                onPointerDown={(e) => onDragStart(e, id, true)}
              >
                ↘
              </button>
            )}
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
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(180deg,#0b1620 0%,#0a1118 40%,#06080c 100%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: '46%',
          height: 2,
          background: 'linear-gradient(90deg,transparent,rgba(120,160,190,0.35),transparent)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: '50%',
          bottom: 0,
          width: '160%',
          height: '54%',
          transform: 'translateX(-50%)',
          background: 'linear-gradient(180deg,#10161d,#05070a)',
          clipPath: 'polygon(38% 0, 62% 0, 100% 100%, 0% 100%)',
        }}
      />
      {[0, 1, 2, 3, 4].map((i) => (
        <div
          key={i}
          style={{
            position: 'absolute',
            left: '50%',
            transform: 'translateX(-50%)',
            bottom: `${i * 11}%`,
            width: `${6 + i * 5}px`,
            height: `${10 + i * 8}px`,
            background: 'rgba(255,255,255,0.22)',
            borderRadius: 2,
          }}
        />
      ))}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'radial-gradient(70% 50% at 50% 60%, transparent, rgba(0,0,0,0.55))',
        }}
      />
    </div>
  );
}

/* =================== LAYOUT EDITOR =================== */
interface LayoutEditorProps {
  initialWidget?:string;
  layout: Layout;
  active: string[];
  monitorId: string | null;
  onChange: (layout: Layout, active: string[]) => void;
  onGoLive: () => void;
  onClose: () => void;
  armed: boolean;
}

type Snapshot = { layout: Layout; active: string[]; selected: string | null };
type Gesture = {
  id: string;
  pointer: number;
  start: Point;
  origin: Layout[string];
  size: Size;
  canvas: DOMRect;
  resize: boolean;
  before: Snapshot;
  moved: boolean;
};

function useTargetDisplay(monitorId: string | null) {
  const [monitor, setMonitor] = useState<Size | null>(null);
  const [display, setDisplay] = useState(screenRes);
  useEffect(() => {
    const update = () => setDisplay(screenRes());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  useEffect(() => {
    let cancelled = false;
    if (monitorId && '__TAURI_INTERNALS__' in window) {
      invoke<MonitorInfo[]>('list_monitors')
        .then((list) => {
          if (!cancelled) setMonitor(list.find((m) => m.id === monitorId) ?? null);
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [monitorId]);
  return monitor ?? { width: display.w || 1920, height: display.h || 1080 };
}

export function LayoutEditor({
  initialWidget,
  layout,
  active,
  monitorId,
  onChange,
  onGoLive,
  onClose,
  armed,
}: LayoutEditorProps) {
  const { t } = useT();
  const screen = useTargetDisplay(monitorId);
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState<Size>({ width: 0, height: 0 });
  const scene = fitCanvas(space, screen);
  const scale = hudScale(scene);
  const [selected, select] = useState<string | null>(initialWidget && active.includes(initialWidget) ? initialWidget : active[0] ?? null);
  const [panel, setPanel] = useState(true);
  const [snap, setSnap] = useState(true);
  const [photo, setPhoto] = useState<File>();
  const [url, setUrl] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const [past, setPast] = useState<Snapshot[]>([]);
  const [future, setFuture] = useState<Snapshot[]>([]);
  const gesture = useRef<Gesture | null>(null);
  const adjusting = useRef(false);
  const [dragging, setDragging] = useState(false);
  const state = { layout, active, selected };
  const entry = selected && active.includes(selected) ? CATALOG_BY_ID[selected] : null;
  const pos = entry ? (layout[entry.id] ?? DEFAULT_LAYOUT[entry.id]) : null;
  const [sizes, setSizes] = useState<Record<string, Size>>({});

  useLayoutEffect(() => {
    const node = area.current;
    if (!node) return;
    const measure = () => setSpace({ width: node.clientWidth, height: node.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const observer = new ResizeObserver((entries) => {
      setSizes((prev) => {
        const next = { ...prev };
        for (const { target } of entries) {
          const el = target as HTMLElement;
          if (el.dataset.widget)
            next[el.dataset.widget] = { width: el.offsetWidth, height: el.offsetHeight };
        }
        return next;
      });
    });
    canvas.current?.querySelectorAll('[data-widget]').forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [active, scale > 0]);
  useEffect(() => {
    if (!photo) {
      setUrl('');
      return;
    }
    const src = URL.createObjectURL(photo);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  }, [photo]);

  function remember(before: Snapshot = state) {
    setPast((p) => [...p.slice(-49), before]);
    setFuture([]);
  }
  function restore(s: Snapshot) {
    onChange(s.layout, s.active);
    select(s.selected);
  }
  function undo(redo = false) {
    if (gesture.current) return;
    const from = redo ? future : past;
    if (!from.length) return;
    (redo ? setFuture : setPast)(from.slice(0, -1));
    (redo ? setPast : setFuture)((p) => [...p, state]);
    restore(from[from.length - 1]);
  }
  function toggle(id: string) {
    remember();
    const remove = active.includes(id);
    const ids = remove ? active.filter((x) => x !== id) : [...active, id];
    onChange(layout, ids);
    select(remove ? (selected === id ? (ids[0] ?? null) : selected) : id);
  }
  function bounds(id: string, value: Layout[string], size = sizes[id]) {
    return limits(screen, size ?? { width: CATALOG_BY_ID[id].w, height: 0 }, value.scale ?? 1);
  }
  function change(patch: Partial<Layout[string]>, save = true) {
    if (!entry || !pos) return;
    const next = { ...pos, ...patch };
    if (save && !adjusting.current) remember();
    onChange({ ...layout, [entry.id]: { ...next, ...place(next, bounds(entry.id, next)) } }, active);
  }
  function start(e: React.PointerEvent, id: string, resize = false) {
    if (e.button !== 0 || gesture.current || !canvas.current) return;
    e.preventDefault();
    e.stopPropagation();
    select(id);
    const node = (e.target as HTMLElement).closest<HTMLElement>('[data-widget]');
    if (!node) return;
    canvas.current.focus();
    canvas.current.setPointerCapture(e.pointerId);
    gesture.current = {
      id,
      pointer: e.pointerId,
      start: { x: e.clientX, y: e.clientY },
      origin: layout[id] ?? DEFAULT_LAYOUT[id],
      size: { width: node.offsetWidth, height: node.offsetHeight },
      canvas: canvas.current.getBoundingClientRect(),
      before: state,
      resize,
      moved: false,
    };
  }
  function move(e: React.PointerEvent) {
    const g = gesture.current;
    if (!g || g.pointer !== e.pointerId) return;
    const dx = e.clientX - g.start.x,
      dy = e.clientY - g.start.y;
    if (!g.moved) {
      if (Math.hypot(dx, dy) < 2) return;
      g.moved = true;
      remember(g.before);
      setDragging(true);
    }
    const next = { ...g.origin };
    if (g.resize) {
      const { width: w, height: h } = g.size;
      const diff = (dx * w + dy * h) / (scale * (w * w + h * h));
      next.scale = Math.min(1.4, Math.max(0.6, Math.round(((g.origin.scale ?? 1) + diff) * 100) / 100));
    } else {
      next.x += (dx / g.canvas.width) * 100;
      next.y += (dy / g.canvas.height) * 100;
    }
    const xy = place(next, bounds(g.id, next, g.size), !g.resize && snap && !e.altKey);
    onChange({ ...layout, [g.id]: { ...next, ...xy } }, active);
  }
  function end(e: React.PointerEvent) {
    if (gesture.current?.pointer !== e.pointerId) return;
    gesture.current = null;
    setDragging(false);
  }
  function key(e: React.KeyboardEvent) {
    if (gesture.current) return;
    if (e.key === 'Escape') {
      onClose();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase())) {
      e.preventDefault();
      undo(e.shiftKey || e.key.toLowerCase() === 'y');
      return;
    }
    if (!entry || !pos || (e.target as HTMLElement).matches('input,select')) return;
    if (e.key === 'Delete') {
      toggle(entry.id);
      return;
    }
    const arrows: Record<string, [number, number]> = {
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
    };
    const dir = arrows[e.key];
    if (!dir) return;
    e.preventDefault();
    const step = e.shiftKey ? 10 : 1;
    change(
      {
        x: pos.x + (dir[0] * step * 100) / screen.width,
        y: pos.y + (dir[1] * step * 100) / screen.height,
      },
      !e.repeat,
    );
  }
  function slider(label: string, value: number, min: number, max: number, apply: (n: number) => void) {
    return (
      <label className="hud-slider">
        <span>{label}</span>
        <b className="mono">{Math.round(value)}%</b>
        <input
          type="range"
          min={min}
          max={max}
          step="1"
          value={value}
          onPointerDown={() => {
            remember();
            adjusting.current = true;
          }}
          onPointerUp={() => {
            adjusting.current = false;
          }}
          onPointerCancel={() => {
            adjusting.current = false;
          }}
          onBlur={() => {
            adjusting.current = false;
          }}
          onChange={(e) => apply(Number(e.target.value))}
        />
      </label>
    );
  }
  // A header or a taller live widget can push a previously valid position over the edge.
  useLayoutEffect(() => {
    if (!entry || !pos || !sizes[entry.id] || gesture.current) return;
    const xy = place(pos, bounds(entry.id, pos));
    if (xy.x !== pos.x || xy.y !== pos.y) change(xy, false);
  }, [entry, pos, sizes, screen.width, screen.height]);
  const max = entry && pos ? bounds(entry.id, pos) : { x: 100, y: 100 };
  return (
    <section className="hud-editor" onKeyDown={key} aria-label={t('nav.editor')}>
      <header className="hud-tools">
        <button autoFocus className="btn ghost" onClick={onClose}>
          ← {t('editor.done')}
        </button>
        <select
          aria-label={t('editor.presets')}
          value=""
          onChange={(e) => {
            const p = LAYOUT_PRESETS.find((p) => p.id === e.target.value);
            if (p) {
              remember();
              restore({ layout: p.layout, active: p.active, selected: p.active[0] });
            }
          }}
        >
          <option value="" disabled>
            {t('editor.presets')}
          </option>
          {LAYOUT_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {t(p.nameKey)}
            </option>
          ))}
        </select>
        <button
          className="btn"
          disabled={!past.length}
          onClick={() => undo()}
          aria-label={t('editor.undo')}
          title={t('editor.undo')}
        >
          ↶
        </button>
        <button
          className="btn"
          disabled={!future.length}
          onClick={() => undo(true)}
          aria-label={t('editor.redo')}
          title={t('editor.redo')}
        >
          ↷
        </button>
        <button className="btn" aria-pressed={snap} onClick={() => setSnap(!snap)}>
          <Icon name="grid" />
          {t('editor.snap')}
        </button>
        <button className="btn" onClick={() => (photo ? setPhoto(undefined) : input.current?.click())}>
          {photo ? t('editor.clearPhoto') : t('editor.photo')}
        </button>
        <input
          hidden
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            setPhoto(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <button
          className="btn"
          style={{ marginLeft: 'auto' }}
          aria-pressed={panel}
          onClick={() => setPanel(!panel)}
        >
          <Icon name="layout" /> {t('editor.panel')} · {active.length}
        </button>
        <button className="btn primary" disabled={!active.length && !armed} onClick={onGoLive}>
          {armed ? t('overlayBar.exit') : t('nav.goLive')}
        </button>
      </header>
      <div className="hud-workspace">
        <main className="hud-main">
          <div className="hud-display">
            <b>{t('nav.editor')}</b>
            <span className="mono">
              {screen.width} × {screen.height}
            </span>
            <span style={{ marginLeft: 'auto' }}>
              {armed ? '● ' + t('liveOverlay.armed') : t('editor.auto')}
            </span>
          </div>
          <div className="hud-fit" ref={area}>
            <div
              className="hud-canvas"
              ref={canvas}
              style={scene}
              tabIndex={0}
              onPointerDown={(e) => {
                select(null);
                e.currentTarget.focus();
              }}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
              onLostPointerCapture={end}
            >
              {url ? (
                <img className="hud-photo" src={url} alt="" draggable={false} />
              ) : (
                <SceneBackdrop />
              )}
              {snap && <div className="hud-grid" />}
              {dragging && <div className="hud-guides" />}
              {scale > 0 && (
                <PreviewTelemetry>
                  <OverlayScene
                    layout={layout}
                    active={active}
                    scale={scale}
                    editable
                    selected={selected}
                    onDragStart={start}
                    resizeLabel={t('editor.resize')}
                  />
                </PreviewTelemetry>
              )}
              {!active.length && (
                <div className="hud-empty">
                  <Icon name="layout" size={30} />
                  <strong>{t('editor.empty')}</strong>
                  <button
                    className="btn primary"
                    onClick={() => {
                      remember();
                      const p = LAYOUT_PRESETS[0];
                      restore({ ...p, selected: p.active[0] });
                    }}
                  >
                    {t('editor.start')}
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="hud-help" title={t("editor.help")}>{t("local.guide")}</div>
        </main>
        {panel && (
          <aside className="hud-panel">
            {entry && pos ? (
              <div className="hud-inspector">
                <div className="hud-title">
                  <Icon name={entry.icon} size={17} />
                  <strong>{t(entry.nameKey)}</strong>
                  <button
                    onClick={() => toggle(entry.id)}
                    aria-label={t('common.remove')}
                    title={t('common.remove')}
                  >
                    <Icon name="close" />
                  </button>
                </div>
                <div className="hud-place">
                  <div className="hud-anchors" role="group" aria-label={t('editor.anchor')}>
                    {Array.from({ length: 9 }, (_, i) => {
                      const x = ((i % 3) * max.x) / 2,
                        y = (Math.floor(i / 3) * max.y) / 2;
                      return (
                        <button
                          key={i}
                          title={t('editor.anchor') + ' ' + (i + 1)}
                          aria-label={t('editor.anchor') + ' ' + (i + 1)}
                          aria-pressed={Math.abs(pos.x - x) < 0.1 && Math.abs(pos.y - y) < 0.1}
                          onClick={() => change({ x, y })}
                        >
                          <span />
                        </button>
                      );
                    })}
                  </div>
                  <div>
                    <span>{t('editor.anchor')}</span>
                    <div className="mono">
                      X {Math.round((pos.x * screen.width) / 100)} · Y{' '}
                      {Math.round((pos.y * screen.height) / 100)}
                    </div>
                    <button onClick={() => change({ ...DEFAULT_LAYOUT[entry.id], scale: 1 })}>
                      {t('editor.reset')}
                    </button>
                  </div>
                </div>
                {slider(t('editor.scale'), (pos.scale ?? 1) * 100, 60, 140, (n) =>
                  change({ scale: Math.round(n) / 100 }),
                )}
                {slider(t('editor.bgOpacity'), (pos.opacity ?? 0.84) * 100, 0, 100, (n) =>
                  change({ opacity: Math.round(n) / 100 }),
                )}
                <label className="hud-check">
                  <input
                    type="checkbox"
                    checked={pos.frameless ?? true}
                    onChange={(e) => change({ frameless: e.target.checked })}
                  />
                  {t('editor.framelessTitle')}
                </label>
              </div>
            ) : (
              <p className="hud-inspector">{t('editor.selectHint')}</p>
            )}
            <div className="hud-list">
              <h4>
                {t('editor.widgetsOnCanvas')} · {active.length}
              </h4>
              {WIDGET_CATALOG.map((w) => {
                const on = active.includes(w.id);
                return (
                  <div
                    key={w.id}
                    className={'hud-row' + (selected === w.id ? ' picked' : '') + (on ? ' enabled' : '')}
                  >
                    <button
                      aria-pressed={selected === w.id}
                      onClick={() => (on ? select(w.id) : toggle(w.id))}
                      title={t(w.nameKey)}
                    >
                      <Icon name={w.icon} size={16} />
                      <span>{t(w.nameKey)}</span>
                    </button>
                    <button
                      aria-label={t(w.nameKey) + ' · ' + (on ? t('common.remove') : t('editor.add'))}
                      title={on ? t('common.remove') : t('editor.add')}
                      onClick={() => toggle(w.id)}
                    >
                      <Icon name={on ? 'min' : 'plus'} size={15} />
                    </button>
                  </div>
                );
              })}
            </div>
          </aside>
        )}
      </div>
    </section>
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
    <div className="page-anim hud-profiles" style={{ flex: 1, display: 'flex', minHeight: 0 }}>
      <div style={{ width: 320, flex: '0 0 320px', borderRight: '1px solid var(--line)', overflowY: 'auto', padding: 22 }}>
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
      if (ref.current) setScale(hudScale({width:ref.current.clientWidth,height:ref.current.clientHeight}));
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
