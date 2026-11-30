import { describe, expect, it } from 'vitest';
import { ControllerAreaLayout } from '@/layout/area/controller_area_layout.js';
import {
  AREA_PANEL_LAYOUT_SIZE,
  DEFAULT_AREA_IDS,
  createLayoutWithPanels,
  createQuadLayout,
} from '@/layout/area/area_layout_presets.js';
import type { AreaPixelRect } from '@/layout/area/area_pixel_rect.js';

/** Container box plus the separator pixels that belong to it. */
interface AreaTestBox {
  areaId: string;
  box: AreaPixelRect;
  borders: { left: number; top: number; right: number; bottom: number };
}

/**
 * Builds a pane layer whose client size can be changed.
 *
 * @param size Mutable size read by the layer.
 * @returns Layer element.
 */
function sizedLayer(size: { width: number; height: number }): HTMLElement {
  const layer = document.createElement('div');
  Object.defineProperty(layer, 'clientWidth', { configurable: true, get: () => size.width });
  Object.defineProperty(layer, 'clientHeight', { configurable: true, get: () => size.height });
  return layer;
}

/**
 * Builds a controller showing the default quad with the panels at a size.
 *
 * @param width Layer width.
 * @param height Layer height.
 * @returns Controller and its mutable layer size.
 */
function defaultLayout(
  width: number,
  height: number,
): {
  controller: ControllerAreaLayout;
  size: { width: number; height: number };
} {
  const size = { width, height };
  const controller = new ControllerAreaLayout(sizedLayer(size));
  controller.setRoot(createLayoutWithPanels(createQuadLayout()), AREA_PANEL_LAYOUT_SIZE);
  return { controller, size };
}

/**
 * Parses a CSS pixel length, or 0 for an empty value.
 *
 * @param value CSS length such as `12px`.
 * @returns Number of pixels.
 */
function px(value: string): number {
  return value === '' ? 0 : Number.parseFloat(value);
}

/**
 * Reads every visible container's box and borders.
 *
 * @param controller Layout controller.
 * @returns Boxes keyed by area id.
 */
function boxes(controller: ControllerAreaLayout): Map<string, AreaTestBox> {
  const out = new Map<string, AreaTestBox>();
  for (const placement of controller.getPlacements()) {
    const style = controller.getLayoutDom().getContainer(placement.payload.areaId)!.style;
    const box = { left: px(style.left), top: px(style.top), width: px(style.width), height: px(style.height) };
    const borders = {
      left: px(style.borderLeftWidth),
      top: px(style.borderTopWidth),
      right: px(style.borderRightWidth),
      bottom: px(style.borderBottomWidth),
    };
    out.set(placement.payload.areaId, { areaId: placement.payload.areaId, box, borders });
  }
  return out;
}

/**
 * Returns the boxes the fixed side panels and the 3D view quad had before the
 * panels became areas: the views fill the width left of a 220 pixel Outliner
 * and a 200 pixel Inspector, each with a 2 pixel left border.
 *
 * @param width Layer width.
 * @param height Layer height.
 * @returns Expected boxes keyed by area id.
 */
function fixedPanelBoxes(width: number, height: number): Map<string, AreaPixelRect> {
  const views = width - 420;
  const midX = Math.round(views / 2);
  const midY = Math.round(height / 2);
  return new Map([
    [DEFAULT_AREA_IDS.top, { left: 2, top: 2, width: midX - 4, height: midY - 4 }],
    [DEFAULT_AREA_IDS.front, { left: midX + 2, top: 2, width: views - midX - 4, height: midY - 4 }],
    [DEFAULT_AREA_IDS.side, { left: 2, top: midY + 2, width: midX - 4, height: height - midY - 4 }],
    [
      DEFAULT_AREA_IDS.perspective,
      { left: midX + 2, top: midY + 2, width: views - midX - 4, height: height - midY - 4 },
    ],
    [DEFAULT_AREA_IDS.outliner, { left: views, top: 0, width: 220, height }],
    [DEFAULT_AREA_IDS.inspector, { left: width - 200, top: 0, width: 200, height }],
  ]);
}

/**
 * Returns the box an area owns including its separators: 3D views own half a
 * gap around their container, panels own their bordered container.
 *
 * @param item Container box and borders.
 * @returns Owned box.
 */
function ownedBox(item: AreaTestBox): AreaPixelRect {
  if (item.areaId === DEFAULT_AREA_IDS.outliner || item.areaId === DEFAULT_AREA_IDS.inspector) return item.box;
  return { left: item.box.left - 2, top: item.box.top - 2, width: item.box.width + 4, height: item.box.height + 4 };
}

/**
 * Returns the overlapping area of two boxes.
 *
 * @param a First box.
 * @param b Second box.
 * @returns Overlap in square pixels.
 */
