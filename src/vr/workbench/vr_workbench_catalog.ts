import type { PhysicsToyKind } from '@/physics/ball/physics_ball_constants.js';
import { vrWorkbenchCatalogInvertedWorld } from './vr_workbench_solid.js';
import type { EditorWindow } from '@/editor/window/editor_window.js';
import { PLAYER_TOY_KINDS, PLAYER_TOY_LABELS } from '@/player/toy/player_toy_models.js';
import { EditorComponentMode } from '@/types/editor_component_mode.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import type { VrPointerModifiers } from '@/vr/pointer/vr_pointer_events.js';
import {
  vrWorkbenchCatalogEdit,
  vrWorkbenchCatalogQuick,
  type VrWorkbenchEditHost,
} from './vr_workbench_catalog_edit.js';
import { vrWorkbenchCatalogMenus } from './vr_workbench_catalog_menus.js';
import { vrWorkbenchToolId, type VrWorkbenchTool, type VrWorkbenchToolKind } from './vr_workbench_tool.js';
import type { VrComfortSettings } from '@/vr/comfort/vr_comfort_settings.js';

/** Category names of the built-in tool groups. */
export const VR_WORKBENCH_TOOLS = 'Tools';
export const VR_WORKBENCH_TOOLBAR = 'Toolbar';
export const VR_WORKBENCH_LASER = 'Laser';
export const VR_WORKBENCH_TOYS = 'Toys';
export const VR_WORKBENCH_COMFORT = 'Comfort';
export const VR_WORKBENCH_BRUSH = 'Brush';

/**
 * Main toolbar buttons that change the world or how editing works (others open
 * desktop panels).
 */
const VR_WORKBENCH_TOOLBAR_TITLES: readonly string[] = [
  'Undo',
  'Redo',
  'Snap',
  'Vertex',
  'Edge',
  'Face',
  '−',
  '+',
  'Global',
  'Local',
  'Pos Lock',
  'Stretch Lock',
];

/** Toolbar buttons that stay lit while on, so their tiles show it too. */
const VR_WORKBENCH_TOOLBAR_TOGGLES: ReadonlySet<string> = new Set([
  'Snap',
  'Vertex',
  'Edge',
  'Face',
  'Global',
  'Local',
  'Pos Lock',
  'Stretch Lock',
]);

/** Nicer names of the terse toolbar buttons. */
const VR_WORKBENCH_TOOLBAR_NAMES: Readonly<Record<string, string>> = {
  Vertex: 'Snap To Vertices',
  Edge: 'Snap To Edges',
  Face: 'Snap To Faces',
  '−': 'Snap Interval Down',
  '+': 'Snap Interval Up',
  Global: 'Gizmo Axes: Global',
  Local: 'Gizmo Axes: Local',
};

/** What the catalog calls into. */
export interface VrWorkbenchCatalogHost extends VrWorkbenchEditHost {
  /**
   * Returns the editor tool window.
   *
   * @returns Editor, or null.
   */
  editor: () => EditorWindow | null;
  /**
   * Clicks a main toolbar button.
   *
   * @param title Button title.
   * @returns True when clicked.
   */
  toolbarClick: (title: string) => boolean;
  /**
   * Tells whether a main toolbar toggle is lit.
   *
   * @param title Button title.
   * @returns True when on.
   */
  toolbarIsOn?: (title: string) => boolean;
  /** Enters Edit Mode (no change when already in it). */
  editModeEnter?: () => void;
  /**
   * Picks what Edit Mode selects.
   *
   * @param mode Vertices, edges or faces.
   */
  componentModeSet?: (mode: EditorComponentMode) => void;
  /**
   * Makes the selected solid brushes add, subtract or intersect.
   *
   * @param operation CSG operation.
   */
  brushOperationSet?: (operation: SolidOperation) => void;
  /** Laser modifier keys (toggled here). */
  modifiers: VrPointerModifiers;
  /** Sets the keyboard up or puts it away. */
  keyboardToggle: () => void;
  /**
   * Tells whether the keyboard is set up.
   *
   * @returns True while out.
   */
  keyboardIsOut?: () => boolean;
  /**
   * Returns the toy a grip takes.
   *
   * @returns Toy kind, or null before one was picked (a tennis ball).
   */
  toyHeld?: () => PhysicsToyKind | null;
  /**
   * Picks the toy a grip takes.
   *
   * @param kind Toy kind.
   */
  toySelect: (kind: PhysicsToyKind) => void;
  /** Puts the play spawn (the figurine) where you stand, facing where you look. */
  playSpawnHere?: () => void;
  /** Clears the play spawn. */
  playSpawnClear?: () => void;
  /**
   * Tells whether a play spawn is placed.
   *
   * @returns True when placed.
   */
  playSpawnIsSet?: () => boolean;
  /** Comfort choices switched from the bench (no Comfort tiles without it). */
  comfort?: VrComfortSettings;
}

/**
 * Builds a tool.
 *
 * @param category Category.
 * @param label Label.
 * @param kind Kind.
 * @param run Runs it.
 * @param isOn Toggle state.
 * @returns Tool.
 */
