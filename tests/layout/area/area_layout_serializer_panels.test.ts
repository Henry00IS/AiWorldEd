import { describe, expect, it } from 'vitest';
import {
  AREA_LAYOUT_SERIAL_VERSION,
  AREA_LAYOUT_SERIAL_VERSION_BEFORE_PANELS,
  deserializeAreaLayout,
  deserializeAreaLayoutSize,
  serializeAreaLayout,
} from '@/layout/area/area_layout_serializer.js';
import {
  AREA_PANEL_INSPECTOR_WIDTH_PX,
  AREA_PANEL_LAYOUT_SIZE,
  AREA_PANEL_OUTLINER_WIDTH_PX,
  DEFAULT_AREA_IDS,
  areaPanelLayoutViewsRatio,
  createLayoutWithPanels,
  createPanelPairLayout,
  createQuadLayout,
} from '@/layout/area/area_layout_presets.js';
import { listAreaLeafPlacements } from '@/layout/area/area_layout_tree.js';
import { areaLeafPayloadKind } from '@/layout/area/area_editor_type.js';
import { AreaPanelKind } from '@/layout/area/area_pane_kind.js';
import { ViewportKind } from '@/viewports/core/viewport_kind.js';
import type { AreaTreeNode } from '@/layout/area/area_tree_node.js';

/**
 * Lists the kinds of a tree's leaves in layout order.
 *
 * @param root Tree root.
 * @returns Leaf kinds.
 */
function leafKinds(root: AreaTreeNode): (string | null)[] {
  return listAreaLeafPlacements(root).map((placement) => areaLeafPayloadKind(placement.payload));
}

/**
 * Builds a serialized leaf.
 *
 * @param areaId Area id.
 * @param editorType Editor type.
 * @param viewportKind Optional viewport kind.
 * @returns Leaf object.
 */
function leaf(areaId: string, editorType: string, viewportKind?: string): Record<string, unknown> {
  return viewportKind === undefined
    ? { type: 'leaf', areaId, editorType }
    : { type: 'leaf', areaId, editorType, viewportKind };
}

describe('area layout serializer with panel areas', () => {
  it('writes the current version and panel leaves without a viewport kind', () => {
    const layout = serializeAreaLayout(createPanelPairLayout());
    expect(layout.version).toBe(AREA_LAYOUT_SERIAL_VERSION);
    expect(layout.version).toBe(2);
    expect(layout.size).toBeUndefined();
    expect(layout.root).toEqual({
      type: 'split',
      direction: 'horizontal',
      ratio: 220 / 420,
      first: leaf(DEFAULT_AREA_IDS.outliner, 'outliner'),
      second: leaf(DEFAULT_AREA_IDS.inspector, 'inspector'),
    });
  });

  it('round-trips a layout mixing 3D views and panels', () => {
    const root = createLayoutWithPanels(createQuadLayout());
    const restored = deserializeAreaLayout(JSON.parse(JSON.stringify(serializeAreaLayout(root))));
    expect(restored).not.toBeNull();
    expect(leafKinds(restored!)).toEqual(leafKinds(root));
    expect(leafKinds(restored!).slice(-2)).toEqual([AreaPanelKind.OUTLINER, AreaPanelKind.INSPECTOR]);
  });

  it('still reads layouts saved before panel areas existed', () => {
    const restored = deserializeAreaLayout({
      version: AREA_LAYOUT_SERIAL_VERSION_BEFORE_PANELS,
      root: leaf('p', 'viewport', ViewportKind.PERSPECTIVE),
    });
    expect(restored && leafKinds(restored)).toEqual([ViewportKind.PERSPECTIVE]);
  });

  it('rejects unknown versions', () => {
    expect(deserializeAreaLayout({ version: 0, root: leaf('p', 'outliner') })).toBeNull();
    expect(deserializeAreaLayout({ version: 3, root: leaf('p', 'outliner') })).toBeNull();
    expect(deserializeAreaLayout({ version: '2', root: leaf('p', 'outliner') })).toBeNull();
  });

  it('rejects unknown editor types and invalid panel leaves', () => {
    expect(deserializeAreaLayout({ version: 2, root: leaf('p', 'timeline') })).toBeNull();
    expect(deserializeAreaLayout({ version: 2, root: leaf('', 'outliner') })).toBeNull();
    expect(deserializeAreaLayout({ version: 2, root: { type: 'leaf', editorType: 'inspector' } })).toBeNull();
    expect(deserializeAreaLayout({ version: 2, root: leaf('p', 'viewport') })).toBeNull();
  });

  it('ignores a stray viewport kind on a panel leaf', () => {
    const restored = deserializeAreaLayout({ version: 2, root: leaf('p', 'inspector', ViewportKind.TOP) });
    expect(restored && listAreaLeafPlacements(restored)[0]!.payload).toEqual({ areaId: 'p', editorType: 'inspector' });
  });

  it('rejects a whole layout when any panel leaf in it is broken', () => {
    const root = {
      type: 'split',
      direction: 'horizontal',
      ratio: 0.5,
      first: leaf('a', 'outliner'),
      second: leaf('b', 'x'),
    };
    expect(deserializeAreaLayout({ version: 2, root })).toBeNull();
  });

  it('allows several Outliners and Inspectors in one layout', () => {
    const half = (first: unknown, second: unknown) => ({
      type: 'split',
      direction: 'vertical',
      ratio: 0.5,
      first,
      second,
    });
    const root = half(
      half(leaf('o1', 'outliner'), leaf('o2', 'outliner')),
      half(leaf('i1', 'inspector'), leaf('i2', 'inspector')),
    );
    const restored = deserializeAreaLayout({ version: 2, root });
    expect(restored && leafKinds(restored)).toEqual([
      AreaPanelKind.OUTLINER,
      AreaPanelKind.OUTLINER,
      AreaPanelKind.INSPECTOR,
      AreaPanelKind.INSPECTOR,
    ]);
  });
});

