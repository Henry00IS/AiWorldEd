import { viewportWorkspaceHostApply } from '@/viewports/core/viewport_workspace_chrome.js';
import * as THREE from 'three';
import { ManagerSelection } from '@/selection/object/manager_selection.js';
import { HandlerHierarchyReparent } from '@/outliner/hierarchy/handler_hierarchy_reparent.js';
import { Toolbar } from '@/ui/toolbar/toolbar.js';
import { ToolbarIcons } from '@/ui/toolbar/toolbar_icons.js';
import { PanelOutlinerGroup } from '@/outliner/ui/panel_outliner_group.js';
import { PanelPropertiesGroup } from '@/ui/properties/panel_properties_group.js';
import { AreaPanelRegistry } from '@/layout/panel/area_panel_registry.js';
import { AreaPanelKind } from '@/layout/area/area_pane_kind.js';
import { StatusBar } from '@/ui/status/status_bar.js';
import { CommandStack } from '@/commands/command_stack.js';
import { GridSnap } from '@/transform/snap/grid_snap.js';
import { TextureLockSettings } from '@/texture/lock/texture_lock_settings.js';
import { createAddMenuEntries } from '@/layout/setup/add_menu_entries.js';
import { onUiThemeChromeRefresh } from '@/ui/theme/theme_ui_refresh.js';
import type { OutlinerDropPlacement } from '@/outliner/ui/outliner_drop_placement.js';
import type { ToolbarMenuEntry } from '@/ui/menu/menu_types.js';

/** Outliner action callbacks accepted when building the shell. */
export interface EditorShellOutlinerActions {
  onDuplicateFromOutliner: (obj: THREE.Object3D) => void;
  onDeleteFromOutliner: (obj: THREE.Object3D) => void;
  onGroupFromOutliner: (objects: THREE.Object3D[]) => void;
  onUngroupFromOutliner: (group: THREE.Group) => void;
  onRenameFromOutliner: (obj: THREE.Object3D, newName: string) => void;
  onToggleVisibilityFromOutliner: (obj: THREE.Object3D) => void;
  onToggleLockFromOutliner: (obj: THREE.Object3D) => void;
  reparentFromDrop: (
    dragged: THREE.Object3D | readonly THREE.Object3D[],
    target: THREE.Object3D,
    placement: OutlinerDropPlacement,
  ) => void;
  syncViewports: () => void;
  refreshOutliner: () => void;
  showStatusMessage: (message: string) => void;
}

