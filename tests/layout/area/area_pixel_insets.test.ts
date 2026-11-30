import { describe, expect, it } from 'vitest';
import { areaPayloadIsPanel, areaPlacementPixelInsets } from '@/layout/area/area_pixel_insets.js';
import { createAreaLeafPayload } from '@/layout/area/area_editor_type.js';
import { createLeafPlacement, type AreaLeafPlacement } from '@/layout/area/area_leaf_placement.js';
import { AreaPanelKind, type AreaPaneKind } from '@/layout/area/area_pane_kind.js';
import { ViewportKind } from '@/viewports/core/viewport_kind.js';

/**
 * Builds a placement.
 *
 * @param areaId Area id.
 * @param kind Area kind.
 * @param rect Normalized x, y, width and height.
 * @returns Placement.
 */
function at(areaId: string, kind: AreaPaneKind, rect: [number, number, number, number]): AreaLeafPlacement {
  const [x, y, width, height] = rect;
  return createLeafPlacement(createAreaLeafPayload(areaId, kind), { x, y, width, height });
}

const VIEW = at('v', ViewportKind.TOP, [0, 0, 0.7, 1]);
const OUTLINER = at('o', AreaPanelKind.OUTLINER, [0.7, 0, 0.15, 1]);
const INSPECTOR = at('i', AreaPanelKind.INSPECTOR, [0.85, 0, 0.15, 1]);
const ALL = [VIEW, OUTLINER, INSPECTOR];

describe('areaPlacementPixelInsets', () => {
  it('tells panels from 3D views', () => {
    expect(ALL.map((item) => areaPayloadIsPanel(item.payload))).toEqual([false, true, true]);
  });

  it('keeps half a gap on every side of a 3D view, the layer edges included', () => {
    expect(areaPlacementPixelInsets(VIEW, ALL, 4)).toEqual({ left: 2, top: 2, right: 2, bottom: 2 });
  });

  it('gives the panels a separator on their inner left side only', () => {
    expect(areaPlacementPixelInsets(OUTLINER, ALL, 4)).toEqual({ left: 2, top: 0, right: 0, bottom: 0 });
    expect(areaPlacementPixelInsets(INSPECTOR, ALL, 4)).toEqual({ left: 2, top: 0, right: 0, bottom: 0 });
  });

  it('separates a panel from a 3D view on its right', () => {
    const panel = at('o', AreaPanelKind.OUTLINER, [0, 0, 0.3, 1]);
    const view = at('v', ViewportKind.TOP, [0.3, 0, 0.7, 1]);
    expect(areaPlacementPixelInsets(panel, [panel, view], 4)).toEqual({ left: 0, top: 0, right: 2, bottom: 0 });
  });

  it('separates a panel from a 3D view below it', () => {
    const panel = at('o', AreaPanelKind.OUTLINER, [0, 0, 1, 0.3]);
    const view = at('v', ViewportKind.TOP, [0, 0.3, 1, 0.7]);
    expect(areaPlacementPixelInsets(panel, [panel, view], 4)).toEqual({ left: 0, top: 0, right: 0, bottom: 2 });
  });

  it('gives a panel below another panel a separator on top', () => {
    const upper = at('o', AreaPanelKind.OUTLINER, [0.7, 0, 0.3, 0.4]);
    const lower = at('i', AreaPanelKind.INSPECTOR, [0.7, 0.4, 0.3, 0.6]);
    const items = [VIEW, upper, lower];
    expect(areaPlacementPixelInsets(upper, items, 4)).toEqual({ left: 2, top: 0, right: 0, bottom: 0 });
    expect(areaPlacementPixelInsets(lower, items, 4)).toEqual({ left: 2, top: 2, right: 0, bottom: 0 });
  });

  it('ignores a 3D view that only touches a corner', () => {
    const panel = at('o', AreaPanelKind.OUTLINER, [0, 0, 0.5, 0.5]);
    const corner = at('v', ViewportKind.TOP, [0.5, 0.5, 0.5, 0.5]);
    expect(areaPlacementPixelInsets(panel, [panel, corner], 4).right).toBe(0);
  });

  it('keeps no separators on a maximized panel', () => {
    const panel = at('o', AreaPanelKind.OUTLINER, [0, 0, 1, 1]);
    expect(areaPlacementPixelInsets(panel, [panel], 4)).toEqual({ left: 0, top: 0, right: 0, bottom: 0 });
  });

  it.each([
    [0, 0, 0],
    [1, 0, 1],
    [5, 2, 3],
  ])('splits a %i pixel gap into %i before and %i after', (gap, before, after) => {
    expect(areaPlacementPixelInsets(VIEW, ALL, gap)).toEqual({
      left: before,
      top: before,
      right: after,
      bottom: after,
    });
    expect(areaPlacementPixelInsets(INSPECTOR, ALL, gap).left).toBe(before);
  });
});
