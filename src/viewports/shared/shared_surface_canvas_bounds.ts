import type { PaneCssRect } from '@/viewports/pane/pane_content_rect.js';

/**
 * Returns the box, relative to the workspace host, that the shared canvas
 * should cover, or null to cover the whole host.
 */
export type SharedSurfaceCanvasBounds = () => PaneCssRect | null;

/** Anything that lists the panes that draw 3D into the shared canvas. */
export interface SharedSurfaceCanvasPaneSource {
  /**
   * Returns the panes that draw 3D.
   *
   * @returns Panes with their area containers.
   */
  getPanes(): readonly { getContainer(): HTMLElement }[];
}

/** Last measured canvas box and what it was measured for. */
interface SharedSurfaceCanvasBoundsCache {
  revision: number;
  hostWidth: number;
  hostHeight: number;
  box: PaneCssRect | null;
}

/**
 * Builds a canvas bounds source that shrinks the shared canvas to the smallest
 * box around every visible 3D pane. Whatever lies outside that box is covered
 * by panes that never draw 3D, so the canvas has no pixels to spend there. When
 * the box is the whole host, or nothing 3D is visible, the canvas keeps
 * covering the whole host. Pane containers sit on whole pixels in a layer that
 * fills the host, so their offsets are host coordinates. The panes are measured
 * again only when the layout revision or the host size changed, so the source
 * is cheap enough to ask on every frame.
 *
 * @param workspace Workspace host the canvas sits in.
 * @param paneSource Panes that draw 3D.
 * @param revision Returns a number that changes whenever pane geometry changes.
 * @returns Canvas bounds source for the shared surface.
 */
export function sharedSurfaceCanvasBoundsFromPanes(
  workspace: HTMLElement,
  paneSource: SharedSurfaceCanvasPaneSource,
  revision: () => number,
): SharedSurfaceCanvasBounds {
  const box: PaneCssRect = { left: 0, top: 0, width: 0, height: 0 };
  const cache: SharedSurfaceCanvasBoundsCache = { revision: NaN, hostWidth: NaN, hostHeight: NaN, box: null };
  return () => {
    const hostWidth = workspace.clientWidth;
    const hostHeight = workspace.clientHeight;
    const current = revision();
    if (cache.revision === current && cache.hostWidth === hostWidth && cache.hostHeight === hostHeight)
      return cache.box;
    Object.assign(cache, { revision: current, hostWidth, hostHeight });
    cache.box = sharedSurfaceCanvasBoxMeasure(paneSource, hostWidth, hostHeight, box);
    return cache.box;
  };
}

/**
 * Measures the canvas box for the panes, or null when the canvas should cover
 * the whole host.
 *
 * @param paneSource Panes that draw 3D.
 * @param hostWidth Host client width.
 * @param hostHeight Host client height.
 * @param box Rect that receives the box.
 * @returns The box, or null for the whole host.
 */
function sharedSurfaceCanvasBoxMeasure(
  paneSource: SharedSurfaceCanvasPaneSource,
  hostWidth: number,
  hostHeight: number,
  box: PaneCssRect,
): PaneCssRect | null {
  if (!sharedSurfacePaneUnionInto(paneSource, box)) return null;
  const coversWidth = box.left <= 0 && box.width >= hostWidth;
  const coversHeight = box.top <= 0 && box.height >= hostHeight;
  return coversWidth && coversHeight ? null : box;
}

/**
 * Writes the box around every visible pane container into an existing rect.
 *
 * @param paneSource Panes that draw 3D.
 * @param out Destination rect relative to the host.
 * @returns False when no pane is visible.
 */
function sharedSurfacePaneUnionInto(paneSource: SharedSurfaceCanvasPaneSource, out: PaneCssRect): boolean {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const pane of paneSource.getPanes()) {
    const container = pane.getContainer();
    if (container.offsetWidth <= 0 || container.offsetHeight <= 0) continue;
    left = Math.min(left, container.offsetLeft);
    top = Math.min(top, container.offsetTop);
    right = Math.max(right, container.offsetLeft + container.offsetWidth);
    bottom = Math.max(bottom, container.offsetTop + container.offsetHeight);
  }
  if (left === Infinity) return false;
  Object.assign(out, { left, top, width: right - left, height: bottom - top });
  return true;
}