/** Toolbar action callbacks bound when toolbar buttons are created. */
export interface EditorToolbarActions {
  onAddCube: () => void;
  onAddSphere: () => void;
  onAddCylinder: () => void;
  onAddPlane: () => void;
  onAddTerrain: () => void;
  onAddSolidModel: () => void;
  onAddModifierVolume: (templateId: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleUvEditor: () => void;
  onToggleTextureBrowser: () => void;
  onToggleSolidModelPanel: () => void;
  onToggleSettingsDialog: () => void;
  onOpenDocumentation: () => void;
  onOpenAboutDialog: () => void;
  onOpenMcpDialog: () => void;
  onOpenDetachedViewport: () => void;
  onToggleAiCaptureDebugPanel: () => void;
  onToggleAudio: () => void;
  onDeleteSelected: () => void;
  onDuplicateSelected: () => void;
  onCopySelected: () => void;
  onPasteClipboard: () => void;
  onGroupSelected: () => void;
  onUngroupSelected: () => void;
  onCsgUnion: () => void;
  onCsgSubtract: () => void;
  onCsgIntersect: () => void;
  /** True when mesh CSG menu actions apply to the current selection. */
  canRunCsgBoolean: () => boolean;
  onToggleSnap: () => void;
  onToggleSnapVertex: () => void;
  onToggleSnapEdge: () => void;
  onToggleSnapFace: () => void;
  onSnapIntervalBackward: () => void;
  onSnapIntervalForward: () => void;
  onToggleTextureLock: () => void;
  onTogglePositionLock: () => void;
  onToggleStretchLock: () => void;
  onNewScene: () => void;
  onSaveScene: () => void;
  onSaveSceneAs: () => void;
  onLoadScene: () => void;
  /** Rows of File → Recent; empty hides the submenu. */
  recentSceneEntries: () => ToolbarMenuEntry[];
  onImportVmf: () => void;
  onImportObj: () => void;
  onImportGlb: () => void;
  onImportFbx: () => void;
  onExportModel: () => void;
  /** Opens the Level History of the open project. */
  onOpenLevelHistory: () => void;
  /** Whether the Level History can open. */
  isLevelHistoryEnabled: () => boolean;
  /** Resolves a live keyboard shortcut label for File menu items. */
  getShortcutLabel: (action: 'save' | 'load' | 'export_model') => string;
  onSetTransformSpaceGlobal: () => void;
  onSetTransformSpaceLocal: () => void;
  isUserSnapEnabled: () => boolean;
  isTextureLockEnabled: () => boolean;
  isPositionLockEnabled: () => boolean;
  isStretchLockEnabled: () => boolean;
  isTransformSpaceLocal: () => boolean;
  isAudioEnabled: () => boolean;
}

/** Result of building the main editor shell DOM structure. */
export interface EditorShellElements {
  toolbarContainer: HTMLElement;
  mainLayout: HTMLElement;
  /** Relative host element for the viewport workspace. */
  viewportArea: HTMLElement;
  /** Absolute layer that holds pane chrome containers. */
  viewportPaneGrid: HTMLElement;
  viewports: HTMLElement[];
  toolbar: Toolbar;
  /** Every open Outliner pane. */
  outlinerPanel: PanelOutlinerGroup;
  /** Every open Inspector pane. */
  propertiesPanel: PanelPropertiesGroup;
  /** Layout areas that show the Outliner or the Inspector. */
  panelPanes: AreaPanelRegistry;
  statusBar: StatusBar;
}

/**
 * Builds the editor DOM shell: toolbar, pane grid, status bar, and the Outliner
 * and Inspector groups that layout panes open on demand.
 */
export class BuilderEditorShell {
  /**
   * Builds and appends the full editor shell under the given container.
   *
   * @param editorContainer Root DOM element that receives the shell.
   * @param selectionManager Selection manager for the outliner and properties
   *   panels.
   * @param worldObject Root hierarchy group for the outliner.
   * @param commandStack Undo/redo stack for the properties panel and status
   *   bar.
   * @param gridSnap Grid snap for initial status bar values.
   * @param textureLock Texture lock settings for the properties panel.
   * @param hierarchyReparentHandler Handler for outliner reparent drops.
   * @param outlinerActions Callbacks for outliner context and hierarchy
   *   actions.
   * @param toolbarActions Callbacks for toolbar menus and buttons.
   * @returns Created shell elements and UI components.
   */
  build(
    editorContainer: HTMLElement,
    selectionManager: ManagerSelection,
    worldObject: THREE.Group,
    commandStack: CommandStack,
    gridSnap: GridSnap,
    textureLock: TextureLockSettings,
    hierarchyReparentHandler: HandlerHierarchyReparent,
    outlinerActions: EditorShellOutlinerActions,
    toolbarActions: EditorToolbarActions,
  ): EditorShellElements {
    const toolbarContainer = this.createToolbarContainer(editorContainer);
    const toolbar = new Toolbar(toolbarContainer);
    this.createToolbarButtons(toolbar, toolbarActions);
    const mainLayout = this.createMainLayout(toolbarContainer);
    const viewportShell = this.createViewportShell(mainLayout);
    const viewports = this.createViewportContainers(viewportShell.paneGrid);
    const outlinerPanel = this.createOutliner(selectionManager, worldObject, hierarchyReparentHandler, outlinerActions);
    const propertiesPanel = this.createPropertiesPanel(selectionManager, commandStack, textureLock);
    const panelPanes = this.createPanelPanes(outlinerPanel, propertiesPanel);
    const statusBar = this.createStatusBar(toolbarContainer, gridSnap, commandStack);
    this.registerThemeChromeRefresh(toolbar, outlinerPanel, propertiesPanel, statusBar);
    return {
      toolbarContainer,
      mainLayout,
      viewportArea: viewportShell.host,
      viewportPaneGrid: viewportShell.paneGrid,
      viewports,
      toolbar,
      outlinerPanel,
      propertiesPanel,
      panelPanes,
      statusBar,
    };
  }