function overlapArea(a: AreaPixelRect, b: AreaPixelRect): number {
  const width = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const height = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  return Math.max(0, width) * Math.max(0, height);
}

const SIZES: readonly [number, number][] = [
  [1600, 809],
  [1599, 809],
  [1601, 810],
  [1366, 645],
  [1281, 598],
  [1920, 989],
  [2561, 1371],
  [1024, 577],
  [800, 477],
  [1179, 701],
];

describe('default layout geometry at many window sizes', () => {
  it.each(SIZES)('places every area where the fixed side panels and quad were at %ix%i', (width, height) => {
    const { controller } = defaultLayout(width, height);
    const actual = boxes(controller);
    for (const [areaId, expected] of fixedPanelBoxes(width, height))
      expect([areaId, actual.get(areaId)!.box]).toEqual([areaId, expected]);
  });

  it.each(SIZES)('gives the panels a 2 pixel left separator border and nothing else at %ix%i', (width, height) => {
    const actual = boxes(defaultLayout(width, height).controller);
    for (const areaId of [DEFAULT_AREA_IDS.outliner, DEFAULT_AREA_IDS.inspector]) {
      expect(actual.get(areaId)!.borders).toEqual({ left: 2, top: 0, right: 0, bottom: 0 });
    }
    expect(actual.get(DEFAULT_AREA_IDS.top)!.borders).toEqual({ left: 0, top: 0, right: 0, bottom: 0 });
  });

  it.each(SIZES)('uses whole pixels only at %ix%i', (width, height) => {
    for (const item of boxes(defaultLayout(width, height).controller).values()) {
      Object.values(item.box).forEach((value) => expect(Number.isInteger(value)).toBe(true));
    }
  });

  it.each(SIZES)('tiles the layer with no gap or overlap at %ix%i', (width, height) => {
    const owned = [...boxes(defaultLayout(width, height).controller).values()].map(ownedBox);
    const area = owned.reduce((sum, box) => sum + box.width * box.height, 0);
    expect(area).toBe(width * height);
    owned.forEach((a, i) => owned.slice(i + 1).forEach((b) => expect(overlapArea(a, b)).toBe(0)));
    owned.forEach((box) => {
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.left + box.width).toBeLessThanOrEqual(width);
    });
  });

  it('keeps the panel widths and lands back on the same pixels after many window resizes', () => {
    const { controller, size } = defaultLayout(1600, 809);
    const start = boxes(controller);
    for (const width of [1366, 1599, 1921, 1001, 2560, 1283, 1600]) {
      size.width = width;
      controller.snapGeometryToPixels();
      expect(boxes(controller).get(DEFAULT_AREA_IDS.outliner)!.box.width).toBe(220);
      expect(boxes(controller).get(DEFAULT_AREA_IDS.inspector)!.box.width).toBe(200);
    }
    expect(boxes(controller)).toEqual(start);
  });

  it('matches a fresh layout after resizing to an odd width', () => {
    const { controller, size } = defaultLayout(1600, 809);
    size.width = 1599;
    controller.snapGeometryToPixels();
    expect(boxes(controller)).toEqual(boxes(defaultLayout(1599, 809).controller));
  });

  it('remembers the size it is laid out for when saved', () => {
    const { controller, size } = defaultLayout(1600, 809);
    size.width = 1366;
    controller.snapGeometryToPixels();
    expect(controller.serialize().size).toEqual({ width: 1366, height: 809 });
  });

  it('refits a saved layout to the window it is loaded into', () => {
    const saved = defaultLayout(1600, 809).controller.serialize();
    const size = { width: 1920, height: 989 };
    const controller = new ControllerAreaLayout(sizedLayer(size));
    expect(controller.loadSerialized(JSON.parse(JSON.stringify(saved)))).toBe(true);
    expect(boxes(controller).get(DEFAULT_AREA_IDS.outliner)!.box).toEqual({
      left: 1500,
      top: 0,
      width: 220,
      height: 989,
    });
  });

  it('keeps a dragged panel width through later resizes', () => {
    const { controller, size } = defaultLayout(1600, 809);
    expect(controller.setSplitRatioBetween(DEFAULT_AREA_IDS.front, DEFAULT_AREA_IDS.outliner, 1120 / 1400)).toBe(true);
    const width = boxes(controller).get(DEFAULT_AREA_IDS.outliner)!.box.width;
    size.width = 1366;
    controller.snapGeometryToPixels();
    expect(boxes(controller).get(DEFAULT_AREA_IDS.outliner)!.box.width).toBe(width);
  });

  it('does not refit while the layer has no size yet', () => {
    const { controller, size } = defaultLayout(0, 0);
    size.width = 1600;
    size.height = 809;
    controller.snapGeometryToPixels();
    expect(boxes(controller).get(DEFAULT_AREA_IDS.outliner)!.box).toEqual({
      left: 1180,
      top: 0,
      width: 220,
      height: 809,
    });
  });
});
