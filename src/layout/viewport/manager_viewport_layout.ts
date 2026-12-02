import type { EditorSettingsStore } from '@/settings/store/editor_settings_store.js';
import { widgetsClaimClickAt } from '@/editor/widgets/widget.js';
import { MODEL_EXPORT_FILE_NAME_DEFAULT } from '@/io/export/model_export_options.js';
import * as THREE from 'three';
import { findPickSurfaceAtClientPoint } from '@/utils/pointer_client_hit.js';
import { ViewportLayoutCore } from './viewport_layout_core.js';
import { createOutlinerShellActions, createToolbarShellActions } from '@/layout/setup/layout_shell_action_builders.js';
import { buildLayoutShellActionSource } from '@/layout/setup/layout_shell_source.js';
import { createShellSourceHostFromLayout } from '@/layout/setup/layout_manager_hosts.js';
import { onCadRulerTransformFeedback as handleCadRulerTransformFeedback } from '@/layout/setup/bridge_layout_cad_ruler.js';
import { BridgeTransformInteraction } from '@/tools/bridge/bridge_transform_interaction.js';
import { createAndRegisterKeyboardShortcuts } from '@/layout/setup/layout_keyboard_bindings.js';
import { createLayoutToolEditorSystem } from '@/layout/setup/layout_tool_editor_setup.js';
import { setupUvEditorPanel } from '@/texture/layout/layout_uv_editor_setup.js';
import { setupTextureBrowserPanel } from '@/texture/layout/layout_texture_browser_setup.js';
import type { TextureLockFlags } from '@/texture/lock/texture_lock_transform.js';
import { TransformSpace } from '@/types/transform_space.js';
import { TransformMode } from '@/types/transform_mode.js';
import { SelectionMode } from '@/types/selection_mode.js';
import { EditorInteractionMode } from '@/types/editor_interaction_mode.js';
import { AlignmentAxis } from '@/types/alignment_axis.js';
import {
  applyLayoutTransformSpace,
  updateLayoutGizmoPivot,
  type ContextHelpersLayoutGizmo,
} from '@/layout/setup/helpers_layout_gizmo.js';
import {
  applyLayoutHistoryChange,
  handleLayoutSceneLoaded,
  runLayoutExportModel,
  runLayoutNewScene,
  runLayoutSaveScene,
  runLayoutVmfImport,
  runLayoutObjImport,
} from '@/layout/setup/layout_scene_io_actions.js';
import { formatKeyboardShortcut } from '@/settings/keyboard/keyboard_shortcut_format.js';
import { createDefaultKeyboardShortcutSettings } from '@/settings/store/settings_defaults.js';
import { applyTransformModeUi } from '@/layout/setup/layout_transform_mode_ui.js';
import { CommandTerrainCreate } from '@/tools/creation/commands/command_terrain_create.js';
import {
  refreshSceneVisualsAfterMutation,
  refreshSceneVisualsAfterTransformCommit,
  type SceneMutationVisualHost,
  type SceneTransformCommitVisualHost,
} from '@/layout/refresh/scene_visual_refresh.js';
import type { Viewport3D } from '@/viewports/core/viewport_3d.js';
import type { Viewport2D } from '@/viewports/core/viewport_2d.js';
import { disposeLayoutOwnedResources } from '@/layout/setup/helpers_layout_dispose.js';
import { buildLayoutTestComponents } from '@/layout/setup/layout_testing_accessors.js';
import { filterUnlockedObjects } from '@/utils/object_lock.js';
import {
  computeComponentTransformPivot,
  expandComponentSelectionToTransformVertices,
} from '@/edit/transform/component_transform_selection.js';
import { EditorOverlayId } from '@/tools/overlay/editor_overlay_id.js';
import {
  createLayoutCollaborationHost,
  installLayoutCollaborationMenu,
  layoutCollaborationSceneBlocked,
  layoutCollaborationGeneratorCancel,
  layoutCollaborationGeneratorChanging,
  layoutCollaborationToolEdits,
} from '@/layout/setup/layout_collaboration_host.js';
import { installLayoutProject } from '@/layout/setup/layout_project_host.js';
import { ProjectHistoryThumbnailTaker } from '@/project/history/thumbnail/project_history_thumbnail.js';
import { runLayoutGlbImportPicked, type LayoutGlbImportParts } from '@/layout/setup/layout_glb_import.js';
import { runLayoutFbxImportPicked } from '@/layout/setup/layout_fbx_import.js';
import { layoutSceneRecentEntries } from '@/layout/setup/layout_scene_recent.js';
import { installLayoutSceneDrop } from '@/layout/setup/layout_scene_drop.js';
import type { ToolbarMenuEntry } from '@/ui/menu/menu_types.js';