  /**
   * Creates the registry for Outliner and Inspector areas and tells it how to
   * open each panel.
   *
   * @param outlinerPanel Outliner group.
   * @param propertiesPanel Inspector group.
   * @returns Panel area registry.
   */
  private createPanelPanes(
    outlinerPanel: PanelOutlinerGroup,
    propertiesPanel: PanelPropertiesGroup,
  ): AreaPanelRegistry {
    const panelPanes = new AreaPanelRegistry();
    panelPanes.contentMountSet(AreaPanelKind.OUTLINER, (body) => outlinerPanel.panelMount(body));
    panelPanes.contentMountSet(AreaPanelKind.INSPECTOR, (body) => propertiesPanel.panelMount(body));
    return panelPanes;
  }

  /**
   * Registers the shell chrome panels with the UI theme refresh registry.
   *
   * @param toolbar Main toolbar.
   * @param outlinerPanel Outliner group.
   * @param propertiesPanel Inspector group.
   * @param statusBar Status bar.
   */
  private registerThemeChromeRefresh(
    toolbar: Toolbar,
    outlinerPanel: PanelOutlinerGroup,
    propertiesPanel: PanelPropertiesGroup,
    statusBar: StatusBar,
  ): void {
    onUiThemeChromeRefresh(() => {
      toolbar.refreshThemeChrome();
      outlinerPanel.refreshThemeChrome();
      propertiesPanel.refreshThemeChrome();
      statusBar.refreshThemeChrome();
    });
  }

  /**
   * Creates and styles the root toolbar container element.
   *
   * @param editorContainer Root editor container.
   * @returns The toolbar container element.
   */
  private createToolbarContainer(editorContainer: HTMLElement): HTMLElement {
    const toolbarContainer = document.createElement('div');
    toolbarContainer.style.display = 'flex';
    toolbarContainer.style.flexDirection = 'column';
    toolbarContainer.style.width = '100%';
    toolbarContainer.style.height = '100%';
    editorContainer.appendChild(toolbarContainer);
    return toolbarContainer;
  }

  /**
   * Creates and styles the main horizontal flex layout element.
   *
   * @param toolbarContainer Parent flex column that receives the layout.
   * @returns The main layout element.
   */
  private createMainLayout(toolbarContainer: HTMLElement): HTMLElement {
    const mainLayout = document.createElement('div');
    mainLayout.style.display = 'flex';
    mainLayout.style.flex = '1';
    mainLayout.style.overflow = 'hidden';
    toolbarContainer.appendChild(mainLayout);
    return mainLayout;
  }

  /**
   * Creates the viewport workspace host and appends the absolute pane grid
   * overlay under the main layout.
   *
   * @param mainLayout Parent layout that receives the host.
   * @returns Host element and nested pane grid layer.
   */
  private createViewportShell(mainLayout: HTMLElement): { host: HTMLElement; paneGrid: HTMLElement } {
    const host = this.createViewportHost();
    const paneGrid = this.createViewportPaneGrid();
    host.appendChild(paneGrid);
    mainLayout.appendChild(host);
    return { host, paneGrid };
  }

  /**
   * Creates and styles the relative viewport workspace host element.
   *
   * @returns Viewport workspace host element.
   */
  private createViewportHost(): HTMLElement {
    const host = document.createElement('div');
    viewportWorkspaceHostApply(host);
    host.style.flex = '1';
    host.style.minWidth = '0';
    host.style.minHeight = '0';
    return host;
  }

