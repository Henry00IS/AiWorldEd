import { describe, expect, it } from 'vitest';
import { refitAreaTree } from '@/layout/area/area_layout_refit.js';
import { listAreaLeafPlacements } from '@/layout/area/area_layout_tree.js';
import { createAreaLeafPayload } from '@/layout/area/area_editor_type.js';
import { AreaPanelKind, type AreaPaneKind } from '@/layout/area/area_pane_kind.js';
import { createAreaLeafNode, createAreaSplitNode, type AreaTreeNode } from '@/layout/area/area_tree_node.js';
import { createLayoutWithPanels, createQuadLayout } from '@/layout/area/area_layout_presets.js';
import { ViewportKind } from '@/viewports/core/viewport_kind.js';

/**
 * Builds a leaf.
 *
 * @param areaId Area id.
 * @param kind Area kind.
 * @returns Leaf node.
 */
function leaf(areaId: string, kind: AreaPaneKind): AreaTreeNode {
  return createAreaLeafNode(createAreaLeafPayload(areaId, kind));
}

/**
 * Lists each area's pixel span along x for a width.
 *
 * @param root Layout tree.
 * @param width Width in pixels.
 * @returns Area id with its left and right edge in pixels, rounded to 1e-6.
 */
function spansX(root: AreaTreeNode, width: number): [string, number, number][] {
  const round = (value: number): number => Math.round(value * width * 1e6) / 1e6;
  return listAreaLeafPlacements(root).map((item) => [
    item.payload.areaId,
    round(item.rect.x),
    round(item.rect.x + item.rect.width),
  ]);
}

/**
 * Lists each area's pixel span along y for a height.
 *
 * @param root Layout tree.
 * @param height Height in pixels.
 * @returns Area id with its top and bottom edge in pixels, rounded to 1e-6.
 */
function spansY(root: AreaTreeNode, height: number): [string, number, number][] {
  const round = (value: number): number => Math.round(value * height * 1e6) / 1e6;
  return listAreaLeafPlacements(root).map((item) => [
    item.payload.areaId,
    round(item.rect.y),
    round(item.rect.y + item.rect.height),
  ]);
}

const FROM = { width: 1600, height: 900 };

describe('refitAreaTree', () => {
  it('keeps the panel widths and scales the views', () => {
    const root = refitAreaTree(createLayoutWithPanels(createQuadLayout()), FROM, { width: 1366, height: 768 });
    const spans = new Map(spansX(root, 1366).map(([id, left, right]) => [id, [left, right]]));
    expect(spans.get('pane_outliner')).toEqual([946, 1166]);
    expect(spans.get('pane_inspector')).toEqual([1166, 1366]);
    expect(spans.get('pane_top')).toEqual([0, 473]);
    expect(spans.get('pane_front')).toEqual([473, 946]);
  });

  it('keeps every height when only the height changes and no row is panel-only', () => {
    const before = createLayoutWithPanels(createQuadLayout());
    expect(spansY(refitAreaTree(before, FROM, { width: 1600, height: 700 }), 700)).toEqual(spansY(before, 700));
  });

  it('returns the same tree when nothing is a panel', () => {
    const quad = createQuadLayout();
    expect(refitAreaTree(quad, FROM, { width: 1000, height: 500 })).toBe(quad);
  });

  it('returns the same tree when the size is unchanged', () => {
    const root = createLayoutWithPanels(createQuadLayout());
    expect(refitAreaTree(root, FROM, { ...FROM })).toBe(root);
  });

  it('returns the same tree when everything is a panel', () => {
    const root = createAreaSplitNode(
      'horizontal',
      0.5,
      leaf('o', AreaPanelKind.OUTLINER),
      leaf('i', AreaPanelKind.INSPECTOR),
    );
    expect(refitAreaTree(root, FROM, { width: 1000, height: 900 })).toBe(root);
  });

  it('scales everything when the window is narrower than the panels', () => {
    const root = createLayoutWithPanels(createQuadLayout());
    expect(refitAreaTree(root, FROM, { width: 400, height: 900 })).toBe(root);
  });

  it.each([
    ['zero', { width: 0, height: 0 }],
    ['negative', { width: -5, height: 900 }],
    ['not a number', { width: Number.NaN, height: 900 }],
  ])('ignores a %s size', (_label, size) => {
    const root = createLayoutWithPanels(createQuadLayout());
    expect(refitAreaTree(root, FROM, size)).toBe(root);
    expect(refitAreaTree(root, size, FROM)).toBe(root);
  });

  it('keeps a panel column on the left at its width', () => {
    const views = leaf('v', ViewportKind.PERSPECTIVE);
    const root = createAreaSplitNode('horizontal', 300 / 1600, leaf('o', AreaPanelKind.OUTLINER), views);
    expect(spansX(refitAreaTree(root, FROM, { width: 1000, height: 900 }), 1000)).toEqual([
      ['o', 0, 300],
      ['v', 300, 1000],
    ]);
  });

  it('keeps a panel strip along the bottom at its height', () => {
    const views = leaf('v', ViewportKind.PERSPECTIVE);
    const root = createAreaSplitNode('vertical', 700 / 900, views, leaf('i', AreaPanelKind.INSPECTOR));
    expect(spansY(refitAreaTree(root, FROM, { width: 1600, height: 600 }), 600)).toEqual([
      ['v', 0, 400],
      ['i', 400, 600],
    ]);
  });

  it('scales a band where a panel shares the width with a 3D view', () => {
    const top = createAreaSplitNode('horizontal', 0.5, leaf('a', ViewportKind.TOP), leaf('o', AreaPanelKind.OUTLINER));
    const root = createAreaSplitNode('vertical', 0.5, top, leaf('p', ViewportKind.PERSPECTIVE));
    expect(refitAreaTree(root, FROM, { width: 800, height: 900 })).toBe(root);
  });

  it('keeps panels stacked in one column at the column width', () => {
    const column = createAreaSplitNode(
      'vertical',
      0.4,
      leaf('o', AreaPanelKind.OUTLINER),
      leaf('i', AreaPanelKind.INSPECTOR),
    );
    const root = createAreaSplitNode('horizontal', 1200 / 1600, leaf('v', ViewportKind.TOP), column);
    const spans = spansX(refitAreaTree(root, FROM, { width: 1000, height: 900 }), 1000);
    expect(spans).toEqual([
      ['v', 0, 600],
      ['o', 600, 1000],
      ['i', 600, 1000],
    ]);
  });

  it('keeps the area ids and kinds', () => {
    const root = createLayoutWithPanels(createQuadLayout());
    const kinds = (tree: AreaTreeNode): string[] =>
      listAreaLeafPlacements(tree).map((item) => `${item.payload.areaId}:${item.payload.editorType}`);
    expect(kinds(refitAreaTree(root, FROM, { width: 1100, height: 900 })).sort()).toEqual(kinds(root).sort());
  });
});
