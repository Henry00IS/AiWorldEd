import { VR_WORKBENCH_BRUSH } from './vr_workbench_catalog.js';
import { VR_WORKBENCH_QUICK, VR_WORKBENCH_SHAPES, VR_WORKBENCH_TEXTURES } from './vr_workbench_catalog_edit.js';
import { VR_WORKBENCH_COLORS } from './vr_workbench_colors.js';
import { VR_WORKBENCH_MODIFIERS } from './vr_workbench_modifier_types.js';
import { VR_WORKBENCH_TRANSFORM } from './vr_workbench_transform.js';
import type { VrWorkbenchTool } from './vr_workbench_tool.js';

/** Tabs whose actions change the selection's brushes or objects. */
const VR_TOOLGUN_AIMED_CATEGORIES = new Set([
  VR_WORKBENCH_BRUSH,
  VR_WORKBENCH_COLORS,
  VR_WORKBENCH_TEXTURES,
  VR_WORKBENCH_MODIFIERS,
  VR_WORKBENCH_TRANSFORM,
]);

/** Other actions that change the selection's objects. */
const VR_TOOLGUN_AIMED_LABELS = new Set([
  `${VR_WORKBENCH_QUICK}/Duplicate`,
  `${VR_WORKBENCH_QUICK}/Delete`,
  `${VR_WORKBENCH_QUICK}/Group`,
  `${VR_WORKBENCH_QUICK}/Ungroup`,
  `${VR_WORKBENCH_SHAPES}/Brush: To First In CSG Order`,
  `${VR_WORKBENCH_SHAPES}/Brush: To Last In CSG Order`,
  `${VR_WORKBENCH_SHAPES}/Convert Shape To Brushes`,
]);

/** World-wide switches on the aimed tabs (they act on no object). */
const VR_TOOLGUN_UNAIMED_LABELS = new Set(['Inverted World']);

/**
 * Tells whether a toolgun action acts on the selection, so firing it at an
 * object first selects that object (point and shoot). Undo, menus, toggles and
 * the like keep the selection as it is.
 *
 * @param tool Loaded tool.
 * @returns True when aimed.
 */
export function vrToolgunIsAimed(tool: VrWorkbenchTool): boolean {
  if (tool.kind !== 'action' || VR_TOOLGUN_UNAIMED_LABELS.has(tool.label)) return false;
  return VR_TOOLGUN_AIMED_CATEGORIES.has(tool.category) || VR_TOOLGUN_AIMED_LABELS.has(tool.id);
}

/**
 * Describes where a shot or laser click went, for the breadcrumbs.
 *
 * @param hit Distance to what the laser hit (meters), or null.
 * @param onPanel Whether the bench or a key pad took the laser.
 * @returns Text such as "at 3.1 m", "at the bench" or "at nothing".
 */
export function vrToolgunAimText(hit: number | null, onPanel: boolean): string {
  if (onPanel) return 'at the bench';
  return hit === null ? 'at nothing' : `at ${hit.toFixed(1)} m`;
}

/**
 * Describes a selection of named objects for the breadcrumbs.
 *
 * @param names Names of the selected objects.
 * @returns Text such as 'nothing selected', '"Brush"' or '3 objects ("A", "B",
 *   …)'.
 */
export function vrSelectionDescribe(names: readonly string[]): string {
  if (names.length === 0) return 'nothing selected';
  const quoted = names.slice(0, 2).map((name) => `"${name}"`);
  if (names.length === 1) return quoted.join('');
  return `${names.length} objects (${quoted.join(', ')}${names.length > 2 ? ', …' : ''})`;
}