  /**
   * Creates and styles the absolute full-inset pane layer element.
   *
   * @returns Pane layer element.
   */
  private createViewportPaneGrid(): HTMLElement {
    const paneGrid = document.createElement('div');
    paneGrid.classList.add('editor-viewport-pane-grid');
    paneGrid.style.position = 'absolute';
    paneGrid.style.inset = '0';
    paneGrid.style.display = 'block';
    paneGrid.style.boxSizing = 'border-box';
    paneGrid.style.zIndex = '1';
    return paneGrid;
  }

  /**
   * Creates seed pane containers for top, front, side, and perspective areas.
   *
   * @param paneGrid Absolute layer that receives the containers.
   * @returns Containers ordered top, front, side, perspective.
   */
  private createViewportContainers(paneGrid: HTMLElement): HTMLElement[] {
    return [
      this.createContainer(paneGrid, 'pane_top'),
      this.createContainer(paneGrid, 'pane_front'),
      this.createContainer(paneGrid, 'pane_side'),
      this.createContainer(paneGrid, 'pane_perspective'),
    ];
  }

  /**
   * Creates a viewport container element for an area id.
   *
   * @param paneGrid Parent pane layer.
   * @param areaId Stable area / pane id.
   * @returns The created container element.
   */
  private createContainer(paneGrid: HTMLElement, areaId: string): HTMLElement {
    const el = document.createElement('div');
    el.dataset['areaId'] = areaId;
    el.classList.add('editor-area-pane');
    el.style.position = 'absolute';
    el.style.overflow = 'hidden';
    el.style.background = 'transparent';
    paneGrid.appendChild(el);
    return el;
  }

  /**
   * Creates the Outliner group and registers context callbacks.
   *
   * @param selectionManager Selection manager for the panel.
   * @param worldObject Root hierarchy group for the panel.
   * @param hierarchyReparentHandler Reparent drop handler to wire.
   * @param outlinerActions Outliner action callbacks to register.
   * @returns Configured Outliner group.
   */
  private createOutliner(
    selectionManager: ManagerSelection,
    worldObject: THREE.Group,
    hierarchyReparentHandler: HandlerHierarchyReparent,
    outlinerActions: EditorShellOutlinerActions,
  ): PanelOutlinerGroup {
    const outlinerPanel = new PanelOutlinerGroup(selectionManager, worldObject);
    outlinerPanel.setContextCallbacks(
      (mesh) => outlinerActions.onDuplicateFromOutliner(mesh),
      (mesh) => outlinerActions.onDeleteFromOutliner(mesh),
    );
    outlinerPanel.setGroupCallback((objects) => outlinerActions.onGroupFromOutliner(objects));
    outlinerPanel.setUngroupCallback((group) => outlinerActions.onUngroupFromOutliner(group));
    outlinerPanel.setRenameCallback((obj, newName) => outlinerActions.onRenameFromOutliner(obj, newName));
    outlinerPanel.setVisibilityCallback((obj) => outlinerActions.onToggleVisibilityFromOutliner(obj));
    outlinerPanel.setLockCallback((obj) => outlinerActions.onToggleLockFromOutliner(obj));
    hierarchyReparentHandler.setSyncViewports(() => outlinerActions.syncViewports());
    hierarchyReparentHandler.setRefreshOutliner(() => outlinerActions.refreshOutliner());
    hierarchyReparentHandler.setShowStatus((message) => outlinerActions.showStatusMessage(message));
    outlinerPanel.setReparentCallback((dragged, target, placement) =>
      outlinerActions.reparentFromDrop(dragged, target, placement),
    );
    return outlinerPanel;
  }

