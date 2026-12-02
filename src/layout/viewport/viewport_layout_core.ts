import { vrSelectionDescribe } from '@/vr/workbench/vr_toolgun_report.js';
import type { UndoCommand } from '@/commands/command_undo.js';
import { solidScriptSystemHostInstall } from '@/solid_script/ui/solid_script_system_host.js';
import {
  vrTransformFieldCommandBuild,
  vrTransformFieldRead,
  type VrTransformField,
} from '@/vr/workbench/vr_workbench_inspector.js';
import {
  vrModifierCommandBuild,
  vrModifierEditStatus,
  vrModifierTarget,
  type VrModifierEdit,
} from '@/vr/workbench/vr_workbench_modifiers.js';
import type { VrWorkbenchEditHost } from '@/vr/workbench/vr_workbench_catalog_edit.js';
import { vrColorCommandBuild, vrColorOf } from '@/vr/workbench/vr_workbench_colors.js';
import { vrBakeableGenerators } from '@/vr/workbench/vr_workbench_solid.js';
import {
  vrTransformCommandBuild,
  vrTransformIsScale,
  type VrTransformAction,
} from '@/vr/workbench/vr_workbench_transform.js';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import { applyOutlinerRename } from '@/outliner/hierarchy/helpers_outliner_action.js';
import { isObjectOrAncestorLocked } from '@/utils/object_lock.js';
import { CommandModifierVolumeBake } from '@/modifier/stack/bake/command_modifier_volume_bake.js';
import { modifierStackHelpersSync } from '@/modifier/stack/helpers/modifier_stack_helpers.js';
import { audioViewportFocus } from '@/audio/spatial/audio_viewport_focus.js';
import { resolveViewportCreationTarget } from '@/navigation/placement/viewport_creation_target.js';
import { faceSelectionClaimAdmission } from '@/selection/face/face_selection_claim.js';
import { snapAlignClaimRoots } from '@/snap/tool/snap_align_claim.js';
import * as THREE from 'three';
import { ManagerInput } from '@/input/manager_input.js';
import { Viewport3D } from '@/viewports/core/viewport_3d.js';
import { Viewport2D } from '@/viewports/core/viewport_2d.js';
import { getCadViewPlaneForKind, type ViewportEditor } from '@/viewports/core/viewport_editor.js';
import { ManagerSelection } from '@/selection/object/manager_selection.js';
import { ControllerSelectionVisual } from '@/selection/object/controller_selection_visual.js';
import { HandlerHierarchyReparent } from '@/outliner/hierarchy/handler_hierarchy_reparent.js';
import { ToolPrimitiveCreation } from '@/tools/creation/tool_primitive_creation.js';
import { Toolbar } from '@/ui/toolbar/toolbar.js';
import { PanelOutlinerGroup } from '@/outliner/ui/panel_outliner_group.js';
import { PanelPropertiesGroup } from '@/ui/properties/panel_properties_group.js';
import { GizmoTransform } from '@/transform/gizmo/gizmo_transform.js';
import { GizmoRaycaster } from '@/transform/gizmo/gizmo_raycaster.js';
import { vrPointerGizmoWidgetFinder } from '@/vr/pointer/vr_pointer_gizmo_widgets.js';
import { TransformExecutor } from '@/transform/core/transform_executor.js';
import { HandlerTransform } from '@/transform/core/handler_transform.js';
import { GridSnap } from '@/transform/snap/grid_snap.js';
import { ManagerSnap } from '@/transform/snap/manager_snap.js';
import { CommandStack } from '@/commands/command_stack.js';
import { GuardUnloadUnsavedChanges } from '@/io/unsaved_changes/guard_unload_unsaved_changes.js';
import { StatusBar } from '@/ui/status/status_bar.js';
import { ManagerViewportSync } from './manager_viewport_sync.js';
import { HandlerPrimitiveCreation } from '@/tools/creation/handler_primitive_creation.js';
import { HandlerKeyboardShortcut } from '@/input/handler_keyboard_shortcut.js';
import { HandlerObjectAction } from '@/outliner/hierarchy/handler_object_action.js';
import { HandlerAlignment } from '@/outliner/alignment/handler_alignment.js';
import { AlignmentAxis } from '@/types/alignment_axis.js';
import { HandlerSceneIo } from '@/tools/io/handler_scene_io.js';
import {
  EditorWindowTitle,
  editorWindowTitleInstall,
  editorWindowTitleIsDesktop,
  editorWindowTitleVersion,
  editorWindowTitleWrite,
} from '@/ui/window_title.js';
import { OffscreenCaptureThumbnailTaker } from '@/viewports/capture/offscreen_capture_thumbnail.js';
import { HandlerCsgAction } from '@/tools/csg/handler_csg_action.js';
import { TerrainGenerator } from '@/terrain/terrain_generator.js';
import { UvEditor } from '@/texture/ui/uv/uv_editor.js';
import { ControllerUvEditor } from '@/texture/controller/controller_uv_editor.js';
import { TextureBrowser } from '@/texture/ui/browser/texture_browser.js';
import { ControllerTextureBrowser } from '@/texture/controller/controller_texture_browser.js';
import { ControllerTextureAssignment } from '@/texture/controller/controller_texture_assignment.js';
import { TextureLockSettings } from '@/texture/lock/texture_lock_settings.js';
import type { TextureLockFlags } from '@/texture/lock/texture_lock_transform.js';
import { audioSettings } from '@/audio/settings/audio_settings.js';
import { audioContextHost } from '@/audio/context/audio_context_host.js';
import { bindEditorAudioSpaceProbe } from '@/audio/space/audio_space_probe_bind.js';
import { BuilderEditorShell } from '@/layout/shell/builder_editor_shell.js';
import { filterUnlockedObjects } from '@/utils/object_lock.js';
import { findPickSurfaceAtClientPoint } from '@/utils/pointer_client_hit.js';
import { ViewportSceneBootstrap } from './viewport_scene_bootstrap.js';
import { BridgeTransformInteraction } from '@/tools/bridge/bridge_transform_interaction.js';
import type { LayoutToolEditorSystem } from '@/layout/setup/layout_tool_editor_setup.js';
import { CoordinatorFaceMode } from '@/tools/face/coordinator_face_mode.js';
import { ControllerSnapSettings } from '@/tools/snap/controller_snap_settings.js';
import { CoordinatorCameraFit } from '@/navigation/camera/coordinator_camera_fit.js';
import { CoordinatorShadingMode } from '@/navigation/camera/coordinator_shading_mode.js';
import { ControllerViewportToolChrome } from '@/tools/chrome/controller/controller_viewport_tool_chrome.js';
import { PolicyEditorOverlay } from '@/tools/overlay/policy_editor_overlay.js';
import { RegistryModalToolSession } from '@/tools/session/registry_modal_tool_session.js';
import { ToolClipPlane } from '@/tools/clip_plane/tool_clip_plane.js';
import { HandlerClipPlane } from '@/tools/clip_plane/handler_clip_plane.js';
import { EditorToolId } from '@/types/editor_tool_id.js';
import { EditorOverlayId } from '@/tools/overlay/editor_overlay_id.js';
import { CoordinatorEditMode } from '@/edit/coordinator/coordinator_edit_mode.js';
import { EditorComponentMode } from '@/types/editor_component_mode.js';
import { DialogAbout } from '@/ui/about/dialog_about.js';
import { DialogSettings } from '@/ui/settings/dialog_settings.js';
import { onUiThemeChromeRefresh } from '@/ui/theme/theme_ui_refresh.js';
import { EditorSettingsStore } from '@/settings/store/editor_settings_store.js';
import { SettingsApplicator } from '@/settings/store/settings_applicator.js';
import { createLayoutCoreSystems } from '@/layout/setup/layout_core_bootstrap.js';
import {
  setupViewportMaximizeControls as wireViewportMaximizeControls,
  setupViewportTypeMenus as wireViewportTypeMenus,
  syncActivePanesFromSlots as applyActivePanesFromSlots,
  wireClipCallbackOnViewport as bindClipCallbackOnViewport,
} from '@/layout/setup/layout_viewport_chrome.js';
import {
  bindDetachedViewportRenderSource as attachDetachedRenderSource,
  wireDetachedViewport as attachDetachedViewport,
  onDetachedViewportDisposed as handleDetachedViewportDisposed,
} from '@/layout/setup/viewport_layout_detached.js';
import { findPrimaryPerspectiveViewport, resolveNamedViewportFields } from '@/layout/setup/layout_named_viewports.js';
import { createWiredActionHandlers } from '@/layout/setup/factory_layout_action_handler.js';
import { SolidModelPanel } from '@/solid/ui/panel/solid_model_panel.js';
import { SolidModelController } from '@/solid/controller/solid_model_controller.js';
import { setupSolidModelLayout } from '@/solid/layout/solid_model_layout_setup.js';
import { setupPlayerLayout } from '@/player/player_layout_setup.js';
import { applyPlayModeEditorChrome } from '@/layout/setup/layout_play_mode_chrome.js';
import type { PlayerSystem } from '@/player/player_system.js';
import { setupLayoutAi } from '@/layout/setup/layout_ai_setup.js';
import { PanelDebugMenu } from '@/ui/debug_menu/panel_debug_menu.js';
import { setupLayoutVr } from '@/layout/setup/layout_vr_setup.js';
import type { VrSystem } from '@/vr/vr_system.js';
import {
  setupCameraAndShadingCoordinators as createCameraAndShadingCoordinators,
  setupFaceModeCoordinator as createFaceModeCoordinator,
  setupToolsPaletteAndClipWiring as createToolsPaletteAndClip,
  cancelClipToolSelection,
  refreshViewportToolChrome,
} from '@/layout/setup/layout_coordinator_setup.js';
import { CoordinatorEditorOrientation } from '@/navigation/orientation/coordinator_editor_orientation.js';
import type { EditorOrientation } from '@/navigation/orientation/editor_orientation.js';
import { HandlerGridOrientation } from '@/tools/grid/handler_grid_orientation.js';
import { SnapPolicy } from '@/snap/policy/snap_policy.js';
import { SnapDragController } from '@/snap/session/snap_drag_controller.js';
import { ToolFaceAlign } from '@/snap/tool/tool_face_align.js';
import { ToolFaceSeat } from '@/snap/tool/tool_face_seat.js';
import { ToolHingeAlign } from '@/snap/tool/tool_hinge_align.js';
import type { SnapAlignHost } from '@/snap/tool/snap_align_host.js';
import {
  createLayoutSnapSettingsController,
  openLayoutDetachedViewport,
  openLayoutDocumentation,
  openLayoutMcpDialog,
  refreshLayoutMcpToolbarButton,
  toggleLayoutSolidModelPanel,
} from '@/layout/setup/layout_toolbar_actions.js';
import { LayoutRenderLoop } from '@/layout/setup/layout_render_loop.js';
import { TransformSpace } from '@/types/transform_space.js';
import { TransformMode } from '@/types/transform_mode.js';
import type { ObjectApplyTransformKind } from '@/types/object_apply_transform_kind.js';
import { HandlerObjectApplyTransform } from '@/transform/apply/handler_object_apply_transform.js';
import { HandlerSolidBrushHull } from '@/tools/hull/handler_solid_brush_hull.js';
import { hullBrushSelectionFinish } from '@/tools/hull/hull_brush_selection_finish.js';
import { ViewportPaneLayout } from './viewport_pane_layout.js';
import {
  createLayoutSettingsDialog,
  createLayoutSettingsSystem,
  openLayoutAboutDialog,
} from '@/layout/setup/layout_settings_system.js';
import { CadRulerSystem } from '@/rulers/system/cad_ruler_system.js';
import { BuilderOrientedBounds } from '@/transform/bounds/builder_oriented_bounds.js';
import {
  reattachCadRulersToViewports,
  refreshCadRulersFromSelection as rebuildCadRulersFromSelection,
} from '@/layout/setup/bridge_layout_cad_ruler.js';
import { ViewportRegistry } from './viewport_registry.js';
import { SharedWebGLSurface } from '@/viewports/shared/shared_webgl_surface.js';
import { SharedWorldScene } from '@/viewports/shared/shared_world_scene.js';
import { MultiViewComposer } from '@/viewports/core/multi_view_composer.js';
import { ManagerProjectedGrid } from '@/viewports/grid/projected/manager_projected_grid.js';
import { DetachedViewportWindow } from '@/viewports/detached/detached_viewport_window.js';
import { AreaLayoutInteraction } from '@/layout/area/area_layout_interaction.js';
import { WorkspaceStore } from '@/layout/workspace/workspace_store.js';
import { ControllerWorkspace } from '@/layout/workspace/controller_workspace.js';
import { WorkspaceSwitcherBar } from '@/ui/workspace/workspace_switcher_bar.js';
import {
  type WorkspaceAreaWiringHost,
  wireWorkspaceSystem,
  wireAreaLayoutInteraction,
  refreshWorkspaceSwitcherBar,
} from '@/layout/setup/layout_workspace_area_wiring.js';
import {
  buildCadRulerHost,
  buildDetachedViewportHost,
  buildViewportChromeHost,
  buildWorkspaceAreaWiringHost,
  type LayoutCoreHostSource,
} from '@/layout/setup/layout_core_host_builders.js';