/** Builds the UI shell and dynamic viewports and wires their layout systems. */
export class ManagerViewportLayout extends ViewportLayoutCore {
  private readonly historyThumbnails = new ProjectHistoryThumbnailTaker({
    canvas: () => this.sharedSurface.getCanvas(),
    viewports: () => this.getActiveViewports(),
    afterRender: (run) => this.renderLoop.afterRenderOnce(run),
    renderer: () => this.sharedSurface.getRenderer(),
    scene: () => this.sharedWorldScene.getScene(),
    world: () => this.worldObject,
  });
  private readonly collaborationMenu = installLayoutCollaborationMenu(this.toolbar, () =>
    createLayoutCollaborationHost({
      container: this.container,
      world: this.worldObject,
      selection: this.selectionManager,
      commandStack: this.commandStack,
      statusBar: this.statusBar,
      outliner: this.outlinerPanel,
      sharedWorldScene: this.sharedWorldScene,
      sceneIo: this.sceneIOHandler,
      refresh: () => {
        this.selectionManager.rebindSelectionToScene(this.worldObject);
        this.editModeCoordinator?.refreshAfterExternalChange(this.worldObject);
        this.faceModeCoordinator.getFaceExtrusionController().pruneInvalidFaceSelection(this.worldObject);
        this.refreshAfterWorldMutation();
      },
      sceneLoaded: () => this.onSceneLoaded(),
      sceneReset: () => this.projectHost?.sceneReset(),
      operationCancel: (refused: boolean) => {
        const system = this.toolEditorSystem;
        const services = system?.editorWindow.getServices();
        const dragging = services?.isTransformDragActive() === true;
        if (dragging) services?.cancelActiveTransformDrag();
        const single = layoutCollaborationToolEdits(system?.editorWindow.activeTool ?? null)
          ? system?.cancelActiveSingleUseTool() === true
          : false;
        const editing = refused && this.editModeCoordinator?.isActive() === true;
        if (editing) this.toolsPaletteController?.setInteractionMode(EditorInteractionMode.OBJECT_MODE);
        const generator = layoutCollaborationGeneratorCancel(system?.editorWindow.activeTool ?? null);
        return dragging || single || editing || generator;
      },
      operationRunning: () =>
        layoutCollaborationToolEdits(this.toolEditorSystem?.editorWindow.activeTool ?? null) ||
        layoutCollaborationGeneratorChanging(this.toolEditorSystem?.editorWindow.activeTool ?? null) ||
        this.editModeCoordinator?.isActive() === true,
      transformDragging: () => this.toolEditorSystem?.editorWindow.getServices()?.isTransformDragActive() === true,
      textureLocks: () =>
        this.solidModelController?.getTextureLockFlagsForActiveTransform() ?? this.textureLock.getFlags(),
      presenceCameras: () => this.collectPerspectiveViewports().map((viewport) => viewport.getCamera()),
      presencePlayer: () => this.playerSystem?.getPresencePose() ?? null,
      toyLinkSet: (link) => this.playerSystem?.setBallLink(link),
      ownColorSet: (color) => this.playerSystem?.setRoomColor(color),
      historyThumbnail: this.historyThumbnails.capture(),
    }),
  );
  private readonly projectHost = installLayoutProject({
    toolbar: this.toolbar,
    container: this.container,
    world: this.worldObject,
    commandStack: this.commandStack,
    statusBar: this.statusBar,
    sceneIo: this.sceneIOHandler,
    collaborationMenu: this.collaborationMenu,
    textureBrowserController: this.textureBrowserController,
    solidModelController: () => this.solidModelController,
    viewports: () => this.getAllLiveViewports(),
    sceneLoaded: () => this.onSceneLoaded(),
    refresh: () => this.refreshAfterWorldMutation(),
    spawnPosition: (radius) => this.primitiveCreationHandler?.spawnPosition(radius) ?? null,
    gridInterval: () => this.gridSnap.getInterval(),
    settingsStore: () => this.settingsStoreRequired(),
    historyThumbnail: this.historyThumbnails.capture(),
  });
  private readonly sceneDropTarget = installLayoutSceneDrop({
    host: this.toolbarContainer,
    sceneIo: this.sceneIOHandler,
    worldObject: this.worldObject,
    commandStack: this.commandStack,
    statusBar: this.statusBar,
    onSceneLoaded: () => this.onSceneLoaded(),
    sceneBlocked: () => layoutCollaborationSceneBlocked(this.collaborationMenu, (text) => this.showStatusMessage(text)),
    levelOpened: async () => await this.projectHost?.levelOpened(),
  });
  /**
   * Builds outliner action callbacks for the shell builder.
   *
   * @returns Outliner action callback bundle.
   */
  protected createOutlinerActions() {
    return createOutlinerShellActions(buildLayoutShellActionSource(this.getShellSourceHost()));
  }

  /**
   * Builds toolbar action callbacks for the shell builder.
   *
   * @returns Toolbar action callback bundle.
   */
  protected createToolbarShellActionsBundle() {
    return createToolbarShellActions(buildLayoutShellActionSource(this.getShellSourceHost()));
  }

  /**
   * Builds the late-bound shell source host for toolbar and outliner actions.
   *
   * @returns Shell source host with live getters via method closures.
   */
  private getShellSourceHost() {
    const layout = this;
    return createShellSourceHostFromLayout(
      {
        get selectionManager() {
          return layout.selectionManager;
        },
        get commandStack() {
          return layout.commandStack;
        },
        get hierarchyReparentHandler() {
          return layout.hierarchyReparentHandler;
        },
        get outlinerPanel() {
          return layout.outlinerPanel;
        },
        get textureLock() {
          return layout.textureLock;
        },
        get userSnapEnabled() {
          return layout.userSnapEnabled;
        },
        get objectActionHandler() {
          return layout.objectActionHandler;
        },
        get primitiveCreationHandler() {
          return layout.primitiveCreationHandler;
        },
        get csgActionHandler() {
          return layout.csgActionHandler;
        },
        get snapSettingsController() {
          return layout.snapSettingsController;
        },
      },
      {
        refreshOutliner: () => layout.refreshOutliner(),
        refreshAfterWorldMutation: () => layout.refreshAfterWorldMutation(),
        showStatusMessage: (message) => layout.showStatusMessage(message),
        onSelectionChanged: () => layout.onSelectionChanged(),
        onToggleUvEditor: () => layout.onToggleUvEditor(),
        onToggleTextureBrowser: () => layout.onToggleTextureBrowser(),
        onToggleSolidModelPanel: () => layout.onToggleSolidModelPanel(),
        onToggleSettingsDialog: () => layout.onToggleSettingsDialog(),
        onOpenDocumentation: () => layout.onOpenDocumentation(),
        onOpenAboutDialog: () => layout.onOpenAboutDialog(),
        onOpenMcpDialog: () => layout.onOpenMcpDialog(),
        onOpenDetachedViewport: () => layout.onOpenDetachedViewport(),
        onToggleAiCaptureDebugPanel: () => layout.onToggleAiCaptureDebugPanel(),
        onToggleAudio: () => layout.onToggleAudio(),
        onAddTerrain: () => layout.onAddTerrain(),
        onAddSolidModel: () => layout.onAddSolidModel(),
        onUndo: () => layout.onUndo(),
        onRedo: () => layout.onRedo(),
        onDeleteSelected: () => layout.onDeleteSelected(),
        onGroupSelected: () => layout.onGroupSelected(),
        onSetTransformSpaceGlobal: () => layout.onSetTransformSpaceGlobal(),
        onSetTransformSpaceLocal: () => layout.onSetTransformSpaceLocal(),
        isTransformSpaceLocal: () => layout.isTransformSpaceLocal(),
        onNewScene: () => layout.onNewScene(),
        onSaveScene: () => layout.onSaveScene(),
        onSaveSceneAs: () => layout.onSaveSceneAs(),
        onLoadScene: () => layout.onLoadScene(),
        recentSceneEntries: () => layout.recentSceneEntries(),
        onImportVmf: () => layout.onImportVmf(),
        onImportObj: () => layout.onImportObj(),
        onImportGlb: () => layout.onImportGlb(),
        onImportFbx: () => layout.onImportFbx(),
        onExportModel: () => layout.onExportModel(),
        onOpenLevelHistory: () => layout.onOpenLevelHistory(),
        isLevelHistoryEnabled: () => layout.isLevelHistoryEnabled(),
        getShortcutLabel: (action) => layout.getShortcutLabel(action),
      },
    );
  }