  /**
   * Creates the Inspector group and wires command stack and texture lock.
   *
   * @param selectionManager Selection manager for the Inspectors.
   * @param commandStack Undo stack for property edits.
   * @param textureLock Texture lock settings for the Inspectors.
   * @returns Configured Inspector group.
   */
  private createPropertiesPanel(
    selectionManager: ManagerSelection,
    commandStack: CommandStack,
    textureLock: TextureLockSettings,
  ): PanelPropertiesGroup {
    const propertiesPanel = new PanelPropertiesGroup(selectionManager);
    propertiesPanel.setCommandStack(commandStack);
    propertiesPanel.setTextureLockSettings(textureLock);
    return propertiesPanel;
  }

  /**
   * Creates the status bar and binds command stack updates to it.
   *
   * @param toolbarContainer Parent flex column.
   * @param gridSnap Snap source for initial status values.
   * @param commandStack Undo stack for count updates.
   * @returns Configured StatusBar.
   */
  private createStatusBar(toolbarContainer: HTMLElement, gridSnap: GridSnap, commandStack: CommandStack): StatusBar {
    const statusBar = new StatusBar(toolbarContainer);
    statusBar.setUndoRedoCounts(0, 0);
    statusBar.setTransformMode('Bounds');
    statusBar.setSnapInterval(gridSnap.getInterval());
    statusBar.setSnapStatus(gridSnap.isEnabled());
    commandStack.onStackChanged((undoCount, redoCount) => {
      statusBar.setUndoRedoCounts(undoCount, redoCount);
    });
    return statusBar;
  }

  /**
   * Populates the toolbar with menus, history, snap, and panel toggle controls.
   *
   * @param toolbar Toolbar instance to populate.
   * @param actions Callbacks for each toolbar control.
   */
  private createToolbarButtons(toolbar: Toolbar, actions: EditorToolbarActions): void {
    this.addMenuControls(toolbar, actions);
    this.addHistoryControls(toolbar, actions);
    this.addSnapControls(toolbar, actions);
    this.addPanelToggleControls(toolbar, actions);
  }

  /**
   * Adds primary menu dropdowns (File, Edit, Add, CSG).
   *
   * @param toolbar Toolbar instance to populate.
   * @param actions Callbacks for each toolbar control.
   */
  private addMenuControls(toolbar: Toolbar, actions: EditorToolbarActions): void {
    this.addFileMenu(toolbar, actions);
    this.addEditMenu(toolbar, actions);
    this.addAddMenu(toolbar, actions);
    this.addCsgMenu(toolbar, actions);
  }

  /**
   * Adds the File menu with New, Save/Load, the Import submenu and Export.
   *
   * @param toolbar Toolbar instance to populate.
   * @param actions Callbacks for each toolbar control.
   */
  private addFileMenu(toolbar: Toolbar, actions: EditorToolbarActions): void {
    toolbar.addDropdown('File', this.buildFileMenuEntries(actions), false);
  }

  /**
   * Builds declarative File menu entries.
   *
   * @param actions Toolbar action callbacks.
   * @returns File menu entries.
   */
  private buildFileMenuEntries(actions: EditorToolbarActions) {
    return [
      { label: 'New', onClick: () => actions.onNewScene() },
      { kind: 'separator' as const },
      {
        label: 'Save',
        onClick: () => actions.onSaveScene(),
        shortcut: () => actions.getShortcutLabel('save'),
      },
      { label: 'Save As…', onClick: () => actions.onSaveSceneAs() },
      {
        label: 'Load…',
        onClick: () => actions.onLoadScene(),
        shortcut: () => actions.getShortcutLabel('load'),
      },
      {
        kind: 'submenu' as const,
        label: 'Recent',
        children: [],
        childrenLive: () => actions.recentSceneEntries(),
        isVisible: () => actions.recentSceneEntries().length > 0,
      },
      { kind: 'separator' as const },
      {
        label: 'Level History\u2026',
        onClick: () => actions.onOpenLevelHistory(),
        isEnabled: () => actions.isLevelHistoryEnabled(),
      },
      { kind: 'separator' as const },
      this.buildFileImportSubmenu(actions),
      {
        label: 'Export…',
        onClick: () => actions.onExportModel(),
        shortcut: () => actions.getShortcutLabel('export_model'),
      },
    ];
  }