/**
 * Bootstrap and wiring base for the viewport layout manager. Owns shared fields
 * and early construction. Action and floating-panel methods live on the
 * concrete {@link ViewportLayoutManager} subclass.
 */
export abstract class ViewportLayoutCore {
  protected container: HTMLElement;
  protected viewports!: HTMLElement[];
  protected viewportArea!: HTMLElement;
  protected viewportPaneGrid!: HTMLElement;
  protected viewportPaneLayout!: ViewportPaneLayout;
  protected areaLayoutInteraction!: AreaLayoutInteraction | null;
  protected workspaceStore!: WorkspaceStore;
  protected workspaceController!: ControllerWorkspace | null;
  protected workspaceSwitcherBar!: WorkspaceSwitcherBar | null;
  protected viewportRegistry!: ViewportRegistry;
  protected sharedSurface!: SharedWebGLSurface;
  protected sharedWorldScene!: SharedWorldScene;
  protected multiViewComposer!: MultiViewComposer;
  protected detachedViewportWindow: DetachedViewportWindow;
  protected sceneBootstrap!: ViewportSceneBootstrap;
  /** Perspective viewport when present; null for orthographic-only layouts. */
  protected viewport3D: Viewport3D | null = null;
  /** Named 2D roles when present; null if that kind is not in the layout. */
  protected viewport2DTop: Viewport2D | null = null;
  protected viewport2DFront: Viewport2D | null = null;
  protected viewport2DSide: Viewport2D | null = null;
  protected inputManager!: ManagerInput;
  protected worldObject!: THREE.Group;
  protected isDisposed: boolean;
  protected readonly renderLoop: LayoutRenderLoop;
  protected selectionManager!: ManagerSelection;
  protected selectionVisualController!: ControllerSelectionVisual;
  protected hierarchyReparentHandler!: HandlerHierarchyReparent;
  protected primitiveTool!: ToolPrimitiveCreation;
  protected toolbar!: Toolbar;
  protected outlinerPanel!: PanelOutlinerGroup;
  protected propertiesPanel!: PanelPropertiesGroup;
  protected toolbarContainer!: HTMLElement;
  protected transformGizmo!: GizmoTransform;
  protected gizmoRaycaster!: GizmoRaycaster;
  protected transformExecutor!: TransformExecutor;
  protected transformHandler!: HandlerTransform;
  protected componentTransformHandler!: import('@/edit/transform/handler_component_transform.js').HandlerComponentTransform;
  /** Shape Editor-style single-active-tool manager (SwitchTool / UseTool). */
  protected toolEditorSystem: LayoutToolEditorSystem | null = null;
  protected gridSnap!: GridSnap;
  protected userSnapEnabled!: boolean;
  protected transformSpace!: TransformSpace;
  protected snapManager!: ManagerSnap;
  protected commandStack!: CommandStack;
  protected unsavedChangesUnloadGuard!: GuardUnloadUnsavedChanges;
  protected statusBar!: StatusBar | null;
  protected viewportSyncManager!: ManagerViewportSync;
  protected primitiveCreationHandler!: HandlerPrimitiveCreation;
  protected keyboardShortcutHandler!: HandlerKeyboardShortcut;
  protected objectActionHandler!: HandlerObjectAction;
  protected alignmentHandler!: HandlerAlignment;
  protected sceneIOHandler!: HandlerSceneIo;
  protected faceModeCoordinator!: CoordinatorFaceMode;
  protected snapSettingsController!: ControllerSnapSettings;
  protected cameraFitCoordinator!: CoordinatorCameraFit;
  protected shadingModeCoordinator!: CoordinatorShadingMode;
  protected transformInteractionBridge!: BridgeTransformInteraction;
  protected csgActionHandler!: HandlerCsgAction;
  protected terrainGenerator!: TerrainGenerator;
  protected uvEditor!: UvEditor | null;
  protected uvEditorController!: ControllerUvEditor | null;
  protected textureBrowser!: TextureBrowser | null;
  protected textureBrowserController!: ControllerTextureBrowser | null;
  protected textureAssignmentController!: ControllerTextureAssignment | null;
  protected textureLock!: TextureLockSettings;
  protected toolsPaletteController!: ControllerViewportToolChrome | null;
  protected editModeCoordinator!: CoordinatorEditMode | null;
  protected aboutDialog!: DialogAbout | null;
  protected settingsDialog!: DialogSettings | null;
  protected settingsStore!: EditorSettingsStore | null;
  protected settingsApplicator!: SettingsApplicator | null;
  protected settingsUnsubscribe!: (() => void) | null;
  protected clipPlaneTool!: ToolClipPlane;
  protected clipPlaneHandler!: HandlerClipPlane | null;
  protected editorOrientationCoordinator!:
    import('@/navigation/orientation/coordinator_editor_orientation.js').CoordinatorEditorOrientation | null;
  protected gridOrientationHandler!: import('@/tools/grid/handler_grid_orientation.js').HandlerGridOrientation | null;
  protected readonly snapPolicy = new SnapPolicy();
  protected snapDragController: SnapDragController | null = null;
  protected solidModelPanel!: SolidModelPanel | null;
  protected solidModelController!: SolidModelController | null;
  protected playerSystem: PlayerSystem | null = null;
  protected vrSystem: VrSystem | null = null;
  protected aiCaptureDebugPanel!: PanelDebugMenu | null;
  protected cadRulerSystem!: CadRulerSystem;
  protected rulerBoundsBuilder!: BuilderOrientedBounds;
  protected editorOverlayPolicy!: PolicyEditorOverlay;
  protected modalToolSessionRegistry!: RegistryModalToolSession;

  /**
   * Constructs the layout core: core systems, shell and viewports, handlers,
   * render loop, and resize watching.
   *
   * @param editorContainer Root DOM element that hosts the layout.
   */
  constructor(editorContainer: HTMLElement) {
    editorWindowTitleInstall(
      new EditorWindowTitle({
        includeVersion: editorWindowTitleIsDesktop(),
        version: editorWindowTitleVersion(),
        setTitle: editorWindowTitleWrite,
      }),
    );
    solidScriptSystemHostInstall();
    this.container = editorContainer;
    this.isDisposed = false;
    this.renderLoop = new LayoutRenderLoop();
    this.detachedViewportWindow = new DetachedViewportWindow({
      hooks: {
        onViewportReady: (viewport) => this.wireDetachedViewport(viewport),
        onViewportDisposed: (viewport) => this.onDetachedViewportDisposed(viewport),
        onPopupWindowReady: (popup) => this.keyboardShortcutHandler?.registerOnWindow(popup),
        onPopupWindowClosed: (popup) => this.keyboardShortcutHandler?.unregisterFromWindow(popup),
        beforeRender: () => this.beforeFrameRender(),
        prepareViewportPass: (viewport) => {
          this.cadRulerSystem.prepareForCamera(viewport.getCamera());
          this.prepareDetachedGizmoBoundsScreenSpace(viewport);
        },
        finalizeViewportPass: () => this.cadRulerSystem.endCameraPass(),
      },
    });
    this.initializeCoreSystems();
    this.buildShellAndViewports();
    this.wireHandlersAndCoordinators();
    this.bindRenderLoop();
    this.watchResize();
  }

  /** Assigns core managers that do not depend on DOM layout. */
  protected initializeCoreSystems(): void {
    Object.assign(this, createLayoutCoreSystems());
    this.unsavedChangesUnloadGuard = new GuardUnloadUnsavedChanges(
      window,
      () => !this.commandStack.isAtSavedPoint() || this.unloadGuarded(),
    );
    this.uvEditor = null;
    this.uvEditorController = null;
    this.textureBrowser = null;
    this.textureBrowserController = null;
    this.textureAssignmentController = null;
    this.toolsPaletteController = null;
    this.editModeCoordinator = null;
    this.aboutDialog = null;
    this.settingsDialog = null;
    this.settingsStore = null;
    this.settingsApplicator = null;
    this.settingsUnsubscribe = null;
    this.clipPlaneHandler = null;
    this.editorOrientationCoordinator = null;
    this.gridOrientationHandler = null;
    this.solidModelPanel = null;
    this.solidModelController = null;
    this.aiCaptureDebugPanel = null;
    this.transformSpace = TransformSpace.Global;
    this.cadRulerSystem = new CadRulerSystem();
    this.rulerBoundsBuilder = new BuilderOrientedBounds();
  }