  /**
   * Handles the Delete shortcut. Edit Mode dissolves the component selection.
   * Object Mode deletes outliner roots, or the selected objects when none are
   * grouped.
   */
  private onDeleteSelected(): void {
    if (this.isEditModeActive() && this.editModeCoordinator?.dissolveSelection()) {
      return;
    }
    const hierarchyObjects = this.outlinerPanel.getObjectsForGrouping();
    if (hierarchyObjects.length > 0) {
      this.objectActionHandler.deleteHierarchyObjects(hierarchyObjects);
      return;
    }
    this.objectActionHandler.onDeleteSelected();
  }

  /** Groups objects selected in the outliner hierarchy. */
  private onGroupSelected(): void {
    const objects = this.outlinerPanel.getObjectsForGrouping();
    if (objects.length === 0) return;
    this.objectActionHandler.groupObjects(objects);
  }

  /** Wires selection state, outlines, and gizmo visibility across viewports. */
  protected wireSelectionSystem(): void {
    this.selectionVisualController.wireViewports(this.getAllLiveViewports());
    this.selectionManager.onSelectionChanged(() => this.onSelectionChanged());
  }

  /** Sets up the transform gizmo system and event wiring. */
  protected setupTransformSystem(): void {
    this.transformInteractionBridge = new BridgeTransformInteraction({
      selectionManager: this.selectionManager,
      selectionVisualController: this.selectionVisualController,
      transformGizmo: this.transformGizmo,
      transformHandler: this.transformHandler,
      transformExecutor: this.transformExecutor,
      gridSnap: this.gridSnap,
      inputManager: this.inputManager,
      propertiesPanel: this.propertiesPanel,
      worldObject: this.worldObject,
      getUserSnapEnabled: () => this.userSnapEnabled,
      isTransformSpaceLocal: () => this.transformSpace === TransformSpace.Local,
      onDuplicateSelectedForDrag: () => this.objectActionHandler.onDuplicateSelected(),
      onAfterTransformCommit: (meshes) => this.refreshVisualsAfterTransformCommit(meshes),
      onTransformsLive: (meshes) => this.solidModelController?.onTransformsLive(meshes),
      isInteractionEnabled: () => this.areObjectTransformWidgetsAllowed(),
      onRulerTransformFeedback: (meshes, phase) => this.onCadRulerTransformFeedback(meshes, phase),
      onPermanentGizmoHandleDragBegan: () => this.toolEditorSystem?.editorWindow.onPermanentGizmoHandleDragBegan(),
      onPermanentGizmoHandleDragEnded: () => this.toolEditorSystem?.editorWindow.onPermanentGizmoHandleDragEnded(),
      isClickClaimedAt: (clientX, clientY) => {
        const widgets = this.toolEditorSystem?.editorWindow.getWidgets() ?? [];
        return widgetsClaimClickAt(widgets, clientX, clientY);
      },
    });
    this.transformInteractionBridge.setViewportProbe((clientX, clientY) =>
      this.findInteractiveViewportAtClientPoint(
        clientX,
        clientY,
        this.toolEditorSystem?.editorWindow.lastPointerOwnerDocument ?? null,
      ),
    );
    this.wirePropertiesTransformCommit();
  }

