import type * as THREE from 'three';
import type { VrWorkbenchEditHost } from './workbench/vr_workbench_catalog_edit.js';
import type { EditorWindow } from '@/editor/window/editor_window.js';
import type { LayoutRenderLoopExternalRender } from '@/layout/setup/layout_render_loop.js';
import type { PlayerSystem } from '@/player/player_system.js';
import type { Viewport3D } from '@/viewports/core/viewport_3d.js';
import type { EditorComponentMode } from '@/types/editor_component_mode.js';
import type { SolidOperation } from '@/solid/types/solid_operation.js';
import type { VrPointerWidgetFinder } from '@/vr/pointer/vr_pointer_widgets.js';

/** The editor's frame loop as the VR system drives it. */
export interface VrSystemFrameLoop {
  externalDriverBegin(): void;
  externalDriverEnd(): void;
  externalFrameStep(external: LayoutRenderLoopExternalRender): void;
}

/** What the editor layout hands the VR system. */
export interface VrSystemHost extends VrWorkbenchEditHost {
  /** Window the editor runs in. */
  targetWindow: Window;
  /** Shared WebGL renderer of the editor canvas. */
  renderer: () => THREE.WebGLRenderer;
  /** Shared editor scene. */
  scene: () => THREE.Scene;
  /** Adds an object to the scene outside the level. */
  helperAdd: (object: THREE.Object3D) => void;
  /** Removes a helper object. */
  helperRemove: (object: THREE.Object3D) => void;
  /** The editor's frame loop. */
  frameLoop: VrSystemFrameLoop;
  /** Play-mode system (body collision and toys), when built. */
  playerSystem: () => PlayerSystem | null;
  /** Main perspective viewport the VR pointer drives. */
  perspectiveViewport: () => Viewport3D | null;
  /** Editor tool window. */
  editorWindow: () => EditorWindow | null;
  /** Shows a status bar message. */
  showStatusMessage: (message: string) => void;
  /** Clicks a main toolbar button by its title; false when there is none. */
  toolbarClick: (title: string) => boolean;
  /** Tells whether a main toolbar toggle is lit, by its title. */
  toolbarIsOn?: (title: string) => boolean;
  /** Enters Edit Mode (no change when already in it). */
  editModeEnter?: () => void;
  /** Picks what Edit Mode selects: vertices, edges or faces. */
  componentModeSet?: (mode: EditorComponentMode) => void;
  /**
   * Whether the editor is computing a fired tool off the main thread (a mesh
   * boolean).
   */
  isEditorWorking?: () => boolean;
  /**
   * Describes the selection for the VR breadcrumbs ('nothing selected',
   * '"Brush"', '3 objects (...)').
   */
  selectionDescribe?: () => string;
  /** Finds the editor widget under the VR laser (hover highlight). */
  widgetAt?: VrPointerWidgetFinder;
  /** Makes the selected solid brushes and groups add, subtract or intersect. */
  brushOperationSet?: (operation: SolidOperation) => void;
  /**
   * Shows or hides the screen-only overlays (CAD ruler lines and labels) a
   * headset cannot use.
   */
  desktopOverlaysShow?: (isShown: boolean) => void;
  /**
   * Spreads live CSG over frames within this many milliseconds each, or null
   * for the desktop's one-piece rebuild.
   */
  liveCsgBudgetSet?: (budgetMs: number | null) => void;
  /**
   * Cancels a desktop tool caught mid-operation (a single-use tool such as an
   * extrude, or a gizmo drag), as Esc would, before VR takes the input.
   *
   * @returns True when something was cancelled.
   */
  desktopModalCancel?: () => boolean;
  /** Background color of the headset view. */
  clearColor: () => number;
}