function vrWorkbenchTool(
  category: string,
  label: string,
  kind: VrWorkbenchToolKind,
  run: () => void,
  isOn?: () => boolean,
): VrWorkbenchTool {
  const tool: VrWorkbenchTool = {
    id: vrWorkbenchToolId(category, label),
    category,
    label,
    kind,
    run,
    isEnabled: () => true,
  };
  if (isOn) tool.isOn = isOn;
  return tool;
}

/**
 * The editor's tool modes, switched the way the toolbar and shortcuts do.
 *
 * @param host Host.
 * @returns Tools.
 */
function vrWorkbenchCatalogModes(host: VrWorkbenchCatalogHost): VrWorkbenchTool[] {
  const mode = (label: string, run: (editor: EditorWindow) => unknown): VrWorkbenchTool =>
    vrWorkbenchTool(VR_WORKBENCH_TOOLS, label, 'mode', () => {
      const editor = host.editor();
      if (editor) run(editor);
    });
  return [
    mode('Bounds', (editor) => editor.userSwitchToBoundsTool()),
    mode('Move', (editor) => editor.userSwitchToTranslateTool()),
    mode('Rotate', (editor) => editor.userSwitchToRotateTool()),
    mode('Scale', (editor) => editor.userSwitchToScaleTool()),
    mode('Box Select', (editor) => editor.userSwitchToBoxSelectTool()),
    mode('Face Select', (editor) => editor.userSwitchToFaceSelectTool()),
    mode('Edit Mode Select', (editor) => editor.userSwitchToEditSelectTool()),
    mode('Grid', (editor) => editor.userSwitchToGridTool()),
    mode('Clip', (editor) => editor.userSwitchToClipTool()),
    mode('Knife', (editor) => editor.useSingleUseEditKnifeTool()),
    mode('Loop Cut', (editor) => editor.useSingleUseEditLoopCutTool()),
    ...vrWorkbenchCatalogComponents(host),
  ];
}

/**
 * Edit Mode's vertex, edge and face selection (the desktop's options bar
 * buttons, which a headset cannot see): each enters Edit Mode, picks what the
 * laser selects and takes the selection tool.
 *
 * @param host Host.
 * @returns Tools.
 */
function vrWorkbenchCatalogComponents(host: VrWorkbenchCatalogHost): VrWorkbenchTool[] {
  const component = (label: string, componentMode: EditorComponentMode): VrWorkbenchTool =>
    vrWorkbenchTool(VR_WORKBENCH_TOOLS, label, 'mode', () => {
      const editor = host.editor();
      if (!editor) return;
      host.editModeEnter?.();
      host.componentModeSet?.(componentMode);
      editor.userSwitchToEditSelectTool();
    });
  return [
    component('Edit Vertices', EditorComponentMode.VERTEX),
    component('Edit Edges', EditorComponentMode.EDGE),
    component('Edit Faces', EditorComponentMode.FACE),
  ];
}

/**
 * Solid brush CSG: what the selected brushes or groups do to the solid model
 * (the desktop's operation toggle and inspector field), and Inverted World.
 *
 * @param host Host.
 * @returns Tools.
 */
function vrWorkbenchCatalogBrush(host: VrWorkbenchCatalogHost): VrWorkbenchTool[] {
  const operation = (label: string, value: SolidOperation): VrWorkbenchTool =>
    vrWorkbenchTool(VR_WORKBENCH_BRUSH, label, 'action', () => host.brushOperationSet?.(value));
  return [
    operation('Brush: Add (Union)', SolidOperation.Additive),
    operation('Brush: Subtract', SolidOperation.Subtractive),
    operation('Brush: Intersect', SolidOperation.Intersecting),
    operation('Group: Pass-Through', SolidOperation.PassThrough),
    ...vrWorkbenchCatalogInvertedWorld(host, VR_WORKBENCH_BRUSH),
  ];
}

/**
 * The main toolbar's editing buttons.
 *
 * @param host Host.
 * @returns Tools.
 */
function vrWorkbenchCatalogToolbar(host: VrWorkbenchCatalogHost): VrWorkbenchTool[] {
  const isOn = (title: string): (() => boolean) | undefined =>
    VR_WORKBENCH_TOOLBAR_TOGGLES.has(title) ? () => host.toolbarIsOn?.(title) ?? false : undefined;
  return VR_WORKBENCH_TOOLBAR_TITLES.map((title) =>
    vrWorkbenchTool(
      VR_WORKBENCH_TOOLBAR,
      VR_WORKBENCH_TOOLBAR_NAMES[title] ?? title,
      'action',
      () => {
        host.toolbarClick(title);
      },
      isOn(title),
    ),
  );
}

/**
 * Modifier keys held with every laser press (Shift adds to a selection, Ctrl
 * toggles, Alt as the tools define).
 *
 * @param host Host.
 * @returns Tools.
 */