  /**
   * Finds an interactive viewport under a client point for editor-driven gizmo
   * and selection picks. Client coordinates are window-local; when
   * ownerDocument is set only panes in that document are considered.
   *
   * @param clientX Pointer client X.
   * @param clientY Pointer client Y.
   * @param ownerDocument Optional document that owns the client coordinates.
   * @returns Viewport, or null.
   */
  private findInteractiveViewportAtClientPoint(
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

  /**
   * Registers a properties-panel callback that refreshes visuals after
   * transform commits.
   */
  private wirePropertiesTransformCommit(): void {
    this.propertiesPanel.setAfterTransformCommit((objects) => {
      this.refreshVisualsAfterTransformCommit(objects);
    });
  }

  /**
   * Refreshes scene visuals after object transforms are committed.
   *
   * @param transformedObjects World objects whose local transforms changed.
   * @param textureLocks Lock flags for this commit. Omitted uses the active
   *   transform locks.
   */
  protected refreshVisualsAfterTransformCommit(
    transformedObjects: readonly THREE.Object3D[],
    textureLocks?: TextureLockFlags,
  ): void {
    refreshSceneVisualsAfterTransformCommit(this.getTransformCommitVisualHost(textureLocks), transformedObjects);
  }

  /**
   * Builds the host bag for transform-commit visual refresh.
   *
   * @param textureLocks Lock flags forwarded to the solid finalize.
   * @returns Scene transform commit visual host.
   */
  private getTransformCommitVisualHost(textureLocks?: TextureLockFlags): SceneTransformCommitVisualHost {
    return {
      syncSelectionVisualsDuringTransform: () => this.selectionVisualController.syncDuringTransform(),
      syncPrimitivesToViewports: () => this.syncPrimitivesToViewports(),
      ensureWorldMatricesCurrent: () => this.worldObject.updateMatrixWorld(true),
      endCadRulerDrag: () => this.cadRulerSystem.endDrag(),
      refreshCadRulersFromSelection: () => this.refreshCadRulersFromSelection(),
      updateGizmoVisibility: () => this.updateGizmoVisibility(),
      updateGizmoPivot: () => this.updateGizmoPivot(),
      finalizeSolidTransforms: (meshes) =>
        this.solidModelController?.onTransformsCommitted(meshes, textureLocks) === true,
      refreshPropertiesPanel: () => this.propertiesPanel.refreshBoundObject(),
    };
  }

  /** Sets up keyboard shortcuts using the dedicated shortcut handler. */
  protected setupKeyboardShortcuts(): void {
    this.toolEditorSystem = createLayoutToolEditorSystem({
      transformHandler: this.transformHandler,
      componentTransformHandler: this.componentTransformHandler,
      transformGizmo: this.transformGizmo,
      selectionManager: this.selectionManager,
      inputManager: this.inputManager,
      gridSnap: this.gridSnap,
      getUserSnapEnabled: () => this.userSnapEnabled,
      getActiveViewport: () => this.resolveActiveInteractiveViewport(),
      getInteractiveViewports: () => this.getAllInteractiveViewports() as ReadonlyArray<Viewport3D | Viewport2D>,
      getLastPointerClientPositionForDocument: (ownerDocument) =>
        this.detachedViewportWindow.getLastPointerClientPositionForDocument(ownerDocument),
      getDetachedInputManagers: () => this.detachedViewportWindow.getInputManagers(),
      getTransformPivot: () => this.computeGizmoPivotForTools(),
      setStatusMessage: (message) => this.statusBar?.setLastAction(message),
      refreshGizmoPresentation: () => {
        this.updateGizmoVisibility();
        this.updateGizmoPivot();
        this.updateTransformButtons();
      },
      onAfterTransformCommit: (objects) => this.refreshVisualsAfterTransformCommit(objects),
      onTransformsLive: (meshes) => this.solidModelController?.onTransformsLive(meshes),
      onRulerTransformFeedback: (meshes, phase) => this.onCadRulerTransformFeedback(meshes, phase),
      onLiveTransformOverlaySync: (_transformTargets, selectedMeshes) => {
        this.syncLiveTransformOverlay(selectedMeshes);
      },
      getTransformInteractionBridge: () => this.transformInteractionBridge ?? null,
      getFaceModeCoordinator: () => this.faceModeCoordinator ?? null,
      getEditModeCoordinator: () => this.editModeCoordinator ?? null,
      getGridOrientationHandler: () => this.gridOrientationHandler ?? null,
      getSnapAlignHost: () => this.createSnapAlignHost(),
      getSnapDragController: () => this.snapDragController,
      editorOverlayPolicy: this.editorOverlayPolicy,
      commandStack: this.commandStack,
      setRailEditing: (editing) => this.toolsPaletteController?.setGeneratorEditing(editing),
      onGeneratorEditChange: () => this.propertiesPanel.refreshBoundObject(),
      onPermanentGizmoHandleDragBegan: () => this.toolEditorSystem?.editorWindow.onPermanentGizmoHandleDragBegan(),
      onPermanentGizmoHandleDragEnded: () => this.toolEditorSystem?.editorWindow.onPermanentGizmoHandleDragEnded(),
    });
    this.keyboardShortcutHandler = createAndRegisterKeyboardShortcuts(
      this.inputManager,
      {
        isCameraNavigating: () => this.isEditorNavigationBlockingToolKeys(),
        onTransformMode: (mode) => this.onTransformMode(mode),
        onDeleteSelected: () => this.onDeleteSelected(),
        onEscapeCancel: () => this.onEscapeCancel(),
        onUndo: () => this.onUndo(),
        onRedo: () => this.onRedo(),
        onGroupSelected: () => this.onGroupSelected(),
        onSaveScene: () => this.onSaveScene(),
        onLoadScene: () => this.onLoadScene(),
        onExportModel: () => this.onExportModel(),
        getObjectActionHandler: () => this.objectActionHandler,
        getAlignmentHandler: () => this.alignmentHandler,
        getSolidModelController: () => this.solidModelController,
      },
      () => this.settingsStore?.getKeyboardShortcutSettings() ?? createDefaultKeyboardShortcutSettings(),
    );
    this.toolEditorSystem.setNavigationBlocksActions(() => this.isEditorNavigationBlockingToolKeys());
    this.toolEditorSystem.setGlobalKeyDownHandler((event) => {
      if (this.playerSystem?.tryHandleGlobalKeyDown(event)) {
        return true;
      }
      return this.keyboardShortcutHandler.handleGlobalKeyDown(event);
    });
    this.keyboardShortcutHandler.setOnToolEventRouterKeyDown((event) => this.toolEditorSystem!.handleKeyDown(event));
    this.transformHandler.setModalStatusTextCallback((text) => {
      if (text.length === 0) return;
      this.statusBar?.setLastAction(text);
    });
  }

  /**
   * Computes the current gizmo pivot for single-use tools from the selection.
   *
   * @returns World pivot point.
   */
  private computeGizmoPivotForTools(): THREE.Vector3 {
    const selected = filterUnlockedObjects(this.selectionManager.getAllSelectedObjectsAsArray());
    return this.transformExecutor.computePivot(selected);
  }

  /**
   * Syncs selection outlines during a live transform, and gizmo pose when not
   * in single-use drag.
   *
   * @param selectedMeshes Current selection meshes.
   */
  private syncLiveTransformOverlay(selectedMeshes: readonly THREE.Mesh[]): void {
    this.selectionVisualController.syncDuringTransform();
    if (this.transformHandler.isSingleUseDrag()) {
      return;
    }
    this.syncLiveGizmoPoseDuringPermanentDrag(selectedMeshes);
  }

  /**
   * Updates permanent-mode gizmo pivot and bounds during a live drag.
   *
   * @param selectedMeshes Current selection meshes.
   */
  private syncLiveGizmoPoseDuringPermanentDrag(selectedMeshes: readonly THREE.Mesh[]): void {
    if (this.transformGizmo.getMode() !== TransformMode.ROTATE) {
      this.transformGizmo.setPivot(this.computeGizmoPivotForTools());
    }
    this.transformGizmo.updateBoundsFromMeshes(
      [...selectedMeshes],
      this.resolveActiveInteractiveViewport()?.getCamera() ?? null,
    );
  }

  /**
   * Returns whether tool-activation keys should be suppressed during camera
   * navigation.
   *
   * @returns True while right mouse is held or any interactive viewport is
   *   camera-navigating.
   */
  private isEditorNavigationBlockingToolKeys(): boolean {
    if (this.inputManager.isRightMouseDown()) {
      return true;
    }
    return this.getAllInteractiveViewports().some(
      (viewport) => typeof viewport.isCameraNavigating === 'function' && viewport.isCameraNavigating(),
    );
  }

  /**
   * Resolves the interactive viewport under the pointer (hovered/active pane),
   * falling back to the first interactive viewport.
   *
   * @returns Active viewport for single-use projection, or null.
   */
  private resolveActiveInteractiveViewport(): Viewport3D | Viewport2D | null {
    const coordinator = this.shadingModeCoordinator;
    if (coordinator) {
      const hovered = coordinator.getOrderedViewports()[coordinator.getActiveViewportIndex()];
      if (hovered) {
        return hovered as Viewport3D | Viewport2D;
      }
    }
    const active = this.getActiveViewports()[0];
    if (active) {
      return active as Viewport3D | Viewport2D;
    }
    return (this.getAllInteractiveViewports()[0] as Viewport3D | Viewport2D | undefined) ?? null;
  }

  /** Creates the floating UV editor panel and controller. */
  protected setupUvEditor(): void {
    const result = setupUvEditorPanel({
      selectionManager: this.selectionManager,
      faceController: this.faceModeCoordinator.getFaceExtrusionController(),
      commandStack: this.commandStack,
      toolbarContainer: this.toolbarContainer,
      getViewports: () => this.getAllLiveViewports(),
      statusBar: this.statusBar,
      afterSurfaceChange: () => this.refreshShadingAfterSurfaceEdit(),
    });
    this.uvEditor = result.uvEditor;
    this.uvEditorController = result.uvEditorController;
  }

  /** Toggles the UV editor panel. */
  protected onToggleUvEditor(): void {
    this.uvEditor?.toggle();
    if (this.uvEditor?.isOpen()) {
      this.uvEditorController?.refreshFromSelection();
      this.statusBar?.setLastAction('UV Editor opened');
    }
  }

  /** Creates the floating texture browser, library wiring, and assignment. */
  protected setupTextureBrowser(): void {
    const result = setupTextureBrowserPanel({
      selectionManager: this.selectionManager,
      faceController: this.faceModeCoordinator.getFaceExtrusionController(),
      commandStack: this.commandStack,
      toolbarContainer: this.toolbarContainer,
      getViewports: () => this.getAllLiveViewports(),
      statusBar: this.statusBar,
      afterSurfaceChange: () => this.refreshShadingAfterSurfaceEdit(),
      worldObject: this.worldObject,
      editGate: (object, apply) => this.outlinerPanel.gated(object, apply),
      getEditMeshOperations: () => this.editModeCoordinator?.getMeshOperations() ?? null,
    });
    this.textureBrowser = result.textureBrowser;
    this.textureBrowserController = result.textureBrowserController;
    this.textureAssignmentController = result.textureAssignmentController;
    this.textureAssignmentController.setAfterSolidTextureAssign(() => {
      this.syncPrimitivesToViewports();
    });
  }

  /** Keeps viewport shading snapshots aligned after surface materials change. */
  private refreshShadingAfterSurfaceEdit(): void {
    this.shadingModeCoordinator?.updateShadingMeshes();
  }

  /** Toggles the texture browser panel. */
  private onToggleTextureBrowser(): void {
    this.textureBrowser?.toggle();
    if (this.textureBrowser?.isOpen()) {
      this.statusBar?.setLastAction('Texture browser opened');
    }
  }

  /**
   * Updates gizmos, UV editor fields, and CAD rulers when the selection
   * changes.
   */
  private onSelectionChanged(): void {
    this.modalToolSessionRegistry.onSelectionChanged();
    this.updateGizmoVisibility();
    this.updateGizmoPivot();
    this.refreshUvEditorFromSelectionIfOpen();
    this.refreshCadRulersFromSelection();
  }

  /**
   * Refreshes UV editor fields from the current selection when the panel is
   * open.
   */
  private refreshUvEditorFromSelectionIfOpen(): void {
    if (!this.uvEditor?.isOpen()) {
      return;
    }
    this.uvEditorController?.refreshFromSelection();
  }

  /**
   * Drives CAD ghost bounds and delta rulers during transform interaction.
   *
   * @param meshes Selected meshes involved in the transform.
   * @param phase Drag lifecycle phase.
   */
  private onCadRulerTransformFeedback(meshes: THREE.Mesh[], phase: 'begin' | 'move' | 'end'): void {
    handleCadRulerTransformFeedback(this.getCadRulerHost(), meshes, phase);
  }

  /**
   * Returns whether face selection mode is currently active.
   *
   * @returns True when the editor is in face selection mode.
   */
  protected isFaceSelectionModeActive(): boolean {
    if (!this.faceModeCoordinator) return false;
    return this.faceModeCoordinator.getSelectionMode() === SelectionMode.FACE;
  }

  /**
   * Returns whether the clip plane tool is currently active.
   *
   * @returns True when clip placement is live.
   */
  protected isClipPlaneToolActive(): boolean {
    if (this.toolEditorSystem?.isClipToolActive()) {
      return true;
    }
    return this.clipPlaneTool.isActive();
  }

  /**
   * Returns whether object-mode transform widgets are allowed to interact.
   *
   * @returns True when Edit Mode is inactive and transform gizmos are
   *   overlay-allowed.
   */
  private areObjectTransformWidgetsAllowed(): boolean {
    if (this.isEditModeActive()) {
      return false;
    }
    return this.editorOverlayPolicy.isAllowed(EditorOverlayId.TRANSFORM_GIZMOS);
  }

  /** Updates the gizmo pivot to the selection center. */
  protected updateGizmoPivot(): void {
    updateLayoutGizmoPivot(this.getGizmoContext());
  }

  /** Switches gizmo handles to the workspace grid axes. */
  private onSetTransformSpaceGlobal(): void {
    this.setTransformSpace(TransformSpace.Global);
  }

  /** Switches gizmo handles to the selected object's local axes. */
  private onSetTransformSpaceLocal(): void {
    this.setTransformSpace(TransformSpace.Local);
  }

  /**
   * Returns whether transform space is currently local.
   *
   * @returns True when Local is active.
   */
  private isTransformSpaceLocal(): boolean {
    return this.transformSpace === TransformSpace.Local;
  }

  /**
   * Applies a transform space mode, updates toolbar, and refreshes gizmos.
   *
   * @param space Global or Local.
   */
  private setTransformSpace(space: TransformSpace): void {
    this.gridSnap.setKeyboardAxisUsesObjectOrientation(space === TransformSpace.Local);
    applyLayoutTransformSpace(this.getGizmoContext(), space, (nextSpace) => {
      this.transformSpace = nextSpace;
    });
  }

  /**
   * Builds gizmo helper dependencies from current layout fields.
   *
   * @returns Gizmo context bag.
   */
  private getGizmoContext(): ContextHelpersLayoutGizmo {
    return {
      selectionManager: this.selectionManager,
      transformGizmo: this.transformGizmo,
      transformExecutor: this.transformExecutor,
      transformSpace: this.transformSpace,
      gridSnap: this.gridSnap,
      getGizmoScaleCamera: () => this.resolveGizmoScaleCamera(),
      toolbar: this.toolbar,
      showStatusMessage: (message) => this.showStatusMessage(message),
      resolveEditModeComponentPivot: () => this.resolveEditModeComponentGizmoPivot(),
    };
  }

  /**
   * Returns the component selection centroid while Edit Mode is active.
   *
   * @returns World pivot, or null outside Edit Mode / empty component
   *   selection.
   */
  private resolveEditModeComponentGizmoPivot(): THREE.Vector3 | null {
    if (!this.isEditModeActive()) {
      return null;
    }
    const coordinator = this.editModeCoordinator;
    if (!coordinator || coordinator.getComponentSelectionCount() <= 0) {
      return null;
    }
    const session = coordinator.getSession();
    const vertices = expandComponentSelectionToTransformVertices(
      session.getComponentSelection().getSelected(),
      session.getDomain(),
    );
    return computeComponentTransformPivot(vertices);
  }

  /**
   * Picks a camera for constant on-screen gizmo sizing. Prefer perspective when
   * any pane still has it; otherwise use an active or live orthographic view so
   * 2D-only startups still scale translate/rotate/scale handles.
   *
   * @returns Camera for gizmo scale, or null when no viewports exist.
   */
  private resolveGizmoScaleCamera(): THREE.Camera | null {
    const perspective = this.getPrimaryPerspectiveViewport();
    if (perspective) return perspective.getCamera();
    const active = this.getActiveViewports()[0];
    if (active) return active.getCamera();
    return this.getAllLiveViewports()[0]?.getCamera() ?? null;
  }

  /** Refreshes the outliner panel from the live world hierarchy. */
  protected refreshOutliner(): void {
    this.outlinerPanel.refresh();
  }

  /** Handles post-primitive-creation synchronization and UI refresh. */
  protected onPrimitiveCreated(): void {
    this.refreshAfterWorldMutation();
  }

  /** Creates a procedural terrain mesh and selects it. */
  private onAddTerrain(): void {
    const mesh = this.terrainGenerator.createTerrain(20, 20, 32, 2.5, Date.now() % 1000);
    this.commandStack.push(new CommandTerrainCreate(mesh, this.worldObject));
    this.selectionManager.selectObject(mesh);
    this.refreshAfterWorldMutation();
    this.showStatusMessage(`Created ${mesh.name}`);
  }

  /**
   * Accepts an axis-restriction change without applying status-bar feedback.
   *
   * @param _axis Unused alignment axis value.
   */
  protected onAxisRestrictionChanged(_axis: AlignmentAxis): void {}

  /**
   * Displays a message in the status bar.
   *
   * @param message The message text to display.
   */
  protected showStatusMessage(message: string): void {
    this.statusBar?.setLastAction(message);
  }

  /**
   * Applies a transform mode from toolbar or keyboard, with Edit Mode
   * toggle-off for the active mode.
   *
   * @param mode The transform mode to apply or toggle.
   */
  protected onTransformMode(mode: TransformMode): void {
    if (this.isEditModeActive()) {
      this.applyEditModeTransformModeToggle(mode);
      return;
    }
    if (this.toolEditorSystem) {
      if (!this.toolEditorSystem.switchToTransformMode(mode)) {
        return;
      }
    } else {
      this.transformGizmo.setMode(mode);
      this.updateGizmoPivot();
    }
    this.updateTransformButtons();
  }

  /**
   * Applies or toggles permanent transform widgets while Edit Mode is active.
   *
   * @param mode Requested toolbar mode; Bounds is ignored.
   */
  private applyEditModeTransformModeToggle(mode: TransformMode): void {
    if (mode === TransformMode.BOUNDS) {
      return;
    }
    const current = this.transformGizmo.getMode();
    if (current === mode) {
      this.applyEditModeTransformModeOnly(TransformMode.BOUNDS);
      this.showStatusMessage('Transform widgets off');
      return;
    }
    this.applyEditModeTransformModeOnly(mode);
  }

  /**
   * Sets gizmo mode, pivot, visibility, and Edit Mode toolbar highlight for the
   * given mode.
   *
   * @param mode Translate, rotate, scale, or Bounds (widgets off).
   */
  private applyEditModeTransformModeOnly(mode: TransformMode): void {
    this.transformGizmo.setMode(mode);
    this.updateGizmoPivot();
    this.updateGizmoVisibility();
    this.updateEditModeTransformButtons(mode);
  }

  /**
   * Updates Edit Mode transform toolbar highlight. Bounds clears all T/R/S
   * highlights so the bar matches the no-widget state.
   *
   * @param mode Active mode (Bounds = none selected).
   */
  private updateEditModeTransformButtons(mode: TransformMode): void {
    if (mode === TransformMode.BOUNDS) {
      this.toolsPaletteController?.setActiveTransformMode(TransformMode.BOUNDS);
      return;
    }
    applyTransformModeUi(this.toolsPaletteController, this.statusBar, mode);
  }

  /** Updates tool chrome transform highlights and status bar mode text. */
  protected updateTransformButtons(): void {
    if (this.isEditModeActive()) {
      this.updateEditModeTransformButtons(this.transformGizmo.getMode());
      return;
    }
    applyTransformModeUi(this.toolsPaletteController, this.statusBar, this.transformGizmo.getMode());
  }

  /** @inheritdoc */
  protected override unloadGuarded(): boolean {
    return super.unloadGuarded() || this.collaborationMenu.active();
  }

  /** Handles File → New: confirms discard, then restores the startup cube. */
  private onNewScene(): void {
    if (layoutCollaborationSceneBlocked(this.collaborationMenu, (text) => this.showStatusMessage(text))) return;
    void runLayoutNewScene(
      this.toolbarContainer,
      this.sceneIOHandler,
      this.worldObject,
      this.commandStack,
      this.statusBar,
      this.solidModelController,
      () => this.onNewSceneLoaded(),
    );
  }

  /** Handles the Save Scene toolbar button and Ctrl+S shortcut. */
  private onSaveScene(): void {
    void this.saveScene(false);
  }

  /** Handles File → Save As…, which always prompts for a destination. */
  private onSaveSceneAs(): void {
    void this.saveScene(true);
  }

  /**
   * Saves the level to its file, then makes a snapshot of it in the Level
   * History.
   *
   * @param alwaysPrompt Whether to ask for the destination.
   */
  private async saveScene(alwaysPrompt: boolean): Promise<void> {
    const saved = await runLayoutSaveScene(
      this.sceneIOHandler,
      this.worldObject,
      this.statusBar,
      this.commandStack,
      alwaysPrompt,
    );
    if (saved) await this.projectHost?.levelSaved(this.sceneIOHandler.getSceneFileSession().getCurrentHandle());
  }

  /** Handles the Load Scene toolbar button and Ctrl+O shortcut. */
  private onLoadScene(): void {
    if (layoutCollaborationSceneBlocked(this.collaborationMenu, (text) => this.showStatusMessage(text))) return;
    void this.loadScene();
  }

  /** Opens a level file, then makes a snapshot of it in the Level History. */
  private async loadScene(): Promise<void> {
    let loaded = false;
    const onLoaded = () => {
      loaded = true;
      this.onSceneLoaded();
    };
    await this.sceneIOHandler.loadScene(this.worldObject, onLoaded, this.statusBar);
    if (loaded) await this.projectHost?.levelOpened();
  }

  /**
   * Builds the rows of File → Recent.
   *
   * @returns Submenu rows; empty when no Recent file is reachable.
   */
  private recentSceneEntries(): ToolbarMenuEntry[] {
    return layoutSceneRecentEntries({
      host: this.toolbarContainer,
      sceneIo: this.sceneIOHandler,
      worldObject: this.worldObject,
      commandStack: this.commandStack,
      statusBar: this.statusBar,
      onSceneLoaded: () => this.onSceneLoaded(),
      sceneBlocked: () =>
        layoutCollaborationSceneBlocked(this.collaborationMenu, (text) => this.showStatusMessage(text)),
    });
  }

  /** Handles post-load synchronization and UI refresh. */
  private onSceneLoaded(): void {
    handleLayoutSceneLoaded({
      selectionManager: this.selectionManager,
      faceModeCoordinator: this.faceModeCoordinator,
      commandStack: this.commandStack,
      clipPlaneHandler: this.clipPlaneHandler,
      snapSettingsController: this.snapSettingsController,
      worldObject: this.worldObject,
      propertiesPanel: this.propertiesPanel,
      refreshAfterWorldMutation: () => this.refreshAfterWorldMutation(),
    });
    this.projectHost?.sceneLoaded();
  }

  /** Handles File → New: refreshes the editor and starts an untitled autosave. */
  private onNewSceneLoaded(): void {
    this.onSceneLoaded();
    this.projectHost?.sceneReset();
  }

  /**
   * Returns the settings store, creating the settings system first.
   *
   * @returns Settings store.
   */
  private settingsStoreRequired(): EditorSettingsStore {
    this.ensureSettingsSystem();
    return this.settingsStore!;
  }

  /** Opens File → Level History. */
  private onOpenLevelHistory(): void {
    void this.projectHost?.history.open();
  }

  /**
   * Returns whether File → Level History can open.
   *
   * @returns True with a writable project or while owning a room.
   */
  private isLevelHistoryEnabled(): boolean {
    return this.projectHost?.history.available() === true;
  }

  /** Handles File → Export…: opens the Export dialog. */
  private onExportModel(): void {
    const level = this.sceneIOHandler.getSceneFileSession().getCurrentFilename();
    void runLayoutExportModel(
      this.container,
      this.sceneIOHandler,
      this.worldObject,
      this.statusBar,
      this.settingsStoreRequired(),
      level === null ? MODEL_EXPORT_FILE_NAME_DEFAULT : level.replace(/\.[^.]*$/, ''),
    );
  }

  /** Handles File → Import VMF: picks a map and places a solid model. */
  private onImportVmf(): void {
    void runLayoutVmfImport(this.sceneIOHandler, this.statusBar, this.solidModelController, () =>
      this.refreshAfterWorldMutation(),
    );
  }

  /**
   * Handles File → Import OBJ: asks for the Source Program, picks a Wavefront
   * file and places content meshes.
   */
  private onImportObj(): void {
    void runLayoutObjImport(
      this.container,
      this.settingsStoreRequired(),
      this.sceneIOHandler,
      this.statusBar,
      this.worldObject,
      this.commandStack,
      () => this.refreshAfterWorldMutation(),
    );
  }

  /** Handles File → Import glTF: picks a model and places content meshes. */
  private onImportGlb(): void {
    void runLayoutGlbImportPicked(this.contentImportParts());
  }

  /** Handles File → Import FBX: picks a model and places content meshes. */
  private onImportFbx(): void {
    void runLayoutFbxImportPicked(this.contentImportParts());
  }

  /**
   * Collects the editor parts the GLB and FBX imports use.
   *
   * @returns Import parts.
   */
  private contentImportParts(): LayoutGlbImportParts {
    return {
      container: this.container,
      world: this.worldObject,
      commandStack: this.commandStack,
      statusBar: this.statusBar,
      sceneIo: this.sceneIOHandler,
      projectEditor: () => this.projectHost,
      library: () => this.textureBrowserController?.getLibrary() ?? null,
      refresh: () => this.refreshAfterWorldMutation(),
    };
  }

  /**
   * Resolves a configured keyboard shortcut label for File menu display.
   *
   * @param action Save, load, or export_model action id.
   * @returns Shortcut text such as "Ctrl+S".
   */
  private getShortcutLabel(action: 'save' | 'load' | 'export_model'): string {
    const defaults = createDefaultKeyboardShortcutSettings();
    const settings = this.settingsStore?.getKeyboardShortcutSettings() ?? defaults;
    return formatKeyboardShortcut(settings[action]);
  }

  /** Handles the undo action from toolbar or keyboard shortcut. */
  private onUndo(): void {
    this.onHistoryChange('undo');
  }

  /** Handles the redo action from toolbar or keyboard shortcut. */
  private onRedo(): void {
    this.onHistoryChange('redo');
  }

  /**
   * Applies undo or redo and refreshes dependent editor UI state.
   *
   * @param direction Whether to undo or redo the top command.
   */
  private onHistoryChange(direction: 'undo' | 'redo'): void {
    applyLayoutHistoryChange(
      {
        selectionManager: this.selectionManager,
        faceModeCoordinator: this.faceModeCoordinator,
        commandStack: this.commandStack,
        clipPlaneHandler: this.clipPlaneHandler,
        snapSettingsController: this.snapSettingsController,
        worldObject: this.worldObject,
        propertiesPanel: this.propertiesPanel,
        refreshAfterWorldMutation: () => this.refreshAfterWorldMutation(),
        showStatusMessage: (message) => this.showStatusMessage(message),
      },
      direction,
    );
  }

  /**
   * Syncs viewports, outliner, shading, face selection, CAD rulers, and gizmo
   * after world changes.
   */
  protected refreshAfterWorldMutation(): void {
    refreshSceneVisualsAfterMutation(this.getMutationVisualHost());
  }

  /**
   * Builds the host bag for full world-mutation visual refresh.
   *
   * @returns Scene mutation visual host.
   */
  private getMutationVisualHost(): SceneMutationVisualHost {
    return {
      syncPrimitivesToViewports: () => this.syncPrimitivesToViewports(),
      refreshOutliner: () => this.refreshOutliner(),
      updateFaceSelectionMeshes: () => this.faceModeCoordinator.updateFaceSelectionMeshes(),
      ensureWorldMatricesCurrent: () => this.worldObject.updateMatrixWorld(true),
      endCadRulerDrag: () => this.cadRulerSystem.endDrag(),
      refreshCadRulersFromSelection: () => this.refreshCadRulersFromSelection(),
      updateGizmoVisibility: () => this.updateGizmoVisibility(),
      updateGizmoPivot: () => this.updateGizmoPivot(),
      refreshPropertiesPanel: () => this.propertiesPanel.refreshBoundObject(),
    };
  }

  /**
   * Syncs world selectables to all live viewports, updates shading meshes, and
   * reapplies selection outlines.
   */
  protected syncPrimitivesToViewports(): void {
    this.viewportSyncManager.syncWorldObjectToViewports(this.worldObject);
    this.shadingModeCoordinator?.updateShadingMeshes();
    this.selectionVisualController?.reapplyAfterViewportSync();
  }

  /** Binds the shared render loop to live viewports and coordinators. */
  protected bindRenderLoop(): void {
    this.renderLoop.bind({
      getActiveViewports: () => this.getActiveViewports(),
      cameraFitCoordinator: this.cameraFitCoordinator,
      clipPlaneHandler: this.clipPlaneHandler,
      editorOrientationCoordinator: this.editorOrientationCoordinator,
      gridOrientationHandler: this.gridOrientationHandler,
      cadRulerSystem: this.cadRulerSystem,
      transformGizmo: this.transformGizmo,
      transformHandler: this.transformHandler,
      onBeforeRender: () => this.beforeFrameRender(),
      multiViewComposer: this.multiViewComposer,
      sharedScene: this.sharedWorldScene,
    });
  }

  /** Creates ResizeObserver-based resize handling for workspace and panes. */
  protected watchResize(): void {
    const elements = [this.viewportArea, ...this.viewportRegistry.getContainers()];
    this.renderLoop.watchResize(elements, () => this.resizeAll());
    requestAnimationFrame(() => this.resizeAll());
  }

  /** Resizes the shared surface and every active pane camera. */
  protected resizeAll(): void {
    this.viewportPaneLayout.getAreaLayoutController().snapGeometryToPixels();
    const width = this.viewportArea.clientWidth;
    const height = this.viewportArea.clientHeight;
    if (width > 0 && height > 0) {
      this.sharedSurface.resize(width, height);
    }
    this.viewportRegistry.getPanes().forEach((pane) => {
      const viewport = pane.getViewport();
      if (!viewport || !pane.isActive()) return;
      const rect = viewport.getContentElement().getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        viewport.resize(Math.max(1, Math.floor(rect.width)), Math.max(1, Math.floor(rect.height)));
      }
    });
    this.toolsPaletteController?.syncPaneContainers(
      this.getAllInteractiveViewports().map((viewport) => viewport.getContainer()),
    );
  }