  /** Builds the DOM shell and instantiates the four viewports. */
  protected buildShellAndViewports(): void {
    const shellBuilder = new BuilderEditorShell();
    const shell = shellBuilder.build(
      this.container,
      this.selectionManager,
      this.worldObject,
      this.commandStack,
      this.gridSnap,
      this.textureLock,
      this.hierarchyReparentHandler,
      this.createOutlinerActions(),
      this.createToolbarShellActionsBundle(),
    );
    this.toolbarContainer = shell.toolbarContainer;
    this.viewportArea = shell.viewportArea;
    this.viewportPaneGrid = shell.viewportPaneGrid;
    this.viewports = shell.viewports;
    this.viewportPaneLayout = new ViewportPaneLayout(shell.viewportPaneGrid, this.viewports, shell.panelPanes);
    this.areaLayoutInteraction = null;
    this.workspaceStore = new WorkspaceStore();
    this.workspaceController = null;
    this.workspaceSwitcherBar = null;
    this.toolbar = shell.toolbar;
    this.outlinerPanel = shell.outlinerPanel;
    this.propertiesPanel = shell.propertiesPanel;
    this.statusBar = shell.statusBar;
    this.assignViewportsFromBootstrap();
    this.bindAreaLayoutInteraction();
    this.bindWorkspaceSystem();
    this.syncPrimitivesToViewports();
    this.updateTransformButtons();
    bindEditorAudioSpaceProbe(this.worldObject, this.selectionManager);
    void this.refreshMcpToolbarButton();
  }

  /**
   * Creates the workspace controller and switcher bar after the registry
   * exists.
   */
  protected bindWorkspaceSystem(): void {
    wireWorkspaceSystem(this.getWorkspaceAreaWiringHost());
  }

  /** Rebuilds workspace switcher tabs from the store. */
  protected refreshWorkspaceSwitcher(): void {
    refreshWorkspaceSwitcherBar(this.getWorkspaceAreaWiringHost());
  }

  /**
   * Wires splitters and corner gestures after the registry exists so structural
   * mutations can create and dispose panes safely.
   */
  protected bindAreaLayoutInteraction(): void {
    wireAreaLayoutInteraction(this.getWorkspaceAreaWiringHost());
  }

  /**
   * Builds the host bag for workspace and area tiling wiring helpers.
   *
   * @returns Workspace/area wiring host.
   */
  protected getWorkspaceAreaWiringHost(): WorkspaceAreaWiringHost {
    return buildWorkspaceAreaWiringHost(this.toLayoutCoreHostSource());
  }

  /**
   * Rebinds shared scene objects, tools, and chrome after area structure
   * changes (split, join, workspace switch).
   */
  protected rewireAfterAreaStructureChange(): void {
    this.sceneBootstrap.rewireAfterViewportMutation(
      this.worldObject,
      this.viewportRegistry,
      this.sharedWorldScene,
      this.viewportSyncManager,
      this.transformGizmo,
    );
    this.selectionVisualController?.wireViewports(this.getAllLiveViewports());
    this.transformInteractionBridge?.setViewportProbe((clientX, clientY) =>
      this.findInteractiveViewportAtClientPointForTools(
        clientX,
        clientY,
        this.toolEditorSystem?.editorWindow.lastPointerOwnerDocument ?? null,
      ),
    );
    this.editorOrientationCoordinator?.bindViewports();
    this.toolEditorSystem?.refreshInteractiveViewportDomain();
    this.shadingModeCoordinator?.rebindViewportUi();
    this.attachCadRulers();
    this.watchResize();
    this.resizeAll();
  }

  /**
   * Finds an interactive viewport under a client point for tool/gizmo probes.
   * Client coordinates are window-local; when ownerDocument is set only panes
   * in that document are considered.
   *
   * @param clientX Pointer client X.
   * @param clientY Pointer client Y.
   * @param ownerDocument Optional document that owns the client coordinates.
   * @returns Viewport, or null.
   */
  private findInteractiveViewportAtClientPointForTools(
    clientX: number,
    clientY: number,
    ownerDocument: Document | null = null,
  ):
    import('@/viewports/core/viewport_3d.js').Viewport3D | import('@/viewports/core/viewport_2d.js').Viewport2D | null {
    const hit = findPickSurfaceAtClientPoint(
      this.getAllInteractiveViewports(),
      (viewport) => viewport.getContentElement(),
      clientX,
      clientY,
      ownerDocument,
    );
    if (!hit) {
      return null;
    }
    return hit as
      import('@/viewports/core/viewport_3d.js').Viewport3D | import('@/viewports/core/viewport_2d.js').Viewport2D;
  }

  /** Creates viewports, sync manager, and shared scene objects. */
  protected assignViewportsFromBootstrap(): void {
    this.sharedWorldScene = new SharedWorldScene();
    this.sharedSurface = new SharedWebGLSurface(this.viewportArea);
    this.multiViewComposer = new MultiViewComposer(this.sharedSurface);
    this.sceneBootstrap = new ViewportSceneBootstrap();
    const bootstrapped = this.sceneBootstrap.createViewports(
      this.viewports,
      this.inputManager,
      this.sharedWorldScene,
      this.sharedSurface,
    );
    this.viewportRegistry = bootstrapped.registry;
    this.refreshNamedViewportFields();
    this.viewportSyncManager = new ManagerViewportSync(
      this.viewport2DTop,
      this.viewport2DFront,
      this.viewport2DSide,
      this.viewport3D,
    );
    this.sceneBootstrap.addSharedObjects(
      this.worldObject,
      bootstrapped,
      this.sharedWorldScene,
      this.viewportSyncManager,
      this.transformGizmo,
    );
    this.attachCadRulers();
    this.bindDetachedViewportRenderSource();
  }

  /**
   * Points detached multi-monitor windows at the shared scene, world root, and
   * optional seed camera so each popup can allocate its own interactive
   * renderer.
   */
  protected bindDetachedViewportRenderSource(): void {
    attachDetachedRenderSource(this.getDetachedViewportHost());
  }

  /**
   * Wires selection, gizmo, transform, clip, face, and fit hooks on a detached
   * pane so it behaves like an in-window viewport.
   *
   * @param viewport Newly created or kind-switched detached viewport.
   */
  protected wireDetachedViewport(viewport: ViewportEditor): void {
    attachDetachedViewport(this.getDetachedViewportHost(), viewport);
    this.toolEditorSystem?.refreshInteractiveViewportDomain();
    this.toolsPaletteController?.attachPane(viewport.getContainer());
    this.playerSystem?.refreshViewportChrome();
  }

  /**
   * Handles teardown notification for a disposed detached viewport instance.
   *
   * @param _viewport Viewport that is no longer live.
   */
  protected onDetachedViewportDisposed(_viewport: ViewportEditor): void {
    handleDetachedViewportDisposed(this.getDetachedViewportHost());
    this.toolEditorSystem?.refreshInteractiveViewportDomain();
    this.playerSystem?.refreshViewportChrome();
  }

  /**
   * Applies screen-space bounds grip sizing for a detached pane pass.
   *
   * @param viewport Detached viewport being prepared.
   */
  protected prepareDetachedGizmoBoundsScreenSpace(viewport: ViewportEditor): void {
    const group = viewport.getGizmoGroup();
    if (!group) return;
    const camera = viewport.getCamera();
    const content = viewport.getContentElement();
    const height = Math.max(1, content.clientHeight || content.offsetHeight || 512);
    const viewPlane = getCadViewPlaneForKind(viewport.getViewportKind());
    this.transformGizmo.prepareTransformCloneForCamera(group, camera);
    this.transformGizmo.prepareBoundsCloneForCamera(group, camera, viewPlane, height);
  }

  /**
   * Builds the detached-viewport host bag for multi-monitor wiring.
   *
   * @returns Detached viewport host.
   */
  protected getDetachedViewportHost() {
    return buildDetachedViewportHost(this.toLayoutCoreHostSource());
  }

  /**
   * Returns main-window viewports plus any open detached panes.
   *
   * @returns Combined live viewport list.
   */
  protected getAllInteractiveViewports(): ViewportEditor[] {
    return [...this.getAllLiveViewports(), ...this.detachedViewportWindow.getViewports()];
  }

  /**
   * Assigns named viewport fields (top, front, side, perspective) from the
   * registry when those kinds are present.
   */
  protected refreshNamedViewportFields(): void {
    const named = resolveNamedViewportFields(this.viewportRegistry.getAllViewports());
    this.viewport2DTop = named.viewport2DTop;
    this.viewport2DFront = named.viewport2DFront;
    this.viewport2DSide = named.viewport2DSide;
    this.viewport3D = named.viewport3D;
    this.playerSystem?.refreshViewportChrome();
  }

  /**
   * Returns a preferred perspective viewport, or any live viewport camera host.
   *
   * @returns Primary Viewport3D when available.
   */
  protected getPrimaryPerspectiveViewport(): Viewport3D | null {
    return findPrimaryPerspectiveViewport(this.getAllLiveViewports());
  }

  /**
   * Returns live viewports currently considered active for render and input, in
   * multi-view draw order (orthographic first, then perspective).
   *
   * @returns Active editor viewports.
   */
  protected getActiveViewports(): readonly ViewportEditor[] {
    return this.viewportRegistry.getActiveViewports();
  }

  /**
   * Returns every live viewport instance regardless of active flag.
   *
   * @returns All viewport instances.
   */
  protected getAllLiveViewports(): ViewportEditor[] {
    return this.viewportRegistry.getAllViewports();
  }

  /**
   * Returns a primary scene for tools that need a single scene root.
   *
   * @returns Host scene when available, otherwise the first live scene.
   */
  protected getPrimaryScene(): THREE.Scene {
    return this.sharedWorldScene.getScene();
  }

  /** Rebuilds CAD size dimensions for the current selection (or clears them). */
  protected refreshCadRulersFromSelection(): void {
    rebuildCadRulersFromSelection(this.getCadRulerHost());
  }

  /** Attaches CAD ruler overlays to every interactive viewport. */
  protected attachCadRulers(): void {
    reattachCadRulersToViewports(
      this.getCadRulerHost(),
      this.sharedWorldScene.getScene(),
      this.getAllInteractiveViewports(),
    );
  }

