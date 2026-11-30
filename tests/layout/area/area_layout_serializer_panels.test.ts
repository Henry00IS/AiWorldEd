import { describe, expect, it } from 'vitest';
import {
  AREA_LAYOUT_SERIAL_VERSION,
  AREA_LAYOUT_SERIAL_VERSION_BEFORE_PANELS,
  deserializeAreaLayout,
  serializeAreaLayout,
} from '@/layout/area/area_layout_serializer.js';
import {
  AREA_PANEL_COLUMN_OUTLINER_RATIO,
  AREA_PANEL_COLUMN_VIEWS_RATIO,
  DEFAULT_AREA_IDS,
  createLayoutWithPanelColumn,
  createPanelColumnLayout,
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
    const layout = serializeAreaLayout(createPanelColumnLayout());
    expect(layout.version).toBe(AREA_LAYOUT_SERIAL_VERSION);
    expect(layout.version).toBe(2);
    expect(layout.root).toEqual({
      type: 'split',
      direction: 'vertical',
      ratio: AREA_PANEL_COLUMN_OUTLINER_RATIO,
      first: leaf(DEFAULT_AREA_IDS.outliner, 'outliner'),
      second: leaf(DEFAULT_AREA_IDS.inspector, 'inspector'),
    });
  });

  it('round-trips a layout mixing 3D views and panels', () => {
    const root = createLayoutWithPanelColumn(createQuadLayout());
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

describe('default panel column', () => {
  it('puts the 3D views left and the Outliner over the Inspector on the right', () => {
    const root = createLayoutWithPanelColumn(createQuadLayout());
    const placements = listAreaLeafPlacements(root);
    const outliner = placements.find((item) => item.payload.areaId === DEFAULT_AREA_IDS.outliner)!;
    const inspector = placements.find((item) => item.payload.areaId === DEFAULT_AREA_IDS.inspector)!;
    expect(AREA_PANEL_COLUMN_VIEWS_RATIO).toBe(0.835);
    expect(outliner.rect.x).toBeCloseTo(0.835);
    expect(outliner.rect.width).toBeCloseTo(0.165);
    expect(outliner.rect.width).toBeCloseTo(1 - AREA_PANEL_COLUMN_VIEWS_RATIO);
    expect(outliner.rect.y).toBeCloseTo(0);
    expect(outliner.rect.height).toBeCloseTo(0.35);
    expect(inspector.rect.y).toBeCloseTo(0.35);
    expect(inspector.rect.height).toBeCloseTo(0.65);
    const views = placements.filter((item) => item.payload.editorType === 'viewport');
    expect(views).toHaveLength(4);
    views.forEach((item) =>
      expect(item.rect.x + item.rect.width).toBeLessThanOrEqual(AREA_PANEL_COLUMN_VIEWS_RATIO + 1e-9),
    );
  });

  it('accepts custom area ids for the column', () => {
    const ids = listAreaLeafPlacements(createPanelColumnLayout('x', 'y')).map((item) => item.payload.areaId);
    expect(ids).toEqual(['x', 'y']);
  });
});
