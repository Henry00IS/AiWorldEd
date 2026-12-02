import { MODIFIER_GENERATOR_NODE_KINDS } from '@/modifier/stack/modifier_generator_node.js';
import {
  VR_WORKBENCH_INSPECTOR,
  vrWorkbenchCatalogInspector,
  type VrWorkbenchInspectorHost,
} from './vr_workbench_inspector.js';
import { vrWorkbenchNameTools, type VrWorkbenchNameHost } from './vr_workbench_name.js';
import { vrWorkbenchCatalogModifiers, type VrWorkbenchModifierHost } from './vr_workbench_modifiers.js';
import { modifierStackKindFind } from '@/modifier/stack/modifier_stack_catalog.js';
import type { KeyboardShortcutAction } from '@/settings/store/settings_types.js';
import type { ViewportToolbarOverlay } from '@/ui/viewport_chrome/viewport_toolbar.js';
import { SOLID_BRUSH_SHAPE_LABELS, SOLID_BRUSH_SHAPES, type SolidBrushShape } from '@/solid/brush/solid_brush_shape.js';
import { vrWorkbenchCatalogColors, type VrWorkbenchColorHost } from './vr_workbench_colors.js';
import { vrWorkbenchCatalogSolid, type VrWorkbenchSolidHost } from './vr_workbench_solid.js';
import { vrWorkbenchThumbnails } from './vr_workbench_thumbnails.js';
import { vrWorkbenchToolId, type VrWorkbenchTool } from './vr_workbench_tool.js';
import { vrWorkbenchCatalogTransform, type VrWorkbenchTransformHost } from './vr_workbench_transform.js';

/** Bench tab of the most used edits: undo, redo, duplicate, delete, cancel. */
export const VR_WORKBENCH_QUICK = 'Quick';

/** Bench tab of solid model brushes and shape generators. */
export const VR_WORKBENCH_SHAPES = 'Shapes';

/** Bench tab of the project's textures, applied to the selection. */
export const VR_WORKBENCH_TEXTURES = 'Textures';

/** Bench tab of keyboard-only editor commands. */
export const VR_WORKBENCH_SHORTCUTS = 'Shortcuts';

/** Bench tab of how the world is drawn: shading modes and overlays. */
export const VR_WORKBENCH_VIEW = 'View';

/** Shading modes: shortcut action and tile label. */
const VR_WORKBENCH_SHADING_ACTIONS: ReadonlyArray<readonly [KeyboardShortcutAction, string]> = [
  ['shading_solid', 'Shading: Solid'],
  ['shading_wireframe', 'Shading: Wireframe'],
  ['shading_flat', 'Shading: Flat'],
  ['shading_wireframe_overlay', 'Shading: Wire Overlay'],
  ['shading_clay', 'Shading: Clay'],
  ['shading_overlap', 'Shading: Overlap'],
];

/** Viewport overlays: overlay and tile label. */
const VR_WORKBENCH_OVERLAYS: ReadonlyArray<readonly [ViewportToolbarOverlay, string]> = [
  ['content_wireframes', 'Wires: Brush + Content'],
  ['mesh_wireframes', 'Wires: Final Mesh'],
  ['projected_grid', 'Surface Grid'],
];

/** One texture of the project's library. */
export interface VrWorkbenchTexture {
  /** Library id. */
  id: string;
  /** Name shown on the tile. */
  name: string;
  /** URL of the texture file, for the tile's thumbnail. */
  previewUrl?: string;
}