  /** Wires specialized handlers after viewports and shell exist. */
  protected wireHandlersAndCoordinators(): void {
    this.createSelectionAndPrimitiveHandlers();
    this.createActionHandlers();
    this.refreshOutliner();
    this.wireSelectionSystem();
    this.setupTransformSystem();
    this.ensureSettingsSystem();
    this.setupKeyboardShortcuts();
    this.sceneIOHandler = new HandlerSceneIo();
    this.wireSceneFileThumbnail();
    this.setupCameraAndShadingCoordinators();
    this.setupFaceModeCoordinator();
    this.setupUvEditor();
    this.setupTextureBrowser();
    this.setupToolsPaletteAndClip();
    this.setupSolidModelPanel();
    this.setupPlayerSystem();
    this.setupAiBridge();
    this.setupVrSystem();
    this.setupSnapSettingsController();
    this.installToolEditorFocusSystem();
  }

  /**
   * Registers floating tool windows and installs capture-phase focus routing
   * (Shape Editor active event receiver + busy exclusivity for GUI).
   */
  /** Takes a level thumbnail on every save from the shared canvas and renderer. */
  private wireSceneFileThumbnail(): void {
    const taker = new OffscreenCaptureThumbnailTaker({
      canvas: () => this.sharedSurface.getCanvas(),
      viewports: () => this.getActiveViewports(),
      afterRender: (run) => this.renderLoop.afterRenderOnce(run),
      isPaused: () => this.renderLoop.getIsExternallyDriven(),
      renderer: () => this.sharedSurface.getRenderer(),
      scene: () => this.sharedWorldScene.getScene(),
      world: () => this.worldObject,
    });
    this.sceneIOHandler.setThumbnailCapture(() => taker.take());
  }

  protected installToolEditorFocusSystem(): void {
    if (!this.toolEditorSystem) {
      return;
    }

    this.registerToolEditorGuiSurface(this.uvEditor, 'uv_editor');
    this.registerToolEditorGuiSurface(this.textureBrowser, 'texture_browser');
    this.registerToolEditorGuiSurface(this.solidModelPanel, 'solid_model_panel');
    this.registerToolEditorGuiSurface(this.aiCaptureDebugPanel, 'ai_capture_debug_panel');
    this.toolEditorSystem.installFocusPointerRouter(this.toolbarContainer);
  }

  /**
   * Registers a floating panel root with the tool focus manager.
   *
   * @param panel Panel exposing a root element, or null when not built.
   * @param surfaceId Stable surface id for the focus registry.
   */
  protected registerToolEditorGuiSurface(
    panel:
      | {
          getRootElement(): HTMLElement;
          getInteractionRootElement?: () => HTMLElement;
        }
      | null
      | undefined,
    surfaceId: string,
  ): void {
    if (!panel || !this.toolEditorSystem) {
      return;
    }
    const interactionRoot =
      typeof panel.getInteractionRootElement === 'function'
        ? panel.getInteractionRootElement()
        : panel.getRootElement();
    this.toolEditorSystem.registerGuiSurface(interactionRoot, surfaceId);
  }

  /** Creates selection visuals and primitive creation wiring. */
  protected createSelectionAndPrimitiveHandlers(): void {
    this.selectionVisualController = new ControllerSelectionVisual(this.selectionManager, this.viewportSyncManager);
    this.primitiveCreationHandler = new HandlerPrimitiveCreation(
      this.primitiveTool,
      this.worldObject,
      this.commandStack,
      this.selectionManager,
    );
    this.primitiveCreationHandler.setOnPrimitiveCreated(() => this.onPrimitiveCreated());
    this.primitiveCreationHandler.setShowStatusMessage((message) => this.showStatusMessage(message));
    this.primitiveCreationHandler.setActiveCameraProvider(() => this.getActiveSpawnCamera());
    this.primitiveCreationHandler.setGridIntervalProvider(() => this.gridSnap.getInterval());
    this.primitiveCreationHandler.setGridOriginProvider(() => this.gridSnap.getPlaneFrame().origin);
  }

  /**
   * Returns the last real-input viewport camera for object spawn placement.
   *
   * @returns Last live input target, defaulting to the main perspective camera.
   */
  protected getActiveSpawnCamera(): THREE.Camera {
    const viewport = resolveViewportCreationTarget(
      this.getAllInteractiveViewports(),
      audioViewportFocus.getLastViewport(),
    );
    if (viewport) return viewport.getCamera();
    return (
      this.getActiveViewports()[0]?.getCamera() ??
      this.viewport3D?.getCamera() ??
      this.getAllLiveViewports()[0]!.getCamera()
    );
  }

  /** Creates object, CSG, and alignment action handlers. */
  protected createActionHandlers(): void {
    const handlers = createWiredActionHandlers(
      this.worldObject,
      this.commandStack,
      this.selectionManager,
      this.gridSnap,
      {
        syncViewports: () => this.refreshAfterWorldMutation(),
        afterTransformCommit: (objects) => this.refreshVisualsAfterTransformCommit(objects),
        refreshOutliner: () => this.refreshOutliner(),
        mirrorExpandState: (sourceRoot, cloneRoot) =>
          this.outlinerPanel.copyExpandStateFromSource(sourceRoot, cloneRoot),
        showStatusMessage: (message) => this.showStatusMessage(message),
        onAxisRestrictionChanged: (axis) => this.onAxisRestrictionChanged(axis),
        statusBar: this.statusBar,
      },
    );
    this.objectActionHandler = handlers.objectActionHandler;
    this.csgActionHandler = handlers.csgActionHandler;
    this.alignmentHandler = handlers.alignmentHandler;
  }

  /** Creates camera fit and shading coordinators and binds their controls. */
  protected setupCameraAndShadingCoordinators(): void {
    const setup = createCameraAndShadingCoordinators({
      selectionManager: this.selectionManager,
      statusBar: this.statusBar,
      keyboardShortcutHandler: this.keyboardShortcutHandler,
      getViewports: () => this.getAllLiveViewports(),
      getViewportElements: () => this.viewportRegistry.getContainers(),
      selectionVisualController: this.selectionVisualController,
      getDetachedViewports: () => this.detachedViewportWindow.getViewports(),
    });
    this.cameraFitCoordinator = setup.cameraFitCoordinator;
    this.shadingModeCoordinator = setup.shadingModeCoordinator;
    this.setupViewportMaximizeControls();
    this.setupViewportTypeMenus();
  }

  /** Wires maximize/restore actions on all viewport overlay toolbars. */
  protected setupViewportMaximizeControls(): void {
    wireViewportMaximizeControls(this.getViewportChromeHost());
  }

  /**
   * Syncs registry active flags from classic grid slot names (top/front/side/
   * perspective).
   *
   * @param slots Visible slot names from the pane layout.
   */
  protected syncActivePanesFromSlots(slots: readonly string[]): void {
    applyActivePanesFromSlots(this.getViewportChromeHost(), slots);
  }

  /** Wires the viewport kind dropdown on every live toolbar. */
  protected setupViewportTypeMenus(): void {
    wireViewportTypeMenus(this.getViewportChromeHost());
  }

  /**
   * Binds the clip-plane pointer callback on one viewport when the tool exists.
   *
   * @param viewport Viewport to wire.
   */
  protected wireClipCallbackOnViewport(viewport: ViewportEditor): void {
    bindClipCallbackOnViewport(this.getViewportChromeHost(), viewport);
  }

  /**
   * Builds the chrome host bag for maximize, type menu, and clip wiring.
   *
   * @returns Viewport chrome host.
   */
  protected getViewportChromeHost() {
    return buildViewportChromeHost(this.toLayoutCoreHostSource());
  }

  /**
   * Builds the CAD ruler host bag for selection and transform feedback.
   *
   * @returns CAD ruler host.
   */
  protected getCadRulerHost() {
    return buildCadRulerHost(this.toLayoutCoreHostSource());
  }

  /**
   * Adapts this layout core instance into the host-builder field source.
   *
   * @returns Layout core host source.
   */
  private toLayoutCoreHostSource(): LayoutCoreHostSource {
    return {
      toolbarContainer: this.toolbarContainer,
      viewportArea: this.viewportArea,
      viewportPaneGrid: this.viewportPaneGrid,
      workspaceStore: this.workspaceStore,
      workspaceController: this.workspaceController,
      workspaceSwitcherBar: this.workspaceSwitcherBar,
      areaLayoutInteraction: this.areaLayoutInteraction,
      viewportRegistry: this.viewportRegistry,
      viewportPaneLayout: this.viewportPaneLayout,
      detachedViewportWindow: this.detachedViewportWindow,
      sharedWorldScene: this.sharedWorldScene,
      worldObject: this.worldObject,
      transformGizmo: this.transformGizmo,
      viewportSyncManager: this.viewportSyncManager,
      selectionVisualController: this.selectionVisualController,
      transformInteractionBridge: this.transformInteractionBridge,
      faceModeCoordinator: this.faceModeCoordinator,
      cameraFitCoordinator: this.cameraFitCoordinator,
      shadingModeCoordinator: this.shadingModeCoordinator,
      clipPlaneHandler: this.clipPlaneHandler,
      cadRulerSystem: this.cadRulerSystem,
      rulerBoundsBuilder: this.rulerBoundsBuilder,
      transformHandler: this.transformHandler,
      selectionManager: this.selectionManager,
      statusBar: this.statusBar,
      editorOverlayPolicy: this.editorOverlayPolicy,
      setWorkspaceController: (controller) => {
        this.workspaceController = controller;
      },
      setWorkspaceSwitcherBar: (bar) => {
        this.workspaceSwitcherBar = bar;
      },
      setAreaLayoutInteraction: (interaction) => {
        this.areaLayoutInteraction = interaction;
      },
      getViewportChromeHost: () => this.getViewportChromeHost(),
      resizeAll: () => this.resizeAll(),
      refreshNamedViewportFields: () => this.refreshNamedViewportFields(),
      rewireAfterAreaStructureChange: () => this.rewireAfterAreaStructureChange(),
      getPrimaryPerspectiveViewport: () => this.getPrimaryPerspectiveViewport(),
      wireClipCallbackOnViewport: (viewport) => this.wireClipCallbackOnViewport(viewport),
      updateGizmoVisibility: () => this.updateGizmoVisibility(),
      attachCadRulers: () => this.attachCadRulers(),
      showStatusMessage: (message) => this.showStatusMessage(message),
    };
  }