  /**
   * Builds the File → Import submenu entry.
   *
   * @param actions Toolbar action callbacks.
   * @returns Submenu entry.
   */
  private buildFileImportSubmenu(actions: EditorToolbarActions) {
    return {
      kind: 'submenu' as const,
      label: 'Import',
      children: [
        {
          label: 'Valve Map Format 2006 (.vmf)…',
          onClick: () => actions.onImportVmf(),
        },
        {
          label: 'Wavefront OBJ (.obj)…',
          onClick: () => actions.onImportObj(),
        },
        {
          label: 'glTF Binary (.glb)…',
          onClick: () => actions.onImportGlb(),
        },
        {
          label: 'Autodesk FBX (.fbx)…',
          onClick: () => actions.onImportFbx(),
        },
      ],
    };
  }

  /**
   * Adds the Edit menu (delete, duplicate, copy, paste, group, ungroup).
   *
   * @param toolbar Toolbar instance to populate.
   * @param actions Callbacks for each toolbar control.
   */
  private addEditMenu(toolbar: Toolbar, actions: EditorToolbarActions): void {
    toolbar.addDropdown('Edit', [
      { label: 'Delete', onClick: () => actions.onDeleteSelected() },
      { label: 'Duplicate', onClick: () => actions.onDuplicateSelected() },
      { label: 'Copy (Ctrl+C)', onClick: () => actions.onCopySelected() },
      { label: 'Paste (Ctrl+V)', onClick: () => actions.onPasteClipboard() },
      { label: 'Group', onClick: () => actions.onGroupSelected() },
      { label: 'Ungroup', onClick: () => actions.onUngroupSelected() },
    ]);
  }

  /**
   * Adds the Add menu for primitives and solid models.
   *
   * @param toolbar Toolbar instance to populate.
   * @param actions Callbacks for each toolbar control.
   */
  private addAddMenu(toolbar: Toolbar, actions: EditorToolbarActions): void {
    toolbar.addDropdown('Add', createAddMenuEntries(actions));
  }

  /**
   * Adds the CSG boolean menu with enable gates.
   *
   * @param toolbar Toolbar instance to populate.
   * @param actions Callbacks for each toolbar control.
   */
  private addCsgMenu(toolbar: Toolbar, actions: EditorToolbarActions): void {
    toolbar.addDropdown('CSG', [
      {
        label: 'Union',
        onClick: () => actions.onCsgUnion(),
        isEnabled: () => actions.canRunCsgBoolean(),
      },
      {
        label: 'Subtract',
        onClick: () => actions.onCsgSubtract(),
        isEnabled: () => actions.canRunCsgBoolean(),
      },
      {
        label: 'Intersect',
        onClick: () => actions.onCsgIntersect(),
        isEnabled: () => actions.canRunCsgBoolean(),
      },
    ]);
  }

  /**
   * Adds undo/redo icon controls.
   *
   * @param toolbar Toolbar instance to populate.
   * @param actions Callbacks for each toolbar control.
   */
  private addHistoryControls(toolbar: Toolbar, actions: EditorToolbarActions): void {
    toolbar.addSeparator();
    toolbar.addIconButton('Undo', ToolbarIcons.undo(), () => actions.onUndo());
    toolbar.addIconButton('Redo', ToolbarIcons.redo(), () => actions.onRedo());
  }

