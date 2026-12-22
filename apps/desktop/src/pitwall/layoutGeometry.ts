export type Size = { width: number; height: number };
export type Point = { x: number; y: number };

export function fitCanvas(area: Size, screen: Size) {
  const ratio = Math.min(
    area.width / screen.width,
    area.height / screen.height,
  );
  return { width: screen.width * ratio, height: screen.height * ratio };
}

export function hudScale(size: Size) {
  return Math.min(size.width / 1920, size.height / 1080);
}

// A placement is the top left corner, expressed in screen percentages.
// Keep the full scaled widget in view, including on ultrawide displays.
export function limits(screen: Size, widget: Size, scale: number): Point {
  const factor = hudScale(screen) * scale * 100;
  return {
    x: Math.max(0, 100 - (widget.width * factor) / screen.width),
    y: Math.max(0, 100 - (widget.height * factor) / screen.height),
  };
}

export function place(p: Point, max: Point, snap = false): Point {
  function axis(value: number, end: number) {
    const bounded = Math.min(end, Math.max(0, value));
    if (!snap) return bounded;
    // Snap to screen edges and true centre before the regular 2.5% grid.
    for (const mark of [0, end / 2, end]) {
      if (Math.abs(bounded - mark) <= 1.25) return mark;
    }
    return Math.min(end, Math.round(bounded / 2.5) * 2.5);
  }
  return { x: axis(p.x, max.x), y: axis(p.y, max.y) };
}