  /** Creates the face selection/extrusion coordinator. */
  protected setupFaceModeCoordinator(): void {
    this.faceModeCoordinator = createFaceModeCoordinator({
      getViewports: () => this.getAllInteractiveViewports(),
      getPrimaryScene: () => this.getPrimaryScene(),
      commandStack: this.commandStack,
      gridSnap: this.gridSnap,
      worldObject: this.worldObject,
      selectionManager: this.selectionManager,
      statusBar: this.statusBar,
      keyboardShortcutHandler: this.keyboardShortcutHandler,
      showStatusMessage: (message) => this.showStatusMessage(message),
      syncPrimitivesToViewports: () => this.syncPrimitivesToViewports(),
      updateShadingMeshes: () => this.shadingModeCoordinator.updateShadingMeshes(),
      refreshOutliner: () => this.refreshOutliner(),
      onSelectionModeUiChanged: () => {
        this.toolsPaletteController?.onExternalSelectionModeChanged(this.faceModeCoordinator.getSelectionMode());
        this.updateGizmoVisibility();
        this.updateGizmoPivot();
      },
    });
    this.faceModeCoordinator
      .getFaceExtrusionController()
      .setFaceSelectionAdmission(faceSelectionClaimAdmission(this.selectionManager));
    this.wireOutlinerFaceModeSelection();
    this.wireEditModeOutlinerAndDeleteGuards();
  }

  /**
   * Routes outliner hierarchy picks into face selection while face mode is
   * active so Shift/Ctrl match viewport face paint and object selection stays
   * empty.
   */
  private wireOutlinerFaceModeSelection(): void {
    this.outlinerPanel.setFaceModeSelectionHandler((hierarchyObject, isShiftPressed, isCtrlPressed) =>
      this.faceModeCoordinator.applyOutlinerHierarchyFaceSelection(hierarchyObject, isShiftPressed, isCtrlPressed),
    );
  }

  /**
   * Installs the central object-selection lock for Edit Mode (all selection
   * mutators refuse) and delete protection for domain objects.
   */
  private wireEditModeOutlinerAndDeleteGuards(): void {
    this.selectionManager.setSelectionChangeLockGuard(
      () => this.editModeCoordinator?.isObjectSelectionChangeBlocked() === true,
      () => this.showStatusMessage('Cannot change object selection while in Edit Mode'),
    );
    this.objectActionHandler.setDeleteProtectionGuard(
      (object) => this.editModeCoordinator?.isObjectDeleteProtected(object) === true,
    );
  }

  /** Creates per-viewport tool chrome, clip plane tool, and related wiring. */
  protected setupToolsPaletteAndClip(): void {
    this.editModeCoordinator = new CoordinatorEditMode({
      getPrimaryScene: () => this.getPrimaryScene(),
      getSelectedObjects: () => this.selectionManager.getAllSelectedObjectsAsArray(),
      getViewports: () => this.getAllInteractiveViewports(),
      showStatusMessage: (message) => this.showStatusMessage(message),
      getCommandStack: () => this.commandStack,
    });
    this.editorOrientationCoordinator = new CoordinatorEditorOrientation({
      getViewports: () => this.getAllLiveViewports(),
      showStatusMessage: (message) => this.showStatusMessage(message),
    });
    this.editorOrientationCoordinator.bindViewports();
    this.bindGridSnapToGridOrientation();
    this.snapDragController = new SnapDragController(
      this.snapPolicy,
      this.gridSnap,
      () => this.worldObject,
      () => this.getPrimaryScene(),
    );
    this.transformHandler.setSnapDrag(this.snapDragController);
    this.componentTransformHandler.setSnapDrag(this.snapDragController);
    this.gridOrientationHandler = new HandlerGridOrientation({
      worldObject: this.worldObject,
      orientationCoordinator: this.editorOrientationCoordinator,
      getViewports: () => this.getAllInteractiveViewports(),
      getPrimaryScene: () => this.getPrimaryScene(),
      showStatusMessage: (message) => this.showStatusMessage(message),
      onPickModeChanged: (mode) => this.toolsPaletteController?.setActiveGridPickMode(mode),
      isShiftPressed: () => this.toolEditorSystem?.editorWindow.getServices()?.isShiftPressed() === true,
    });
    const result = createToolsPaletteAndClip({
      worldObject: this.worldObject,
      commandStack: this.commandStack,
      selectionManager: this.selectionManager,
      gridSnap: this.gridSnap,
      clipPlaneTool: this.clipPlaneTool,
      faceModeCoordinator: this.faceModeCoordinator,
      toolbarContainer: this.toolbarContainer,
      getViewports: () => this.getAllInteractiveViewports(),
      keyboardShortcutHandler: this.keyboardShortcutHandler,
      showStatusMessage: (message) => this.showStatusMessage(message),
      syncPrimitivesToViewports: () => this.syncPrimitivesToViewports(),
      refreshOutliner: () => this.refreshOutliner(),
      updateShadingMeshes: () => this.shadingModeCoordinator.updateShadingMeshes(),
      onToolStateChanged: () => this.onClipToolStateChanged(),
      onClipCancel: () => this.onClipCancel(),
      onTransformMode: (mode) => this.onTransformMode(mode),
      onOpenUvEditor: () => this.onToggleUvEditor(),
      editorOverlayPolicy: this.editorOverlayPolicy,
      modalToolSessionRegistry: this.modalToolSessionRegistry,
      isEditorToolBusy: () => this.toolEditorSystem?.isActiveEventReceiverBusy() === true,
      switchToClipTool: () => this.toolEditorSystem?.switchToClipTool() === true,
      switchToObjectSelect: () => {
        this.toolEditorSystem?.switchToObjectSelect();
      },
      switchToFaceSelect: () => {
        this.toolEditorSystem?.switchToFaceSelect();
      },
      switchToEditSelect: () => {
        this.toolEditorSystem?.switchToEditSelect();
      },
      switchToGridTool: () => {
        this.toolEditorSystem?.switchToGridTool();
      },
      onGridReset: () => {
        this.gridOrientationHandler?.resetOrientation();
      },
      onGridAlignToFace: () => {
        this.toolEditorSystem?.switchToGridTool();
        this.toolEditorSystem?.editorWindow.getServices()?.pinExclusiveViewport();
        this.gridOrientationHandler?.armAlignPick();
      },
      onGridAlignAxis: (axis) => {
        this.toolEditorSystem?.switchToGridTool();
        this.toolEditorSystem?.editorWindow.getServices()?.pinExclusiveViewport();
        this.gridOrientationHandler?.armEdgeAlignPick(axis);
      },
      onGridOriginVertex: () => {
        this.toolEditorSystem?.switchToGridTool();
        this.toolEditorSystem?.editorWindow.getServices()?.pinExclusiveViewport();
        this.gridOrientationHandler?.armOriginVertexPick();
      },
      onCameraReset: () => {
        this.gridOrientationHandler?.resetCameraOrientation();
      },
      onCameraAlignToFace: () => {
        this.toolEditorSystem?.switchToGridTool();
        this.toolEditorSystem?.editorWindow.getServices()?.pinExclusiveViewport();
        this.gridOrientationHandler?.armCameraAlignPick();
      },
      onFaceAlign: () => {
        this.toolEditorSystem?.editorWindow.useTool(new ToolFaceAlign());
      },
      onHingeAlign: () => {
        this.toolEditorSystem?.editorWindow.useTool(new ToolHingeAlign());
      },
      onFaceSeat: () => {
        this.toolEditorSystem?.editorWindow.useTool(new ToolFaceSeat());
      },
      onAlignToOrigin: () => {
        this.alignmentHandler.onAlignToOrigin();
      },
      onAlignToGridCenter: () => {
        this.alignmentHandler.onAlignToGridCenter();
      },
      onAlignToObject: () => {
        this.alignmentHandler.onAlignToObject();
      },
      onPrimaryToolChanged: () => {
        this.updateGizmoVisibility();
        this.updateGizmoPivot();
      },
      registerClipTool: (placement, handler) => {
        this.toolEditorSystem?.registerClipTool(placement, handler);
      },
      onEnterEditMode: () => this.editModeCoordinator?.enterFromObjectSelection() === true,
      onExitEditMode: () => {
        this.editModeCoordinator?.exitToObjectMode();
      },
      onComponentMode: (mode: EditorComponentMode) => {
        this.editModeCoordinator?.setComponentMode(mode);
      },
      onEditModePresentationChanged: () => {
        if (this.isEditModeActive()) {
          this.applyEditModeDefaultNoTransformWidget();
          this.editModeCoordinator?.suppressObjectModeWireframes();
          this.transformInteractionBridge?.clearBoundsHover();
          this.transformHandler?.clearBoundsHover();
        }
        this.updateGizmoVisibility();
        this.updateTransformButtons();
        this.refreshCadRulersFromSelection();
        this.selectionVisualController?.setObjectSelectionChromeEnabled(!this.isEditModeActive());
      },
      onApplyObjectTransform: (kind) => this.applyObjectTransformsFromChrome(kind),
      onConvexHull: () => this.hullBrushesFromChrome(),
      onEditKnife: () => this.toolEditorSystem?.editorWindow.useSingleUseEditKnifeTool(),
      onEditLoopCut: () => this.toolEditorSystem?.editorWindow.useSingleUseEditLoopCutTool(),
      onEditMerge: (mode) => {
        this.editModeCoordinator?.mergeSelection(mode);
      },
      onEditAlign: (request) => {
        if (this.editModeCoordinator?.alignSelection(request, this.gridSnap)) this.updateGizmoPivot();
      },
      onEditDissolve: () => {
        this.editModeCoordinator?.dissolveSelection();
      },
      onEditDelete: () => {
        this.editModeCoordinator?.deleteSelection();
      },
      onEditMeshTool: (command) => this.toolEditorSystem?.editorWindow.useEditMeshTool(command),
      onEditSelect: (operation) => {
        this.editModeCoordinator?.selectComponents(operation);
      },
    });
    this.clipPlaneHandler = result.clipPlaneHandler;
    this.toolsPaletteController = result.toolsPaletteController;
    this.toolsPaletteController.setModeLabelListener((label) => this.statusBar?.setTransformMode(label));
    this.keyboardShortcutHandler.setOnComponentMode(
      (mode) => {
        this.toolsPaletteController?.setComponentMode(mode);
      },
      () => this.isEditModeActive(),
    );
    this.keyboardShortcutHandler.setOnDeleteEditComponents(() => this.editModeCoordinator?.deleteSelection());
    this.renderLoop.setClipPlaneHandler(result.clipPlaneHandler);
    this.renderLoop.setEditorOrientationCoordinator(this.editorOrientationCoordinator);
    this.renderLoop.setGridOrientationHandler(this.gridOrientationHandler);
    this.editorOverlayPolicy.addChangeListener(() => {
      this.refreshCadRulersFromSelection();
      this.updateGizmoVisibility();
    });
    refreshViewportToolChrome(this.toolsPaletteController, () => this.getAllInteractiveViewports());
  }

