import { Vector3, Vector4 } from 'three';
import type { EditorViewportPickContext } from '@/editor/window/editor_viewport_pick_context.js';
import { widgetScreenRect } from './widget_screen_rect.js';

/** A line on screen in client coordinates. */
export interface WidgetScreenSegment {
  /** Client X of the start. */
  x0: number;
  /** Client Y of the start. */
  y0: number;
  /** Client X of the end. */
  x1: number;
  /** Client Y of the end. */
  y1: number;
}

/**
 * Projects the part of a scene line that is in a pane's view: the line is cut
 * where it leaves the view, so it shows whenever any of it is in view, even
 * when both ends are outside or behind the camera.
 *
 * @param from World start.
 * @param to World end.
 * @param pane Pane camera and pick surface.
 * @returns Client segment, or null when no part is in view.
 */
export function widgetScreenClip(
  from: Vector3,
  to: Vector3,
  pane: EditorViewportPickContext,
): WidgetScreenSegment | null {
  const rect = widgetScreenRect(pane.pickElement);
  return widgetScreenClipSegment(widgetScreenClipSpace(from, pane), widgetScreenClipSpace(to, pane), rect);
}

/**
 * Projects the parts of a line through many scene points that are in a pane's
 * view, one step after another, each point projected once.
 *
 * @param points World points in order.
 * @param pane Pane camera and pick surface.
 * @returns Client segment of each step, or null where no part is in view.
 */
export function widgetScreenClipPolyline(
  points: readonly Vector3[],
  pane: EditorViewportPickContext,
): (WidgetScreenSegment | null)[] {
  const rect = widgetScreenRect(pane.pickElement);
  const clip = points.map((point) => widgetScreenClipSpace(point, pane));
  return clip.slice(1).map((end, index) => widgetScreenClipSegment(clip[index]!, end, rect));
}

/**
 * Returns the in-view part of a clip-space line in client coordinates.
 *
 * @param start Clip start.
 * @param end Clip end.
 * @param rect Pane rectangle.
 * @returns Client segment, or null when no part is in view.
 */
function widgetScreenClipSegment(start: Vector4, end: Vector4, rect: DOMRect): WidgetScreenSegment | null {
  const range = widgetScreenClipRange(start, end);
  if (!range) return null;
  const [first, last] = range;
  const client = (part: number, axis: 'x' | 'y'): number => {
    const w = start.w + (end.w - start.w) * part;
    const value = start[axis] + (end[axis] - start[axis]) * part;
    return axis === 'x'
      ? rect.left + ((value / w + 1) / 2) * rect.width
      : rect.top + ((1 - value / w) / 2) * rect.height;
  };
  return { x0: client(first, 'x'), y0: client(first, 'y'), x1: client(last, 'x'), y1: client(last, 'y') };
}

/**
 * Returns a world point in the clip space of a pane's camera.
 *
 * @param point World point.
 * @param pane Pane camera.
 * @returns Homogeneous clip point.
 */
function widgetScreenClipSpace(point: Vector3, pane: EditorViewportPickContext): Vector4 {
  const camera = pane.camera;
  return new Vector4(point.x, point.y, point.z, 1)
    .applyMatrix4(camera.matrixWorldInverse)
    .applyMatrix4(camera.projectionMatrix);
}

/**
 * Returns the part of a clip-space line inside the view volume, as fractions
 * from start to end, cutting it at each of the six sides.
 *
 * @param start Clip start.
 * @param end Clip end.
 * @returns First and last fraction inside, or null when none is.
 */
function widgetScreenClipRange(start: Vector4, end: Vector4): [number, number] | null {
  let [first, last] = [0, 1];
  for (let side = 0; side < 6; side++) {
    const axis = side >> 1;
    const sign = side & 1 ? -1 : 1;
    const inside0 = start.w + sign * widgetScreenClipAxis(start, axis);
    const inside1 = end.w + sign * widgetScreenClipAxis(end, axis);
    if (inside0 < 0 && inside1 < 0) return null;
    const at = inside0 / (inside0 - inside1);
    if (inside0 < 0) first = Math.max(first, at);
    if (inside1 < 0) last = Math.min(last, at);
    if (first > last) return null;
  }
  return [first, last];
}

/**
 * Returns one coordinate of a clip point.
 *
 * @param point Clip point.
 * @param axis 0 for X, 1 for Y, 2 for Z.
 * @returns Coordinate.
 */
function widgetScreenClipAxis(point: Vector4, axis: number): number {
  return axis === 0 ? point.x : axis === 1 ? point.y : point.z;
}
