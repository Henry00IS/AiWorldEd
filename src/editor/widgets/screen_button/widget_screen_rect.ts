/**
 * Pane rectangles read during the drawing pass in progress, or null outside
 * one.
 */
let widgetScreenRects: Map<HTMLElement, DOMRect> | null = null;

/**
 * Returns where a pane's pick surface sits on screen. During a drawing pass
 * each surface is measured once, so drawing many elements never makes the
 * browser lay the page out again between them.
 *
 * @param element Pick surface.
 * @returns Client rectangle.
 */
export function widgetScreenRect(element: HTMLElement): DOMRect {
  const known = widgetScreenRects?.get(element);
  if (known) return known;
  const rect = element.getBoundingClientRect();
  widgetScreenRects?.set(element, rect);
  return rect;
}

/**
 * Runs one drawing pass: pane rectangles are measured once inside it and
 * measured afresh after it. A pass inside another shares the outer one.
 *
 * @param draw Draws the frame.
 * @returns What draw returns.
 */
export function widgetScreenPass<T>(draw: () => T): T {
  if (widgetScreenRects) return draw();
  widgetScreenRects = new Map();
  try {
    return draw();
  } finally {
    widgetScreenRects = null;
  }
}
