import { createAreaLeafPayload, createViewportLeafPayload } from '@/layout/area/area_editor_type.js';
import { AreaPanelKind } from '@/layout/area/area_pane_kind.js';
import { createAreaLeafNode, createAreaSplitNode, type AreaTreeNode } from './area_tree_node.js';
import { ViewportKind } from '@/viewports/core/viewport_kind.js';

/** Default area ids for top, front, side, and perspective viewport leaves. */
export const DEFAULT_AREA_IDS = {
  top: 'pane_top',
  front: 'pane_front',
  side: 'pane_side',
  perspective: 'pane_perspective',
  outliner: 'pane_outliner',
  inspector: 'pane_inspector',
} as const;

/**
 * Share of the window width kept by the 3D views when the panel column sits on
 * the right; the column keeps roughly the width the fixed side panels had.
 */
export const AREA_PANEL_COLUMN_VIEWS_RATIO = 0.78;

/** Share of the panel column height taken by the Outliner on top. */
export const AREA_PANEL_COLUMN_OUTLINER_RATIO = 0.35;

/**
 * Builds the right-hand panel column: Outliner on top, Inspector below.
 *
 * @param outlinerAreaId Area id for the Outliner.
 * @param inspectorAreaId Area id for the Inspector.
 * @returns Column subtree.
 */
export function createPanelColumnLayout(
  outlinerAreaId: string = DEFAULT_AREA_IDS.outliner,
  inspectorAreaId: string = DEFAULT_AREA_IDS.inspector,
): AreaTreeNode {
  return createAreaSplitNode(
    'vertical',
    AREA_PANEL_COLUMN_OUTLINER_RATIO,
    createAreaLeafNode(createAreaLeafPayload(outlinerAreaId, AreaPanelKind.OUTLINER)),
    createAreaLeafNode(createAreaLeafPayload(inspectorAreaId, AreaPanelKind.INSPECTOR)),
  );
}

/**
 * Places a 3D view arrangement on the left and the panel column on the right.
 *
 * @param viewsRoot Layout tree of the 3D views.
 * @returns Layout tree root with the panel column.
 */
export function createLayoutWithPanelColumn(viewsRoot: AreaTreeNode): AreaTreeNode {
  return createAreaSplitNode('horizontal', AREA_PANEL_COLUMN_VIEWS_RATIO, viewsRoot, createPanelColumnLayout());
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