describe('default panels', () => {
  it('puts the 3D views left and the Outliner then the Inspector side by side on the right', () => {
    const placements = listAreaLeafPlacements(createLayoutWithPanels(createQuadLayout()));
    const outliner = placements.find((item) => item.payload.areaId === DEFAULT_AREA_IDS.outliner)!;
    const inspector = placements.find((item) => item.payload.areaId === DEFAULT_AREA_IDS.inspector)!;
    const width = AREA_PANEL_LAYOUT_SIZE.width;
    expect([AREA_PANEL_OUTLINER_WIDTH_PX, AREA_PANEL_INSPECTOR_WIDTH_PX, width]).toEqual([220, 200, 1600]);
    expect(outliner.rect.x * width).toBeCloseTo(1180, 9);
    expect(outliner.rect.width * width).toBeCloseTo(220, 9);
    expect(inspector.rect.x * width).toBeCloseTo(1400, 9);
    expect(inspector.rect.width * width).toBeCloseTo(200, 9);
    for (const panel of [outliner, inspector]) expect([panel.rect.y, panel.rect.height]).toEqual([0, 1]);
    const views = placements.filter((item) => item.payload.editorType === 'viewport');
    expect(views).toHaveLength(4);
    views.forEach((item) =>
      expect(item.rect.x + item.rect.width).toBeLessThanOrEqual(areaPanelLayoutViewsRatio() + 1e-9),
    );
  });

  it('accepts custom area ids for the panels', () => {
    const ids = listAreaLeafPlacements(createPanelPairLayout('x', 'y')).map((item) => item.payload.areaId);
    expect(ids).toEqual(['x', 'y']);
  });

  it('round-trips the size a layout is laid out for', () => {
    const layout = JSON.parse(JSON.stringify(serializeAreaLayout(createQuadLayout(), { width: 1599, height: 809 })));
    expect(layout.size).toEqual({ width: 1599, height: 809 });
    expect(deserializeAreaLayoutSize(layout)).toEqual({ width: 1599, height: 809 });
  });

  it.each([
    ['missing', undefined],
    ['zero width', { width: 0, height: 10 }],
    ['negative height', { width: 10, height: -1 }],
    ['text', { width: '10', height: 10 }],
    ['infinite', { width: Infinity, height: 10 }],
    ['not an object', 5],
  ])('ignores a %s size', (_label, size) => {
    expect(deserializeAreaLayoutSize({ ...serializeAreaLayout(createQuadLayout()), size })).toBeNull();
  });
});