  /**
   * Starts the render loop and animation frame updates. No-op when already
   * running or after dispose.
   */
  start(): void {
    if (this.isDisposed) return;
    this.renderLoop.start();
  }

  /**
   * Stops the render loop without disposing resources. Safe to call when not
   * running.
   */
  stop(): void {
    this.renderLoop.stop();
  }

  /**
   * Stops the editor, unregisters global listeners, and releases owned
   * resources. Safe to call more than once.
   */
  dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.projectHost?.dispose();
    this.sceneDropTarget.dispose();
    this.renderLoop.dispose();
    this.playerSystem?.dispose();
    this.playerSystem = null;
    this.keyboardShortcutHandler?.unregister();
    this.toolEditorSystem?.uninstallFocusPointerRouter();
    this.inputManager?.dispose();
    this.viewportRegistry?.dispose();
    this.sharedSurface?.dispose();
    this.areaLayoutInteraction?.dispose();
    this.areaLayoutInteraction = null;
    this.workspaceSwitcherBar?.dispose();
    this.workspaceSwitcherBar = null;
    this.workspaceController = null;
    this.detachedViewportWindow?.dispose();
    this.unsavedChangesUnloadGuard.dispose();
    this.disposeOwnedUiAndManagers();
  }

  /** Disposes subsystems that own DOM listeners, GPU helpers, or stacks. */
  private disposeOwnedUiAndManagers(): void {
    disposeLayoutOwnedResources({
      faceExtrusionController: this.faceModeCoordinator?.getFaceExtrusionController(),
      selectionVisualController: this.selectionVisualController,
      selectionManager: this.selectionManager,
      commandStack: this.commandStack,
      transformGizmo: this.transformGizmo,
      gizmoRaycaster: this.gizmoRaycaster,
      primitiveTool: this.primitiveTool,
      propertiesPanel: this.propertiesPanel,
      outlinerPanel: this.outlinerPanel,
      toolbar: this.toolbar,
      statusBar: this.statusBar,
      uvEditor: this.uvEditor,
      textureBrowserController: this.textureBrowserController,
      textureBrowser: this.textureBrowser,
      toolsPalette: this.toolsPaletteController,
      settingsDialog: this.settingsDialog,
      settingsApplicator: this.settingsApplicator,
      aboutDialog: this.aboutDialog,
      cadRulerSystem: this.cadRulerSystem,
    });
    this.settingsUnsubscribe?.();
    this.settingsUnsubscribe = null;
  }

  /**
   * Returns internal layout subsystem references packaged for tests.
   *
   * @returns Object containing viewport, selection, transform, and panel
   *   references.
   */
  getComponentsForTesting(): object {
    return buildLayoutTestComponents({
      viewport3D: this.viewport3D,
      viewport2DTop: this.viewport2DTop,
      viewport2DFront: this.viewport2DFront,
      viewport2DSide: this.viewport2DSide,
      selectionManager: this.selectionManager,
      primitiveTool: this.primitiveTool,
      toolbar: this.toolbar,
      outlinerPanel: this.outlinerPanel,
      transformGizmo: this.transformGizmo,
      transformHandler: this.transformHandler,
      gridSnap: this.gridSnap,
      propertiesPanel: this.propertiesPanel,
      transformExecutor: this.transformExecutor,
      commandStack: this.commandStack,
      statusBar: this.statusBar,
      faceModeCoordinator: this.faceModeCoordinator,
      cadRulerSystem: this.cadRulerSystem,
    });
  }
}
