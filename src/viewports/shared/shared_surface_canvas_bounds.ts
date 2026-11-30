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

/**
 * Builds a canvas bounds source that shrinks the shared canvas to the smallest
 * box around every visible 3D pane. Whatever lies outside that box is covered
 * by panes that never draw 3D, so the canvas has no pixels to spend there. When
 * the box is the whole host, or nothing 3D is visible, the canvas keeps
 * covering the whole host. Pane containers sit on whole pixels in a layer that
 * fills the host, so their offsets are host coordinates.
 *
 * @param workspace Workspace host the canvas sits in.
 * @param paneSource Panes that draw 3D.
 * @returns Canvas bounds source for the shared surface.
 */
export function sharedSurfaceCanvasBoundsFromPanes(
  workspace: HTMLElement,
  paneSource: SharedSurfaceCanvasPaneSource,
): SharedSurfaceCanvasBounds {
  const box: PaneCssRect = { left: 0, top: 0, width: 0, height: 0 };
  return () => {
    if (!sharedSurfacePaneUnionInto(paneSource, box)) return null;
    const coversWidth = box.left <= 0 && box.width >= workspace.clientWidth;
    const coversHeight = box.top <= 0 && box.height >= workspace.clientHeight;
    return coversWidth && coversHeight ? null : box;
  };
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
