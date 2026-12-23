import { useState } from 'react';
import { render, fireEvent, cleanup } from '@testing-library/react';
import { LayoutEditor, type Layout } from './editor';
import { DEFAULT_LAYOUT } from './presets';
import { fitCanvas, hudScale, limits, place } from './layoutGeometry';
import { setLocale } from '@pitwall/core';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setLocale('en');
});

it('fits the whole monitor and scales by the shorter axis', () => {
  expect(
    fitCanvas({ width: 800, height: 300 }, { width: 3200, height: 1200 }),
  ).toEqual({ width: 800, height: 300 });
  expect(hudScale({ width: 3840, height: 1080 })).toBe(1);
  const max = limits(
    { width: 3840, height: 1080 },
    { width: 384, height: 216 },
    1.25,
  );
  expect(max).toEqual({ x: 87.5, y: 75 });
  expect(place({ x: 95, y: 92 }, max, true)).toEqual(max);
  expect(place({ x: 44, y: 38 }, max, true)).toEqual({ x: 43.75, y: 37.5 });
  expect(place({ x: -1, y: 31.3 }, max)).toEqual({ x: 0, y: 31.3 });
});

function Editor() {
  const [layout, setLayout] = useState<Layout>(DEFAULT_LAYOUT);
  const [active, setActive] = useState<string[]>([]);
  return (
    <LayoutEditor
      layout={layout}
      active={active}
      monitorId={null}
      armed={false}
      onClose={vi.fn()}
      onGoLive={vi.fn()}
      onChange={(l, a) => {
        setLayout(l);
        setActive(a);
      }}
    />
  );
}
it('edits in French, places a widget, nudges it and restores previous widgets after a preset', () => {
  setLocale('fr');
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  const rect = vi
    .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
    .mockReturnValue(800);
  const height = vi
    .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
    .mockReturnValue(440);
  try {
    const v = render(<Editor />);
    const stage = v.container.querySelector<HTMLElement>('.hud-canvas');
    if (!stage) throw Error('Missing canvas');
    fireEvent.click(v.getByText('Appliquer LMU Sprint'));
    expect(stage.querySelectorAll('[data-widget]')).toHaveLength(6);
    fireEvent.click(v.getByLabelText('Placement rapide 1'));
    const widget = stage.querySelector<HTMLElement>('[data-widget=inputs]');
    if (!widget) throw Error('Missing inputs widget');
    expect(widget.style.left).toBe('0%');
    fireEvent.keyDown(stage, { key: 'ArrowRight', shiftKey: true });
    expect(parseFloat(widget.style.left)).toBeCloseTo((10 / 1920) * 100);
    vi.stubGlobal('PointerEvent', MouseEvent);
    stage.setPointerCapture = vi.fn();
    vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 768, 432),
    );
    Object.defineProperties(widget, {
      offsetWidth: { value: 410 },
      offsetHeight: { value: 200 },
    });
    fireEvent.pointerDown(widget, { clientX: 5, clientY: 5, button: 0 });
    fireEvent.pointerMove(stage, { clientX: 1000, clientY: 600 });
    fireEvent.pointerUp(stage);
    expect(parseFloat(widget.style.left)).toBeCloseTo(100 - 410 / 19.2);
    expect(parseFloat(widget.style.top)).toBeCloseTo(100 - 200 / 10.8);
    fireEvent.pointerDown(widget.querySelector('button') as HTMLElement, {
      clientX: 750,
      clientY: 410,
      button: 0,
    });
    fireEvent.pointerMove(stage, { clientX: 690, clientY: 375 });
    fireEvent.pointerUp(stage);
    expect(
      Number((v.getAllByRole('slider')[0] as HTMLInputElement).value),
    ).toBeLessThan(100);
    fireEvent.keyDown(stage, { key: 'Delete' });
    expect(stage.querySelectorAll('[data-widget]')).toHaveLength(5);
    fireEvent.keyDown(stage, { key: 'z', ctrlKey: true });
    expect(stage.querySelectorAll('[data-widget]')).toHaveLength(6);
    fireEvent.keyDown(stage, { key: 'y', ctrlKey: true });
    expect(stage.querySelectorAll('[data-widget]')).toHaveLength(5);
    fireEvent.change(v.getByLabelText('PRÉRÉGLAGES'), {
      target: { value: 'lmu_endurance' },
    });
    expect(stage.querySelectorAll('[data-widget]')).toHaveLength(10);
    fireEvent.click(v.getByLabelText('Annuler (Ctrl+Z)'));
    expect(stage.querySelectorAll('[data-widget]')).toHaveLength(5);
  } finally {
    rect.mockRestore();
    height.mockRestore();
  }
});