function vrWorkbenchCatalogLaser(host: VrWorkbenchCatalogHost): VrWorkbenchTool[] {
  const toggle = (label: string, key: keyof VrPointerModifiers): VrWorkbenchTool =>
    vrWorkbenchTool(
      VR_WORKBENCH_LASER,
      label,
      'toggle',
      () => {
        host.modifiers[key] = !host.modifiers[key];
      },
      () => host.modifiers[key],
    );
  return [toggle('Hold Shift', 'shiftKey'), toggle('Hold Ctrl', 'ctrlKey'), toggle('Hold Alt', 'altKey')];
}

/**
 * Writes a toy name in the bench's title case ("Tennis ball" → "Tennis Ball").
 *
 * @param label Toy name.
 * @returns Title-cased name.
 */
export function vrWorkbenchTitleCase(label: string): string {
  return label.replace(/(^|\s)(\p{Ll})/gu, (_, space: string, letter: string) => space + letter.toUpperCase());
}

/**
 * The toys: the keyboard and the kind a grip takes, lit while out or picked,
 * and the play spawn.
 *
 * @param host Host.
 * @returns Tools.
 */
function vrWorkbenchCatalogToys(host: VrWorkbenchCatalogHost): VrWorkbenchTool[] {
  const held = (): PhysicsToyKind => host.toyHeld?.() ?? 'tennis';
  return [
    vrWorkbenchTool(
      VR_WORKBENCH_TOYS,
      'Keyboard',
      'action',
      () => host.keyboardToggle(),
      () => host.keyboardIsOut?.() ?? false,
    ),
    ...PLAYER_TOY_KINDS.map((kind) =>
      vrWorkbenchTool(
        VR_WORKBENCH_TOYS,
        `Grip Takes: ${vrWorkbenchTitleCase(PLAYER_TOY_LABELS[kind])}`,
        'action',
        () => host.toySelect(kind),
        () => held() === kind,
      ),
    ),
    ...vrWorkbenchCatalogPlaySpawn(host),
  ];
}

/**
 * Play spawn tiles (the desktop's figurine button): place it where you stand,
 * lit while placed, or clear it.
 *
 * @param host Host.
 * @returns Tools, or none when the editor has no play mode.
 */
function vrWorkbenchCatalogPlaySpawn(host: VrWorkbenchCatalogHost): VrWorkbenchTool[] {
  const here = host.playSpawnHere;
  const clear = host.playSpawnClear;
  if (!here || !clear) return [];
  const isSet = (): boolean => host.playSpawnIsSet?.() ?? false;
  return [
    vrWorkbenchTool(VR_WORKBENCH_TOYS, 'Play Spawn: Where I Stand', 'action', here, isSet),
    vrWorkbenchTool(VR_WORKBENCH_TOYS, 'Play Spawn: Clear', 'action', clear),
  ];
}

/**
 * Comfort switches: the vignette that narrows the view during stick and grapple
 * motion, and whether the stick walks where the left controller points instead
 * of where the head looks (the same choices as the Debug Menu's).
 *
 * @param host Host.
 * @returns Tools.
 */
function vrWorkbenchCatalogComfort(host: VrWorkbenchCatalogHost): VrWorkbenchTool[] {
  const comfort = host.comfort;
  if (!comfort) return [];
  return [
    vrWorkbenchTool(
      VR_WORKBENCH_COMFORT,
      'Comfort Vignette',
      'toggle',
      () => comfort.vignetteSet(!comfort.isVignetteOn()),
      () => comfort.isVignetteOn(),
    ),
    vrWorkbenchTool(
      VR_WORKBENCH_COMFORT,
      'Stick Follows Hand',
      'toggle',
      () => comfort.moveDirectionSet(comfort.getMoveDirection() === 'hand' ? 'head' : 'hand'),
      () => comfort.getMoveDirection() === 'hand',
    ),
  ];
}

/**
 * Lists the whole arsenal: tool modes, every editor menu item, the toolbar's
 * editing buttons, laser modifiers, toys and comfort switches. Built when the
 * bench opens or changes page (menus can change with the editor mode), never
 * per frame.
 *
 * @param host Host.
 * @returns Tools in bench order.
 */
export function vrWorkbenchCatalog(host: VrWorkbenchCatalogHost): VrWorkbenchTool[] {
  return [
    ...vrWorkbenchCatalogQuick(host),
    ...vrWorkbenchCatalogModes(host),
    ...vrWorkbenchCatalogBrush(host),
    ...vrWorkbenchCatalogMenus(),
    ...vrWorkbenchCatalogEdit(host),
    ...vrWorkbenchCatalogToolbar(host),
    ...vrWorkbenchCatalogLaser(host),
    ...vrWorkbenchCatalogToys(host),
    ...vrWorkbenchCatalogComfort(host),
  ];
}

/**
 * Lists the categories in order of first appearance.
 *
 * @param tools Tools.
 * @returns Category names.
 */
export function vrWorkbenchCategories(tools: readonly VrWorkbenchTool[]): string[] {
  return [...new Set(tools.map((tool) => tool.category))];
}
