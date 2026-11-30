import {
  AREA_LAYOUT_SERIAL_VERSION,
  AREA_LAYOUT_SERIAL_VERSION_BEFORE_PANELS,
  serializeAreaLayout,
  type SerializedAreaLayout,
  type SerializedAreaNode,
} from '@/layout/area/area_layout_serializer.js';
import {
  AREA_PANEL_LAYOUT_SIZE,
  DEFAULT_AREA_IDS,
  areaPanelLayoutViewsRatio,
  createPanelPairLayout,
} from '@/layout/area/area_layout_presets.js';

/**
 * Upgrades a workspace layout saved before Outliner and Inspector areas
 * existed: the saved 3D views keep their arrangement and cameras on the left,
 * and the default Outliner and Inspector are added side by side on the right.
 * The document records the size the panels are laid out for, so they keep their
 * pixel widths at any window size. Current layouts are returned unchanged.
 *
 * @param layout Stored layout document.
 * @returns Layout document in the current version.
 */
export function workspaceLayoutMigrate(layout: SerializedAreaLayout): SerializedAreaLayout {
  if (layout.version !== AREA_LAYOUT_SERIAL_VERSION_BEFORE_PANELS) return layout;
  const usedAreaIds = workspaceLayoutAreaIdsCollect(layout.root, new Set());
  const outlinerAreaId = workspaceLayoutAreaIdUnused(DEFAULT_AREA_IDS.outliner, usedAreaIds);
  usedAreaIds.add(outlinerAreaId);
  const inspectorAreaId = workspaceLayoutAreaIdUnused(DEFAULT_AREA_IDS.inspector, usedAreaIds);
  const panels = serializeAreaLayout(createPanelPairLayout(outlinerAreaId, inspectorAreaId)).root;
  const root: SerializedAreaNode = {
    type: 'split',
    direction: 'horizontal',
    ratio: areaPanelLayoutViewsRatio(),
    first: layout.root,
    second: panels,
  };
  const size = { width: AREA_PANEL_LAYOUT_SIZE.width, height: AREA_PANEL_LAYOUT_SIZE.height };
  return { version: AREA_LAYOUT_SERIAL_VERSION, root, size };
}

/**
 * Collects every area id in a serialized tree.
 *
 * @param node Serialized node.
 * @param into Set that receives the ids.
 * @returns The same set, for chaining.
 */
function workspaceLayoutAreaIdsCollect(node: SerializedAreaNode, into: Set<string>): Set<string> {
  if (node.type === 'leaf') {
    into.add(node.areaId);
    return into;
  }
  workspaceLayoutAreaIdsCollect(node.first, into);
  return workspaceLayoutAreaIdsCollect(node.second, into);
}

/**
 * Returns the preferred area id, or a numbered variant when it is taken.
 *
 * @param preferredAreaId Preferred id.
 * @param usedAreaIds Ids already in the layout.
 * @returns An id not in the used set.
 */
function workspaceLayoutAreaIdUnused(preferredAreaId: string, usedAreaIds: ReadonlySet<string>): string {
  let candidate = preferredAreaId;
  for (let suffix = 2; usedAreaIds.has(candidate); suffix++) {
    candidate = `${preferredAreaId}_${suffix}`;
  }
  return candidate;
}