  /**
   * Adds snap interval, transform-space, and UV lock controls.
   *
   * @param toolbar Toolbar instance to populate.
   * @param actions Callbacks for each toolbar control.
   */
  private addSnapControls(toolbar: Toolbar, actions: EditorToolbarActions): void {
    toolbar.addSeparator();
    toolbar.addIconButton('Snap', ToolbarIcons.snap(), () => actions.onToggleSnap());
    toolbar.setButtonActiveByLabel('Snap', actions.isUserSnapEnabled());
    toolbar.addButton('Vertex', () => actions.onToggleSnapVertex()).title = 'Snap to vertices while moving';
    toolbar.addButton('Edge', () => actions.onToggleSnapEdge()).title = 'Snap to edges while moving';
    toolbar.addButton('Face', () => actions.onToggleSnapFace()).title = 'Snap to faces while moving';
    toolbar.addButton('−', () => actions.onSnapIntervalBackward()).title = 'Decrease snap interval';
    toolbar.addButton('+', () => actions.onSnapIntervalForward()).title = 'Increase snap interval';
    toolbar.addSeparator();
    toolbar.addButton('Global', () => actions.onSetTransformSpaceGlobal()).title = 'Gizmo axes: world (global)';
    toolbar.addButton('Local', () => actions.onSetTransformSpaceLocal()).title = 'Gizmo axes: object local';
    this.applyTransformSpaceButtonState(toolbar, actions.isTransformSpaceLocal());
    toolbar.addSeparator();
    toolbar.addButton('Pos Lock', () => actions.onTogglePositionLock()).title =
      'Position lock: UVs stick when moving/rotating (off = world slide)';
    toolbar.setButtonActiveByLabel('Pos Lock', actions.isPositionLockEnabled());
    toolbar.addButton('Stretch Lock', () => actions.onToggleStretchLock()).title =
      'Stretch lock: UVs stretch when scaling (off = tile density)';
    toolbar.setButtonActiveByLabel('Stretch Lock', actions.isStretchLockEnabled());
  }

  /**
   * Highlights Global or Local according to the current transform space.
   *
   * @param toolbar Toolbar with Global/Local buttons.
   * @param isLocal Whether local space is active.
   */
  private applyTransformSpaceButtonState(toolbar: Toolbar, isLocal: boolean): void {
    toolbar.setButtonActiveByLabel('Global', !isLocal);
    toolbar.setButtonActiveByLabel('Local', isLocal);
  }

  /**
   * Adds floating panel toggle icons (UV, textures), About, Audio next to the
   * Debug Menu, then a trailing spacer and MCP on the far right.
   *
   * @param toolbar Toolbar instance to populate.
   * @param actions Callbacks for each toolbar control.
   */
  private addPanelToggleControls(toolbar: Toolbar, actions: EditorToolbarActions): void {
    toolbar.addSeparator();
    toolbar.addIconButton('UV Editor', ToolbarIcons.uvEditor(), () => actions.onToggleUvEditor());
    toolbar.addIconButton('Texture Browser', ToolbarIcons.textureBrowser(), () => actions.onToggleTextureBrowser());
    toolbar.addIconButton('Solid Model', ToolbarIcons.solidModel(), () => actions.onToggleSolidModelPanel());
    toolbar.addIconButton('Settings', ToolbarIcons.settings(), () => actions.onToggleSettingsDialog());
    toolbar.addSeparator();
    toolbar.addIconButton('Documentation', ToolbarIcons.documentation(), () => actions.onOpenDocumentation());
    toolbar.addIconButton('About', ToolbarIcons.about(), () => actions.onOpenAboutDialog());
    toolbar.addIconButton('Detached Viewport', ToolbarIcons.detachedViewport(), () => actions.onOpenDetachedViewport());
    toolbar.addIconButton('Debug Menu', ToolbarIcons.aiCaptureDebug(), () =>
      actions.onToggleAiCaptureDebugPanel(),
    ).title = 'Debug Menu: AI view_capture images, image handles, memory';
    toolbar.addSeparator();
    const audioButton = toolbar.addButton('Audio', () => actions.onToggleAudio());
    audioButton.title = 'Editor sound feedback';
    audioButton.setAttribute('aria-label', 'Audio');
    toolbar.setButtonActiveByLabel('Audio', actions.isAudioEnabled());
    toolbar.addTrailingSpacer();
    toolbar.addIconButton('MCP', ToolbarIcons.mcp(), () => actions.onOpenMcpDialog()).title =
      'MCP server (orange when running)';
    toolbar.setButtonActiveByLabel('MCP', false);
  }
}