  /** Keeps translation snap aligned with the visual grid orientation. */
  private bindGridSnapToGridOrientation(): void {
    const coordinator = this.editorOrientationCoordinator;
    if (!coordinator) {
      return;
    }
    const gridOrientation = coordinator.getGridOrientation();
    this.pushGridOrientationIntoSnap(gridOrientation);
    gridOrientation.subscribe(() => {
      this.pushGridOrientationIntoSnap(gridOrientation);
    });
  }

  /**
   * Copies the grid plane and rotation onto snap, then refreshes gizmo
   * orientation.
   *
   * @param gridOrientation Live grid orientation store.
   */
  private pushGridOrientationIntoSnap(gridOrientation: EditorOrientation): void {
    this.gridSnap.setPlaneFrame(gridOrientation.getPlaneFrame());
    this.gridSnap.setWorkspaceBasisQuaternion(gridOrientation.getQuaternion());
    this.syncProjectedGridToSnapAndOrientation();
    this.updateGizmoPivot();
  }

  /**
   * Pushes the active snap interval and grid orientation into the projected
   * surface grid material.
   */
  private syncProjectedGridToSnapAndOrientation(): void {
    ManagerProjectedGrid.setCellSize(this.gridSnap.getInterval());
    const orientation = this.editorOrientationCoordinator?.getGridOrientation();
    if (orientation) {
      ManagerProjectedGrid.setPlaneFrame(orientation.getPlaneFrame());
    }
  }

  /** Cancels the clip tool and returns to object select in tool chrome. */
  protected onClipCancel(): void {
    cancelClipToolSelection(this.clipPlaneHandler, this.toolsPaletteController);
  }

  /** Refreshes tool chrome and hides transform gizmos while clipping. */
  protected onClipToolStateChanged(): void {
    this.toolsPaletteController?.refreshPaletteContext();
    this.updateGizmoVisibility();
  }

  /**
   * Shows or hides transform/bounds gizmos based on opt-in policy and
   * selection. Face mode never shows object gizmos (in a room, picked faces
   * also select their objects to hold the locks).
   */
  protected updateGizmoVisibility(): void {
    if (this.componentTransformHandler?.isDragging() || this.transformHandler.isSingleUseDrag()) {
      this.transformGizmo.setVisible(false);
      return;
    }
    if (
      !this.editorOverlayPolicy.isAllowed(EditorOverlayId.TRANSFORM_GIZMOS) ||
      this.editorOverlayPolicy.isAllowed(EditorOverlayId.GENERATOR_EDITING)
    ) {
      this.transformGizmo.setVisible(false);
      return;
    }
    if (this.isEditModeActive()) {
      const componentCount = this.editModeCoordinator?.getComponentSelectionCount() ?? 0;
      const mode = this.transformGizmo.getMode();
      const widgetsEnabled =
        mode === TransformMode.TRANSLATE || mode === TransformMode.ROTATE || mode === TransformMode.SCALE;
      this.transformGizmo.setVisible(componentCount > 0 && widgetsEnabled);
      return;
    }
    const selected = this.isFaceSelectionModeActive() ? [] : this.selectionManager.getAllSelectedObjectsAsArray();
    const unlockedSelected = filterUnlockedObjects(selected);
    this.transformGizmo.setVisible(unlockedSelected.length > 0);
  }

  /**
   * Clears permanent transform widgets when entering Edit Mode (Bounds
   * sentinel, no T/R/S toolbar highlight). G/R/S single-use tools still work.
   */
  protected applyEditModeDefaultNoTransformWidget(): void {
    this.transformGizmo.setMode(TransformMode.BOUNDS);
    this.toolsPaletteController?.setActiveTransformMode(TransformMode.BOUNDS);
  }

  /**
   * Tells whether closing or reloading the page asks first even without unsaved
   * changes (a stray Ctrl+W, which the browser keeps, would end it).
   *
   * @returns True in play mode.
   */
  protected unloadGuarded(): boolean {
    return this.playerSystem?.getIsPlaying() === true;
  }

  /**
   * Returns whether Edit Mode is active.
   *
   * @returns True while component editing is live.
   */
  protected isEditModeActive(): boolean {
    return this.editModeCoordinator?.isActive() === true;
  }

  /**
   * Runs Object → Apply from Edit Mode chrome and refreshes domain
   * presentation.
   *
   * @param kind Apply kind.
   */
  protected applyObjectTransformsFromChrome(kind: ObjectApplyTransformKind): void {
    const handler = new HandlerObjectApplyTransform({
      commandStack: this.commandStack,
      getSelectedObjects: () => this.selectionManager.getAllSelectedObjectsAsArray(),
      getEditDomainTargets: () =>
        this.editModeCoordinator?.isActive() ? this.editModeCoordinator.getSession().getDomain() : null,
      showStatusMessage: (message) => this.showStatusMessage(message),
      onAfterApply: (objects) => {
        this.selectionVisualController?.rebuildHighlightGeometries();
        this.selectionVisualController?.refreshFromSelection();
        this.refreshVisualsAfterTransformCommit(objects);
        this.editModeCoordinator?.refreshDomainGeometryPresentation();
        this.updateGizmoVisibility();
        this.updateGizmoPivot();
      },
    });
    handler.apply(kind);
  }

  /** Builds a convex brush around the selected brushes and selects it. */
  protected hullBrushesFromChrome(): void {
    const handler = new HandlerSolidBrushHull({
      commandStack: this.commandStack,
      getSelectedObjects: () => this.selectionManager.getAllSelectedObjectsAsArray(),
      getLastSelectedObject: () => this.selectionManager.getLastSelectedObject(),
      showStatusMessage: (message) => this.showStatusMessage(message),
    });
    const created = handler.run();
    const mesh = created?.mesh;
    if (!mesh) return;
    hullBrushSelectionFinish(this.selectionManager, mesh, () => this.refreshAfterWorldMutation());
  }

  /**
   * Cancels single-use tools first (Shape Editor Escape), then clears selection
   * and returns to object select.
   */
  protected onEscapeCancel(): void {
    if (this.toolEditorSystem?.cancelActiveSingleUseTool()) {
      this.statusBar?.setLastAction('Tool cancelled');
      return;
    }
    this.clipPlaneHandler?.cancel();
    this.toolsPaletteController?.selectTool(EditorToolId.OBJECT);
    this.faceModeCoordinator?.getFaceExtrusionController().clearFaceSelection();
    this.selectionManager.clearSelection();
    this.statusBar?.setLastAction('Selection cleared');
  }

  /** Creates the solid model floating panel and controller. */
  protected setupSolidModelPanel(): void {
    const setup = setupSolidModelLayout({
      worldObject: this.worldObject,
      commandStack: this.commandStack,
      selectionManager: this.selectionManager,
      propertiesPanel: this.propertiesPanel,
      toolbarContainer: this.toolbarContainer,
      solidPanelAnchor: this.viewports[3]!,
      viewport3D: this.viewport3D,
      gridSnap: this.gridSnap,
      textureLock: this.textureLock,
      refreshAfterWorldMutation: () => this.refreshAfterWorldMutation(),
      refreshOutliner: () => this.refreshOutliner(),
      revealOutlinerObject: (object) => this.outlinerPanel.revealObject(object),
      showStatusMessage: (message) => this.showStatusMessage(message),
    });
    this.solidModelPanel = setup.solidModelPanel;
    this.solidModelController = setup.solidModelController;
    this.solidModelController.setTransformModeProvider(() => this.transformHandler.getMode());
    this.solidModelController.setActiveCameraProvider(() => this.getActiveSpawnCamera());
    this.solidModelController.setGridSnapProvider(() => this.gridSnap);
    this.solidModelController.setGridOrientationProvider(
      () => this.editorOrientationCoordinator?.getGridOrientation() ?? null,
    );
    this.solidModelController.adoptFirstSolidModelInWorld();
    this.objectActionHandler.setActiveModelProvider(() => this.solidModelController?.getActiveModel() ?? null);
  }

  /** Creates the self-contained play-mode player system. */
  protected setupPlayerSystem(): void {
    this.playerSystem = setupPlayerLayout({
      worldRoot: this.worldObject,
      inputManager: this.inputManager,
      getEditorWindow: () => this.toolEditorSystem?.editorWindow ?? null,
      getPerspectiveViewports: () => this.collectPerspectiveViewports(),
      getInteractiveViewports: () => this.getAllInteractiveViewports(),
      showStatusMessage: (message) => this.showStatusMessage(message),
      helperAdd: (object) => this.sharedWorldScene.addHelper(object),
      helperRemove: (object) => this.sharedWorldScene.removeHelper(object),
      onPlayModeChanged: (isPlaying) => {
        applyPlayModeEditorChrome(isPlaying, {
          editorOverlayPolicy: this.editorOverlayPolicy,
          selectionVisualController: this.selectionVisualController,
          toolsPaletteController: this.toolsPaletteController ?? undefined,
          isEditModeActive: () => this.isEditModeActive(),
          refreshOverlays: () => {
            this.refreshCadRulersFromSelection();
            this.updateGizmoVisibility();
            this.updateGizmoPivot();
          },
        });
      },
    });
  }

  /** Creates the VR mode and its Debug Menu tab. */
  protected setupVrSystem(): void {
    this.setupAiCaptureDebugPanel();
    this.vrSystem = setupLayoutVr(
      {
        targetWindow: window,
        renderer: () => this.sharedSurface.getRenderer(),
        scene: () => this.sharedWorldScene.getScene(),
        helperAdd: (object) => this.sharedWorldScene.addHelper(object),
        helperRemove: (object) => this.sharedWorldScene.removeHelper(object),
        frameLoop: this.renderLoop,
        playerSystem: () => this.playerSystem,
        perspectiveViewport: () => this.getPrimaryPerspectiveViewport(),
        editorWindow: () => this.toolEditorSystem?.editorWindow ?? null,
        showStatusMessage: (message) => this.showStatusMessage(message),
        toolbarClick: (title) => this.toolbar.clickButtonByTitle(title),
        toolbarIsOn: (title) => this.toolbar.isButtonActiveByTitle(title),
        editModeEnter: () => !this.isEditModeActive() && this.toolsPaletteController?.toggleInteractionMode(),
        componentModeSet: (mode) => this.toolsPaletteController?.setComponentMode(mode),
        brushOperationSet: (operation) => this.solidModelController?.setOperationOnSelection(operation),
        isEditorWorking: () => this.csgActionHandler?.isBooleanWorking() ?? false,
        selectionDescribe: () =>
          vrSelectionDescribe(this.selectionManager.getAllSelectedObjectsAsArray().map((object) => object.name)),
        widgetAt: vrPointerGizmoWidgetFinder(
          () => ({ gizmo: this.transformGizmo, raycaster: this.gizmoRaycaster }),
          () => this.getPrimaryPerspectiveViewport(),
        ),
        desktopOverlaysShow: (isShown) => this.cadRulerSystem.setSuspended(!isShown),
        liveCsgBudgetSet: (budgetMs) => this.solidModelController?.setLiveBudget(budgetMs),
        desktopModalCancel: () => this.vrDesktopModalCancel(),
        ...this.vrEditHost(),
      },
      this.aiCaptureDebugPanel,
    );
  }

