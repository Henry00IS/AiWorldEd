import { describe, expect, it } from 'vitest';
import { areaLayoutGeometryRevision } from '@/layout/area/area_layout_geometry_revision.js';
import { ControllerAreaLayout } from '@/layout/area/controller_area_layout.js';
import { createDualTopPerspectiveLayout, DEFAULT_AREA_IDS } from '@/layout/area/area_layout_presets.js';

/**
 * Builds a dual layout on a sized layer.
 *
 * @returns Controller.
 */
function dualController(): ControllerAreaLayout {
  const layer = document.body.appendChild(document.createElement('div'));
  Object.defineProperty(layer, 'clientWidth', { value: 800, configurable: true });
  Object.defineProperty(layer, 'clientHeight', { value: 600, configurable: true });
  const controller = new ControllerAreaLayout(layer, createDualTopPerspectiveLayout());
  controller.apply({ pruneMissing: true });
  return controller;
}

/**
 * Runs an action and tells whether the geometry revision changed.
 *
 * @param action Action.
 * @returns True when the revision moved.
 */
function bumps(action: () => void): boolean {
  const before = areaLayoutGeometryRevision();
  action();
  return areaLayoutGeometryRevision() !== before;
}

describe('area layout geometry revision', () => {
  it('changes while a separator is dragged', () => {
    const controller = dualController();
    expect(bumps(() => controller.setSplitRatioBetween(DEFAULT_AREA_IDS.top, DEFAULT_AREA_IDS.perspective, 0.3))).toBe(
      true,
    );
    expect(bumps(() => controller.setSplitRatioBetween(DEFAULT_AREA_IDS.top, DEFAULT_AREA_IDS.perspective, 0.4))).toBe(
      true,
    );
  });

  it('changes on maximize, restore, pixel snapping and container changes', () => {
    const controller = dualController();
    expect(bumps(() => controller.toggleMaximized(DEFAULT_AREA_IDS.top))).toBe(true);
    expect(bumps(() => controller.toggleMaximized(DEFAULT_AREA_IDS.top))).toBe(true);
    expect(bumps(() => controller.snapGeometryToPixels())).toBe(true);
    expect(bumps(() => controller.getLayoutDom().removeContainer(DEFAULT_AREA_IDS.top))).toBe(true);
  });

  it('stays the same when nothing in the layout changes', () => {
    const controller = dualController();
    expect(bumps(() => controller.getRoot())).toBe(false);
    expect(bumps(() => controller.getLayoutDom().removeContainer('missing'))).toBe(false);
  });
});