/** What the editing tabs need from the editor (each optional: tabs shrink). */
export interface VrWorkbenchEditHost
  extends
    VrWorkbenchColorHost,
    VrWorkbenchSolidHost,
    VrWorkbenchTransformHost,
    VrWorkbenchModifierHost,
    VrWorkbenchInspectorHost,
    VrWorkbenchNameHost {
  /** Runs a configured keyboard shortcut as if pressed. */
  shortcutRun?: (action: KeyboardShortcutAction) => boolean;
  /** Adds a solid model brush in front of the camera. */
  brushAdd?: (shape: SolidBrushShape) => void;
  /** Adds a shape generator in front of the camera. */
  generatorAdd?: (kind: string) => void;
  /** Lists the project's textures. */
  textures?: () => readonly VrWorkbenchTexture[];
  /** Applies a texture to the selection (faces, brushes or objects). */
  textureApply?: (id: string) => void;
  /** Id of the texture picked last. */
  textureCurrent?: () => string;
  /** Toggles a viewport overlay of the headset's viewport. */
  overlayToggle?: (overlay: ViewportToolbarOverlay) => void;
  /** Tells whether a viewport overlay is on. */
  overlayIsOn?: (overlay: ViewportToolbarOverlay) => boolean;
}

/** Quick edits: shortcut action and tile label. */
const VR_WORKBENCH_QUICK_ACTIONS: ReadonlyArray<readonly [KeyboardShortcutAction, string]> = [
  ['undo', 'Undo'],
  ['redo', 'Redo'],
  ['duplicate', 'Duplicate'],
  ['delete_selected', 'Delete'],
  ['escape', 'Cancel / Deselect (Esc)'],
  ['group', 'Group'],
  ['ungroup', 'Ungroup'],
  ['clip_commit', 'Clip: Commit'],
  ['clip_flip', 'Clip: Flip Kept Side'],
  ['clip_split', 'Clip: Split'],
];

/**
 * Keyboard-only commands not on another tab (Save and the single snap steps are
 * on File and Toolbar). Load, Export and the camera framing shortcuts are left
 * out: they open desktop dialogs or move the desktop camera, which VR has
 * borrowed.
 */
const VR_WORKBENCH_SHORTCUT_ACTIONS: ReadonlyArray<readonly [KeyboardShortcutAction, string]> = [
  ['interaction_mode', 'Toggle Object / Edit Mode'],
  ['extrude', 'Extrude (E)'],
  ['solid_operation_toggle', 'Toggle Additive / Subtractive'],
  ['align_origin', 'Align To Origin'],
  ['snap_forward_large', 'Snap Interval Up 3 Steps'],
  ['snap_backward_large', 'Snap Interval Down 3 Steps'],
];

/**
 * Builds an action tile.
 *
 * @param category Tab.
 * @param label Tile label.
 * @param run Action.
 * @param isOn Whether it shows as on.
 * @returns Tool.
 */
function vrWorkbenchEditTool(category: string, label: string, run: () => void, isOn?: () => boolean): VrWorkbenchTool {
  const tool: VrWorkbenchTool = {
    id: vrWorkbenchToolId(category, label),
    category,
    label,
    kind: 'action',
    run,
    isEnabled: () => true,
  };
  if (isOn) tool.isOn = isOn;
  return tool;
}

/**
 * Builds tiles that run keyboard shortcuts.
 *
 * @param host Editor.
 * @param category Tab.
 * @param actions Shortcut actions and labels.
 * @returns Tools (none without shortcut support).
 */
function vrWorkbenchShortcutTools(
  host: VrWorkbenchEditHost,
  category: string,
  actions: ReadonlyArray<readonly [KeyboardShortcutAction, string]>,
): VrWorkbenchTool[] {
  const run = host.shortcutRun;
  if (!run) return [];
  return actions.map(([action, label]) => vrWorkbenchEditTool(category, label, () => void run(action)));
}

/**
 * Builds the Shapes tab: box and wedge brushes, every shape generator, then the
 * CSG order and Convert Shape To Brushes.
 *
 * @param host Editor.
 * @returns Tools.
 */
