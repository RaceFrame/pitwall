/**
 * PITWALL overlay window content.
 *
 * Rendered in the SEPARATE transparent Tauri window (`?overlay=1`) that floats
 * over the game — not inside the control app. It shows only the widgets at
 * their layout positions on a fully transparent background (no app chrome, no
 * track backdrop), so the game shows through. The window itself is borderless,
 * always-on-top and click-through (configured in Rust); F8 toggles its
 * visibility.
 */
import { useEffect, useRef, useState } from 'react';
import { OverlayScene, DEFAULT_LAYOUT, type Layout } from './editor';

/** Design reference width the layout percentages were authored against. */
const REF_W = 1920;

/** Parse `layout` / `active` from the overlay window's URL query. */
function readParams(): { layout: Layout; active: string[] } {
  const sp = new URLSearchParams(window.location.search);
  let layout: Layout = DEFAULT_LAYOUT;
  const rawLayout = sp.get('layout');
  if (rawLayout) {
    try {
      layout = JSON.parse(rawLayout) as Layout;
    } catch {
      layout = DEFAULT_LAYOUT;
    }
  }
  // An empty `active` param means "no widgets enabled" — don't fall back to
  // the full catalog (widgets are opt-in, RaceLab-style).
  const rawActive = sp.get('active') ?? '';
  const active = rawActive.split(',').filter(Boolean);
  return { layout, active };
}

export function OverlayWindow() {
  const [{ layout, active }, setParams] = useState(readParams);
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  // Pick up live layout/active edits pushed by the control window while armed,
  // so changes apply without closing and reopening the overlay.
  useEffect(() => {
    let un: (() => void) | undefined;
    import('@tauri-apps/api/event')
      .then(({ listen }) =>
        listen<{ layout: Layout; active: string[] }>('overlay:layout', (e) =>
          setParams(e.payload),
        ),
      )
      .then((u) => {
        un = u;
      })
      .catch(() => undefined);
    return () => un?.();
  }, []);

  // The page background must be transparent (the shared theme paints it dark).
  useEffect(() => {
    const html = document.documentElement;
    const { body } = document;
    const prev = { htmlBg: html.style.background, bodyBg: body.style.background };
    html.style.background = 'transparent';
    body.style.background = 'transparent';
    return () => {
      html.style.background = prev.htmlBg;
      body.style.background = prev.bodyBg;
    };
  }, []);

  useEffect(() => {
    const measure = () => {
      if (ref.current) setScale(ref.current.clientWidth / REF_W);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  return (
    <div
      ref={ref}
      style={{ position: 'fixed', inset: 0, background: 'transparent', overflow: 'hidden' }}
    >
      <OverlayScene layout={layout} active={active} scale={scale} editable={false} />
    </div>
  );
}