  /**
   * Gives the VR workbench the editor's shortcuts, solid model shapes and
   * texture library.
   *
   * @returns Editing host for the bench.
   */
  protected vrEditHost(): VrWorkbenchEditHost {
    return {
      shortcutRun: (action) => this.keyboardShortcutHandler.runAction(action),
      brushAdd: (shape) => this.solidModelController?.addBrush(shape),
      generatorAdd: (kind) => this.solidModelController?.addGenerator(kind),
      textures: () =>
        this.textureBrowserController
          ?.getLibrary()
          .getEntries()
          .map((entry) => ({ id: entry.id, name: entry.displayName, previewUrl: entry.previewObjectUrl })) ?? [],
      textureApply: (id) => this.textureBrowserController?.selectTexture(id),
      textureCurrent: () => this.textureBrowserController?.getLibrary().getSelectedId() ?? '',
      colorApply: (colorHex) => this.vrColorApply(colorHex),
      colorCurrent: () => vrColorOf(this.selectionManager.getAllSelectedObjectsAsArray()),
      brushOrderSet: (end) =>
        this.solidModelController?.moveBrushesInOrder(this.selectionManager.getAllSelectedObjectsAsArray(), end),
      generatorBake: () => this.vrGeneratorBake(),
      invertedWorldIsOn: () => this.solidModelController?.isInvertedWorldForSelection() ?? false,
      invertedWorldSet: (inverted) => this.solidModelController?.setInvertedWorldForSelection(inverted),
      transformApply: (action) => this.vrTransformApply(action),
      modifierEdit: (edit) => this.vrModifierEdit(edit),
      modifierStack: () => {
        const target = vrModifierTarget(this.selectionManager.getAllSelectedObjectsAsArray());
        return target ? ModifierVolume.read(target) : null;
      },
      objectNameRead: () => {
        const objects = this.selectionManager.getAllSelectedObjectsAsArray();
        return objects.length === 1 ? (objects[0]?.name ?? null) : null;
      },
      objectRename: (name) => this.vrObjectRename(name),
      transformFieldRead: (field) => {
        const first = this.selectionManager.getFirstSelectedObject();
        return first ? vrTransformFieldRead(first, field) : null;
      },
      transformFieldSet: (field, value) => this.vrTransformFieldSet(field, value),
      snapSteps: () => ({
        move: this.gridSnap.getInterval(),
        rotate: this.gridSnap.getRotationSnapDegrees(),
        scale: this.gridSnap.getScaleSnapInterval(),
      }),
      overlayToggle: (overlay) => this.getPrimaryPerspectiveViewport()?.getViewportToolbar().overlayToggle(overlay),
      overlayIsOn: (overlay) =>
        this.getPrimaryPerspectiveViewport()?.getViewportToolbar().isOverlayActive(overlay) ?? false,
    };
  }

  /**
   * Applies a VR bench transform edit to the selection, with the inspector's
   * texture lock handling and scene refresh.
   *
   * @param action Edit.
   */
  protected vrTransformApply(action: VrTransformAction): void {
    const objects = filterUnlockedObjects(this.selectionManager.getAllSelectedObjectsAsArray());
    const command = vrTransformCommandBuild(objects, action);
    if (!command) return this.showStatusMessage('Select an object to transform');
    this.vrTransformCommit(objects, command, vrTransformIsScale(action));
  }

  /**
   * Writes one Inspector field from the VR number pad on every unlocked
   * selected object (one undo step), as the desktop field does.
   *
   * @param field Field.
   * @param value New value (degrees for rotation).
   */
  protected vrTransformFieldSet(field: VrTransformField, value: number): void {
    const objects = filterUnlockedObjects(this.selectionManager.getAllSelectedObjectsAsArray());
    if (objects.length === 0) return this.showStatusMessage('Select an unlocked object to edit');
    const command = vrTransformFieldCommandBuild(objects, field, value);
    if (!command) return;
    this.vrTransformCommit(objects, command, field.kind === 'scale');
  }

  /**
   * Pushes a VR transform edit with the Inspector's texture-lock handling and
   * refreshes the views and the gizmo.
   *
   * @param objects Edited objects.
   * @param command Undo step.
   * @param isScale True for scale edits.
   */
  private vrTransformCommit(objects: THREE.Object3D[], command: UndoCommand, isScale: boolean): void {
    const meshes = objects.filter((object): object is THREE.Mesh => object instanceof THREE.Mesh);
    if (isScale) this.textureLock.prepareContentMeshesForTextureOps(meshes);
    this.commandStack.push(command);
    this.textureLock.applyContentTransformPolicy(meshes, !isScale, isScale);
    this.refreshVisualsAfterTransformCommit(objects);
    this.updateGizmoPivot();
  }

  /**
   * Replaces the selected shape generators with the brushes they build, as the
   * inspector's Convert to Brush does (undo brings them back).
   */
  protected vrGeneratorBake(): void {
    const volumes = vrBakeableGenerators(this.selectionManager.getAllSelectedObjectsAsArray());
    if (volumes.length === 0) return this.showStatusMessage('Select a shape (generator) to convert');
    for (const volume of volumes) {
      this.commandStack.push(new CommandModifierVolumeBake(volume));
      modifierStackHelpersSync(volume, false);
    }
    this.selectionManager.pruneSelectionNotInScene(this.worldObject);
    this.refreshOutliner();
    this.refreshAfterWorldMutation();
    this.showStatusMessage(`Converted ${volumes.length} shape(s) to brushes`);
  }

  /**
   * Renames the only selected object from the VR keyboard, exactly as the
   * outliner's inline rename does (one undo step; an empty name or a locked
   * object changes nothing).
   *
   * @param name New name.
   */
  protected vrObjectRename(name: string): void {
    const objects = this.selectionManager.getAllSelectedObjectsAsArray();
    const object = objects.length === 1 ? objects[0] : undefined;
    if (!object) return;
    if (isObjectOrAncestorLocked(object)) return this.showStatusMessage(`${object.name} is locked`);
    applyOutlinerRename(this.commandStack, object, name, () => this.refreshOutliner());
    this.showStatusMessage(`Renamed to ${object.name}`);
  }

  /**
   * Edits the selected object's modifier stack from the VR bench (one undo
   * step), as the inspector's Add Modifier menu does.
   *
   * @param edit Stack edit.
   */
  protected vrModifierEdit(edit: VrModifierEdit): void {
    const target = vrModifierTarget(this.selectionManager.getAllSelectedObjectsAsArray());
    if (!target) return this.showStatusMessage('Select one brush, group or modifier volume');
    const command = vrModifierCommandBuild(target, edit);
    if (command) this.commandStack.push(command);
    if (command) this.refreshAfterWorldMutation();
    this.showStatusMessage(vrModifierEditStatus(edit, command !== null));
  }

  /**
   * Colors the selection's materials from the VR bench (one undo step).
   *
   * @param colorHex New color.
   */
  protected vrColorApply(colorHex: number): void {
    const command = vrColorCommandBuild(this.selectionManager.getAllSelectedObjectsAsArray(), colorHex);
    if (!command) return this.showStatusMessage('Select an object to color');
    this.commandStack.push(command);
    this.showStatusMessage('Colored the selection');
  }

  /**
   * Cancels a desktop tool caught mid-operation before VR takes the input: a
   * gizmo drag, or a single-use tool such as an extrude (as Esc would; the
   * selection stays).
   *
   * @returns True when something was cancelled.
   */
  protected vrDesktopModalCancel(): boolean {
    const system = this.toolEditorSystem;
    const services = system?.editorWindow.getServices();
    const isDragging = services?.isTransformDragActive() === true;
    if (isDragging) services?.cancelActiveTransformDrag();
    const isSingleUse = system?.cancelActiveSingleUseTool() === true;
    return isDragging || isSingleUse;
  }

  /**
   * Collects live perspective viewports including detached panes.
   *
   * @returns Perspective viewport list.
   */
  protected collectPerspectiveViewports(): Viewport3D[] {
    const result: Viewport3D[] = [];
    const viewports = this.getAllInteractiveViewports();
    for (let index = 0; index < viewports.length; index++) {
      const viewport = viewports[index];
      if (viewport instanceof Viewport3D) {
        result.push(viewport);
      }
    }
    return result;
  }

  /** Binds the EditorApi for MCP tool calls and creates the Debug Menu panel. */
  protected setupAiBridge(): void {
    setupLayoutAi({
      worldObject: this.worldObject,
      commandStack: this.commandStack,
      selectionManager: this.selectionManager,
      solidModelController: this.solidModelController,
      gridSnap: this.gridSnap,
      snapManager: this.snapManager,
      getUserSnapEnabled: () => this.userSnapEnabled,
      refreshAfterWorldMutation: () => this.refreshAfterWorldMutation(),
      refreshOutliner: () => this.refreshOutliner(),
      showStatusMessage: (message) => this.showStatusMessage(message),
      getScene: () => this.sharedWorldScene.getScene(),
      getRenderer: () => this.sharedSurface.getRenderer(),
    });
    this.setupAiCaptureDebugPanel();
  }

  /**
   * Creates the floating Debug Menu (view_capture images, image handles,
   * memory).
   */
  protected setupAiCaptureDebugPanel(): void {
    if (this.aiCaptureDebugPanel) {
      return;
    }
    this.aiCaptureDebugPanel = new PanelDebugMenu(this.toolbarContainer, this.resolveAiCaptureDebugAnchor());
    this.aiCaptureDebugPanel.setDefaultAnchorResolver(() => this.resolveAiCaptureDebugAnchor());
  }