function vrWorkbenchShapeTools(host: VrWorkbenchEditHost): VrWorkbenchTool[] {
  const brushAdd = host.brushAdd;
  const generatorAdd = host.generatorAdd;
  const brushes = brushAdd
    ? SOLID_BRUSH_SHAPES.map((shape) =>
        vrWorkbenchEditTool(VR_WORKBENCH_SHAPES, SOLID_BRUSH_SHAPE_LABELS[shape], () => brushAdd(shape)),
      )
    : [];
  const generators = generatorAdd
    ? MODIFIER_GENERATOR_NODE_KINDS.map((kind) =>
        vrWorkbenchEditTool(VR_WORKBENCH_SHAPES, modifierStackKindFind(kind)?.label ?? kind, () => generatorAdd(kind)),
      )
    : [];
  return [...brushes, ...generators, ...vrWorkbenchCatalogSolid(host, VR_WORKBENCH_SHAPES)];
}

/**
 * Builds the Textures tab from the project's library, each tile with its
 * texture's thumbnail (a disabled hint tile while the library is empty).
 *
 * @param host Editor.
 * @returns Tools.
 */
function vrWorkbenchTextureTools(host: VrWorkbenchEditHost): VrWorkbenchTool[] {
  const apply = host.textureApply;
  if (!apply || !host.textures) return [];
  const textures = host.textures();
  if (textures.length === 0) {
    const hint = vrWorkbenchEditTool(VR_WORKBENCH_TEXTURES, 'No Textures: Open A Project On The Desktop', () => {});
    hint.isEnabled = () => false;
    return [hint];
  }
  return textures.map((texture) => {
    const tool = vrWorkbenchEditTool(
      VR_WORKBENCH_TEXTURES,
      texture.name,
      () => apply(texture.id),
      () => host.textureCurrent?.() === texture.id,
    );
    const url = texture.previewUrl;
    if (url) tool.thumbnail = () => vrWorkbenchThumbnails.get(url);
    return tool;
  });
}

/**
 * Builds the View tab: the shading modes, then the overlay toggles.
 *
 * @param host Editor.
 * @returns Tools.
 */
function vrWorkbenchViewTools(host: VrWorkbenchEditHost): VrWorkbenchTool[] {
  const toggle = host.overlayToggle;
  const overlays = toggle
    ? VR_WORKBENCH_OVERLAYS.map(([overlay, label]): VrWorkbenchTool => ({
        ...vrWorkbenchEditTool(VR_WORKBENCH_VIEW, label, () => toggle(overlay)),
        kind: 'toggle',
        isOn: () => host.overlayIsOn?.(overlay) ?? false,
      }))
    : [];
  return [...vrWorkbenchShortcutTools(host, VR_WORKBENCH_VIEW, VR_WORKBENCH_SHADING_ACTIONS), ...overlays];
}

/**
 * Builds the Quick tab (shown first).
 *
 * @param host Editor.
 * @returns Tools.
 */
export function vrWorkbenchCatalogQuick(host: VrWorkbenchEditHost): VrWorkbenchTool[] {
  return [
    ...vrWorkbenchShortcutTools(host, VR_WORKBENCH_QUICK, VR_WORKBENCH_QUICK_ACTIONS),
    ...vrWorkbenchNameTools(host, VR_WORKBENCH_QUICK, 'Rename'),
  ];
}

/**
 * Builds the Transform, Shapes, Textures, Colors, View and Shortcuts tabs.
 *
 * @param host Editor.
 * @returns Tools.
 */
export function vrWorkbenchCatalogEdit(host: VrWorkbenchEditHost): VrWorkbenchTool[] {
  return [
    ...vrWorkbenchCatalogInspector(host),
    ...vrWorkbenchNameTools(host, VR_WORKBENCH_INSPECTOR),
    ...vrWorkbenchCatalogTransform(host),
    ...vrWorkbenchShapeTools(host),
    ...vrWorkbenchCatalogModifiers(host),
    ...vrWorkbenchTextureTools(host),
    ...vrWorkbenchCatalogColors(host),
    ...vrWorkbenchViewTools(host),
    ...vrWorkbenchShortcutTools(host, VR_WORKBENCH_SHORTCUTS, VR_WORKBENCH_SHORTCUT_ACTIONS),
  ];
}
