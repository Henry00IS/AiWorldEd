import { createAreaLeafPayload, createViewportLeafPayload } from '@/layout/area/area_editor_type.js';
import { AreaPanelKind } from '@/layout/area/area_pane_kind.js';
import { createAreaLeafNode, createAreaSplitNode, type AreaTreeNode } from './area_tree_node.js';
import { ViewportKind } from '@/viewports/core/viewport_kind.js';
import type { AreaLayoutSize } from '@/layout/area/area_layout_refit.js';

/** Default area ids for top, front, side, and perspective viewport leaves. */
export const DEFAULT_AREA_IDS = {
  top: 'pane_top',
  front: 'pane_front',
  side: 'pane_side',
  perspective: 'pane_perspective',
  outliner: 'pane_outliner',
  inspector: 'pane_inspector',
} as const;

/** Width in CSS pixels of the Outliner, its left separator included. */
export const AREA_PANEL_OUTLINER_WIDTH_PX = 220;

/** Width in CSS pixels of the Inspector, its left separator included. */
export const AREA_PANEL_INSPECTOR_WIDTH_PX = 200;

/**
 * Size in CSS pixels the default panel layout is laid out for. Shown at any
 * other size, the panels keep their pixel widths and the 3D views take the rest
 * of the width.
 */
export const AREA_PANEL_LAYOUT_SIZE: Readonly<AreaLayoutSize> = { width: 1600, height: 900 };

/**
 * Builds the right-hand panels: the Outliner with the Inspector to its right.
 *
 * @param outlinerAreaId Area id for the Outliner.
 * @param inspectorAreaId Area id for the Inspector.
 * @returns Panels subtree.
 */
export function createPanelPairLayout(
  outlinerAreaId: string = DEFAULT_AREA_IDS.outliner,
  inspectorAreaId: string = DEFAULT_AREA_IDS.inspector,
): AreaTreeNode {
  const panelsWidth = AREA_PANEL_OUTLINER_WIDTH_PX + AREA_PANEL_INSPECTOR_WIDTH_PX;
  return createAreaSplitNode(
    'horizontal',
    AREA_PANEL_OUTLINER_WIDTH_PX / panelsWidth,
    createAreaLeafNode(createAreaLeafPayload(outlinerAreaId, AreaPanelKind.OUTLINER)),
    createAreaLeafNode(createAreaLeafPayload(inspectorAreaId, AreaPanelKind.INSPECTOR)),
  );
}

/**
 * Returns the share of {@link AREA_PANEL_LAYOUT_SIZE} kept by the 3D views left
 * of the panels.
 *
 * @returns Ratio of the split between the 3D views and the panels.
 */
export function areaPanelLayoutViewsRatio(): number {
  const panelsWidth = AREA_PANEL_OUTLINER_WIDTH_PX + AREA_PANEL_INSPECTOR_WIDTH_PX;
  return (AREA_PANEL_LAYOUT_SIZE.width - panelsWidth) / AREA_PANEL_LAYOUT_SIZE.width;
}

/**
 * Places a 3D view arrangement on the left and the panels on the right, laid
 * out for {@link AREA_PANEL_LAYOUT_SIZE}.
 *
 * @param viewsRoot Layout tree of the 3D views.
 * @returns Layout tree root with the panels.
 */
export function createLayoutWithPanels(viewsRoot: AreaTreeNode): AreaTreeNode {
  return createAreaSplitNode('horizontal', areaPanelLayoutViewsRatio(), viewsRoot, createPanelPairLayout());
}

/**
 * Single full-workspace perspective area.
 *
 * @returns Layout tree root.
 */
export function createSinglePerspectiveLayout(): AreaTreeNode {
  return createAreaLeafNode(createViewportLeafPayload(DEFAULT_AREA_IDS.perspective, ViewportKind.PERSPECTIVE));
}

/**
 * Builds a dual layout with top on the left and perspective on the right.
 *
 * @returns Layout tree root.
 */
export function createDualTopPerspectiveLayout(): AreaTreeNode {
  return createAreaSplitNode(
    'horizontal',
    0.5,
    createAreaLeafNode(createViewportLeafPayload(DEFAULT_AREA_IDS.top, ViewportKind.TOP)),
    createAreaLeafNode(createViewportLeafPayload(DEFAULT_AREA_IDS.perspective, ViewportKind.PERSPECTIVE)),
  );
}

/**
 * Builds a triple layout with top and front side by side on the top row and
 * perspective spanning the bottom row.
 *
 * @returns Layout tree root.
 */
export function createTripleLayout(): AreaTreeNode {
  const topFront = createAreaSplitNode(
    'horizontal',
    0.5,
    createAreaLeafNode(createViewportLeafPayload(DEFAULT_AREA_IDS.top, ViewportKind.TOP)),
    createAreaLeafNode(createViewportLeafPayload(DEFAULT_AREA_IDS.front, ViewportKind.FRONT)),
  );
  return createAreaSplitNode(
    'vertical',
    0.5,
    topFront,
    createAreaLeafNode(createViewportLeafPayload(DEFAULT_AREA_IDS.perspective, ViewportKind.PERSPECTIVE)),
  );
}

/**
 * Classic quad: top | front over side | perspective.
 *
 * @returns Layout tree root.
 */
export function createQuadLayout(): AreaTreeNode {
  const topRow = createAreaSplitNode(
    'horizontal',
    0.5,
    createAreaLeafNode(createViewportLeafPayload(DEFAULT_AREA_IDS.top, ViewportKind.TOP)),
    createAreaLeafNode(createViewportLeafPayload(DEFAULT_AREA_IDS.front, ViewportKind.FRONT)),
  );
  const bottomRow = createAreaSplitNode(
    'horizontal',
    0.5,
    createAreaLeafNode(createViewportLeafPayload(DEFAULT_AREA_IDS.side, ViewportKind.SIDE)),
    createAreaLeafNode(createViewportLeafPayload(DEFAULT_AREA_IDS.perspective, ViewportKind.PERSPECTIVE)),
  );
  return createAreaSplitNode('vertical', 0.5, topRow, bottomRow);
}

/**
 * Builds the layout tree for a pane count of one through four.
 *
 * @param paneCount Number of panes from one through four.
 * @returns Layout tree root.
 */
export function createLayoutForPaneCount(paneCount: 1 | 2 | 3 | 4): AreaTreeNode {
  if (paneCount === 1) return createSinglePerspectiveLayout();
  if (paneCount === 2) return createDualTopPerspectiveLayout();
  if (paneCount === 3) return createTripleLayout();
  return createQuadLayout();
}