  /**
   * Chooses a viewport pane as the default open position for the Debug Menu.
   *
   * @returns Anchor element or null.
   */
  protected resolveAiCaptureDebugAnchor(): HTMLElement | null {
    const perspective = this.getPrimaryPerspectiveViewport();
    if (perspective) {
      return perspective.getContainer();
    }
    const first = this.getAllLiveViewports()[0];
    return first ? first.getContainer() : null;
  }

  /** Toggles the floating Debug Menu. */
  protected onToggleAiCaptureDebugPanel(): void {
    if (!this.aiCaptureDebugPanel) {
      this.setupAiCaptureDebugPanel();
    }
    this.aiCaptureDebugPanel?.toggle();
    if (this.aiCaptureDebugPanel?.isOpen()) {
      this.aiCaptureDebugPanel.refresh();
      this.statusBar?.setLastAction('Debug Menu opened');
    }
  }

  /** Opens the MCP connection dialog from the main toolbar. */
  protected onOpenMcpDialog(): void {
    openLayoutMcpDialog(this.container, this.toolbar, this.statusBar, (message) => this.showStatusMessage(message));
  }

  /** Toggles editor audio feedback and updates the toolbar Audio button. */
  protected onToggleAudio(): void {
    audioContextHost.unlock();
    const enabled = audioSettings.toggle();
    this.toolbar.setButtonActiveByLabel('Audio', enabled);
    this.statusBar?.setLastAction(enabled ? 'Audio on' : 'Audio off');
  }

  /**
   * Queries desktop MCP host status and glows the toolbar MCP button when the
   * server is running.
   */
  protected async refreshMcpToolbarButton(): Promise<void> {
    await refreshLayoutMcpToolbarButton(this.toolbar);
  }

  /** Toggles the solid model floating panel. */
  protected onToggleSolidModelPanel(): void {
    toggleLayoutSolidModelPanel(this.solidModelController, this.solidModelPanel, this.statusBar);
  }

  /** Creates a solid model with a default box brush. */
  protected onAddSolidModel(): void {
    this.solidModelController?.createSolidModel();
  }

  /** Opens the About dialog, creating it on first use. */
  protected onOpenAboutDialog(): void {
    const wasMissing = this.aboutDialog === null;
    this.aboutDialog = openLayoutAboutDialog(this.container, this.aboutDialog, this.statusBar);
    if (wasMissing) {
      this.registerToolEditorGuiSurface(this.aboutDialog, 'about_dialog');
    }
  }

  /**
   * Opens another detached viewport window for multi-monitor use. Each open
   * allocates its own WebGL surface; closed popups release that budget.
   */
  protected onOpenDetachedViewport(): void {
    openLayoutDetachedViewport(
      () => this.bindDetachedViewportRenderSource(),
      this.detachedViewportWindow,
      (message) => this.showStatusMessage(message),
    );
  }

  /** Opens the project wiki in a separate browser tab. */
  protected onOpenDocumentation(): void {
    openLayoutDocumentation(this.statusBar);
  }

  /** Toggles the Settings dialog, creating store and dialog on first use. */
  protected onToggleSettingsDialog(): void {
    this.ensureSettingsSystem();
    this.ensureSettingsDialog();
    this.settingsDialog?.toggle();
    if (this.settingsDialog?.isOpen()) {
      this.statusBar?.setLastAction('Settings opened');
      return;
    }
    this.statusBar?.setLastAction('Settings closed');
  }

  /**
   * Ensures the settings store and applicator exist so preferences apply even
   * when the settings dialog has never been opened.
   */
  protected ensureSettingsSystem(): void {
    if (this.settingsStore) {
      return;
    }
    const parts = createLayoutSettingsSystem({
      getPerspectiveViewport: () => this.getPrimaryPerspectiveViewport(),
      getInteractiveViewports: () => this.getAllInteractiveViewports(),
      getRendererHost: () =>
        this.getPrimaryPerspectiveViewport() ??
        this.getAllLiveViewports()[0] ??
        this.getAllInteractiveViewports()[0] ??
        null,
      viewportPaneLayout: this.viewportPaneLayout,
      toolbar: this.toolbar,
      resizeAll: () => this.resizeAll(),
      onVisibleSlots: (slots) => this.syncActivePanesFromSlots(slots),
      onViewportPaneCount: (paneCount) => {
        this.workspaceController?.applyPaneCountMigration(paneCount);
        this.refreshWorkspaceSwitcher();
      },
    });
    this.settingsStore = parts.settingsStore;
    this.settingsApplicator = parts.settingsApplicator;
    this.settingsUnsubscribe = parts.settingsUnsubscribe;
  }

  /**
   * Creates the settings dialog on first open so no modal DOM exists at
   * startup.
   */
  protected ensureSettingsDialog(): void {
    if (this.settingsDialog) {
      return;
    }
    this.ensureSettingsSystem();
    const store = this.settingsStore;
    if (!store) {
      return;
    }
    this.settingsDialog = createLayoutSettingsDialog(this.container, store, () =>
      this.unsavedChangesUnloadGuard.allowNextUnload(),
    );
    this.registerSettingsDialogThemeRefresh(this.settingsDialog);
    this.registerToolEditorGuiSurface(this.settingsDialog, 'settings_dialog');
  }

  /**
   * Registers the settings dialog with the UI theme refresh registry.
   *
   * @param dialog Settings dialog instance.
   */
  protected registerSettingsDialogThemeRefresh(dialog: DialogSettings): void {
    onUiThemeChromeRefresh(() => dialog.refreshThemeChrome());
  }

  /**
   * Builds the host single-use align tools read from editor services.
   *
   * @returns Align host.
   */
  protected createSnapAlignHost(): SnapAlignHost {
    return {
      worldObject: this.worldObject,
      commandStack: this.commandStack,
      getViewports: () => this.getAllInteractiveViewports(),
      getPrimaryScene: () => this.getPrimaryScene(),
      getSelectedRoots: () => this.selectionManager.getAllSelectedObjectsAsArray(),
      claimRoots: (roots) => snapAlignClaimRoots(this.selectionManager, roots),
      showStatusMessage: (message) => this.showStatusMessage(message),
      notifySolidTransformsLive: (meshes) => {
        this.solidModelController?.onTransformsLive([...meshes]);
      },
      notifySolidTransformsCommitted: (meshes, textureLocks) => {
        this.refreshVisualsAfterTransformCommit(meshes, textureLocks);
      },
      basePolicy: this.snapPolicy,
      beginAlignChrome: (which) => {
        this.toolsPaletteController?.beginSnapAlignChrome(which);
      },
      endAlignChrome: () => {
        this.toolsPaletteController?.endSnapAlignChrome();
      },
    };
  }

  /** Creates and initializes the snap settings controller. */
  protected setupSnapSettingsController(): void {
    this.snapSettingsController = createLayoutSnapSettingsController({
      gridSnap: this.gridSnap,
      snapManager: this.snapManager,
      textureLock: this.textureLock,
      toolbar: this.toolbar,
      statusBar: this.statusBar,
      keyboardShortcutHandler: this.keyboardShortcutHandler,
      worldObject: this.worldObject,
      getViewports: () => this.getAllLiveViewports(),
      snapPolicy: this.snapPolicy,
      getUserSnapEnabled: () => this.userSnapEnabled,
      setUserSnapEnabled: (enabled) => {
        this.userSnapEnabled = enabled;
      },
    });
  }

  /** @returns Outliner action callback bundle for the shell builder. */
  protected abstract createOutlinerActions(): import('@/layout/shell/builder_editor_shell.js').EditorShellOutlinerActions;

  /** @returns Toolbar action callback bundle for the shell builder. */
  protected abstract createToolbarShellActionsBundle(): import('@/layout/shell/builder_editor_shell.js').EditorToolbarActions;

  /**
   * Places the screen overlays that follow the cameras (CAD ruler labels, tool
   * widgets) right before a window draws. Shared by the main window loop and
   * every detached window so overlays move in the same frame as the camera.
   */
  protected beforeFrameRender(): void {
    this.cadRulerSystem.refreshLabelProjection();
    this.toolEditorSystem?.editorWindow.onRepaint();
  }

  /** Binds the shared render loop to live viewports and coordinators. */
  protected abstract bindRenderLoop(): void;

  /** Creates ResizeObserver-based resize handling for workspace and panes. */
  protected abstract watchResize(): void;

  /** Syncs world selectables to viewports and refreshes selection visuals. */
  protected abstract syncPrimitivesToViewports(): void;

  /** Updates tool chrome transform highlights and status bar mode text. */
  protected abstract updateTransformButtons(): void;

  /** Refreshes the outliner panel from the live world hierarchy. */
  protected abstract refreshOutliner(): void;

  /** Wires selection state, outlines, and gizmo visibility across viewports. */
  protected abstract wireSelectionSystem(): void;

  /** Sets up the transform gizmo system and event wiring. */
  protected abstract setupTransformSystem(): void;

  /** Sets up keyboard shortcuts using the dedicated shortcut handler. */
  protected abstract setupKeyboardShortcuts(): void;

  /** Creates the floating UV editor panel and controller. */
  protected abstract setupUvEditor(): void;

  /** Creates the floating texture browser, library wiring, and assignment. */
  protected abstract setupTextureBrowser(): void;

  /** Handles post-primitive-creation synchronization and UI refresh. */
  protected abstract onPrimitiveCreated(): void;

  /** Full visual refresh after hierarchy/world mutations. */
  protected abstract refreshAfterWorldMutation(): void;

  /**
   * Pose-commit refresh (solid finalize once + overlays) after transform
   * writes.
   *
   * @param transformedObjects World objects whose local transforms changed.
   * @param textureLocks Lock flags for this commit. Omitted uses the active
   *   transform locks.
   */
  protected abstract refreshVisualsAfterTransformCommit(
    transformedObjects: readonly THREE.Object3D[],
    textureLocks?: TextureLockFlags,
  ): void;

  /** @param message Status bar message text. */
  protected abstract showStatusMessage(message: string): void;

  /** @param axis Active alignment axis restriction. */
  protected abstract onAxisRestrictionChanged(axis: AlignmentAxis): void;

  /** Resizes the shared surface and every active pane camera. */
  protected abstract resizeAll(): void;

  /** Updates the gizmo pivot to the selection center. */
  protected abstract updateGizmoPivot(): void;

  /** @param mode Transform mode to activate. */
  protected abstract onTransformMode(mode: TransformMode): void;

  /** Toggles the UV editor panel. */
  protected abstract onToggleUvEditor(): void;

  /** @returns True when face selection mode is active. */
  protected abstract isFaceSelectionModeActive(): boolean;

  /** @returns True when the clip plane tool is active. */
  protected abstract isClipPlaneToolActive(): boolean;
}
