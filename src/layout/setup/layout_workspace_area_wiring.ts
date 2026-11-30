import type { ViewportEditor } from '@/viewports/core/viewport_editor.js';
import type { ViewportKind } from '@/viewports/core/viewport_kind.js';
import { isAreaPanelKind, type AreaPaneKind, type AreaPanelKind } from '@/layout/area/area_pane_kind.js';
import { createAreaLeafPayload } from '@/layout/area/area_editor_type.js';
import { WorkspaceSwitcherBar } from '@/ui/workspace/workspace_switcher_bar.js';
import type { WorkspaceDefinition } from '@/layout/workspace/workspace_definition.js';
import { ControllerWorkspace } from '@/layout/workspace/controller_workspace.js';
import type { WorkspaceStore } from '@/layout/workspace/workspace_store.js';
import { AreaLayoutInteraction } from '@/layout/area/area_layout_interaction.js';
import type { ControllerAreaLayout } from '@/layout/area/controller_area_layout.js';
import type { ViewportRegistry } from '@/layout/viewport/viewport_registry.js';
import type { ViewportPane } from '@/layout/viewport/viewport_pane.js';
import {
  syncActivePanesFromVisibleLayout,
  wirePanelPaneToolbar,
  wireReplacedPane,
  wireToolbarForPane,
} from '@/layout/setup/layout_viewport_chrome.js';
import { areEditorStorageWritesSuppressed } from '@/settings/storage/clear_editor_storage.js';

/**
 * Host surface required to wire area tiling interaction and the workspace
 * switcher bar into the layout core without growing the core file further.
 * Mutable fields are read through getters so snapshots stay live.
 */
export interface WorkspaceAreaWiringHost {
  getToolbarContainer(): HTMLElement;
  getViewportArea(): HTMLElement;
  getViewportPaneGrid(): HTMLElement;
  getWorkspaceStore(): WorkspaceStore;
  getWorkspaceController(): ControllerWorkspace | null;
  getWorkspaceSwitcherBar(): WorkspaceSwitcherBar | null;
  getAreaLayoutInteraction(): AreaLayoutInteraction | null;
  getViewportRegistry(): ViewportRegistry;
  getAreaLayoutController(): ControllerAreaLayout;
  setWorkspaceController(controller: ControllerWorkspace | null): void;
  setWorkspaceSwitcherBar(bar: WorkspaceSwitcherBar | null): void;
  setAreaLayoutInteraction(interaction: AreaLayoutInteraction | null): void;
  openDetachedViewport(viewportKind: ViewportKind): boolean;
  getViewportChromeHost(): Parameters<typeof wireReplacedPane>[0];
  resizeAll(): void;
  refreshNamedViewportFields(): void;
  rewireAfterAreaStructureChange(): void;
}

/**
 * Creates the workspace controller and switcher bar, then applies the active
 * workspace layout.
 *
 * @param host Layout wiring host.
 */
export function wireWorkspaceSystem(host: WorkspaceAreaWiringHost): void {
  const controller = new ControllerWorkspace(
    host.getWorkspaceStore(),
    host.getAreaLayoutController(),
    host.getViewportRegistry(),
    createStructureCallbacks(host),
    host.getViewportChromeHost().viewportPaneLayout.getPanelPanes(),
  );
  host.setWorkspaceController(controller);
  host.getWorkspaceSwitcherBar()?.dispose();
  const switcherBar = new WorkspaceSwitcherBar(host.getToolbarContainer(), createSwitcherActions(host));
  host.setWorkspaceSwitcherBar(switcherBar);
  insertWorkspaceSwitcherBeforeMainLayout(host);
  controller.applyActiveWorkspace({ restoreCameras: false });
  refreshWorkspaceSwitcherBar(host);
  registerWorkspaceLayoutPageHidePersistence(host);
}

/**
 * Persists the active workspace layout when the editor page unloads so split,
 * join, and kind edits are not lost on refresh.
 *
 * @param host Layout wiring host.
 */
function registerWorkspaceLayoutPageHidePersistence(host: WorkspaceAreaWiringHost): void {
  if (typeof window === 'undefined') return;
  const persist = () => {
    if (areEditorStorageWritesSuppressed()) return;
    host.getWorkspaceController()?.persistCurrentIntoActive();
  };
  window.addEventListener('pagehide', persist);
  window.addEventListener('beforeunload', persist);
}

/**
 * Builds switcher callbacks that mutate the store/controller and refresh tabs.
 *
 * @param host Layout wiring host.
 * @returns Switcher action bag.
 */
function createSwitcherActions(host: WorkspaceAreaWiringHost) {
  return {
    onSelectWorkspace: (id: string) => {
      const previousId = host.getWorkspaceStore().getActiveWorkspaceId();
      host.getWorkspaceController()?.switchTo(id);
      if (previousId !== id) refreshWorkspaceSwitcherBar(host);
    },
    onAddPresetWorkspace: (template: WorkspaceDefinition) => {
      host.getWorkspaceController()?.addFromPreset(template);
      refreshWorkspaceSwitcherBar(host);
    },
    onDuplicateCurrent: () => {
      host.getWorkspaceController()?.addFromCurrent('Workspace');
      refreshWorkspaceSwitcherBar(host);
    },
    onDeleteWorkspace: (id: string) => {
      host.getWorkspaceController()?.deleteWorkspace(id);
      refreshWorkspaceSwitcherBar(host);
    },
    onRenameWorkspace: (id: string, name: string) => {
      host.getWorkspaceController()?.renameWorkspace(id, name);
    },
    onReorderWorkspace: (id: string, toIndex: number) => {
      host.getWorkspaceController()?.moveWorkspace(id, toIndex);
      refreshWorkspaceSwitcherBar(host);
    },
  };
}

/**
 * Places the workspace switcher between the toolbar and the main layout row.
 *
 * @param host Layout wiring host.
 */
export function insertWorkspaceSwitcherBeforeMainLayout(host: WorkspaceAreaWiringHost): void {
  const bar = host.getWorkspaceSwitcherBar()?.getElement();
  if (!bar) return;
  const mainLayout = host.getViewportArea().parentElement;
  if (!mainLayout || mainLayout.parentElement !== host.getToolbarContainer()) return;
  host.getToolbarContainer().insertBefore(bar, mainLayout);
}

/**
 * Rebuilds workspace switcher tabs from the store.
 *
 * @param host Layout wiring host.
 */
export function refreshWorkspaceSwitcherBar(host: WorkspaceAreaWiringHost): void {
  const switcherBar = host.getWorkspaceSwitcherBar();
  if (!switcherBar) return;
  const store = host.getWorkspaceStore();
  switcherBar.setWorkspaces(store.getWorkspaces(), store.getActiveWorkspaceId());
}

/**
 * Wires splitters and corner gestures after the registry exists.
 *
 * @param host Layout wiring host.
 */
export function wireAreaLayoutInteraction(host: WorkspaceAreaWiringHost): void {
  host.getAreaLayoutInteraction()?.dispose();
  const interaction = new AreaLayoutInteraction(host.getViewportPaneGrid(), host.getAreaLayoutController(), {
    ...createStructureCallbacks(host),
    onDetachArea: (viewportKind) => host.openDetachedViewport(viewportKind),
    onGeometryChanged: () => {
      host.resizeAll();
      host.getWorkspaceController()?.persistCurrentIntoActive();
    },
  });
  host.setAreaLayoutInteraction(interaction);
}

/**
 * Creates a pane for a newly added area and attaches chrome: a 3D viewport in
 * the viewport registry, or an Outliner / Inspector in the panel registry.
 *
 * @param host Layout wiring host.
 * @param areaId New area id.
 * @param container Pane host element.
 * @param kind 3D view or panel kind to create.
 */
export function handleAreaLayoutAreaAdded(
  host: WorkspaceAreaWiringHost,
  areaId: string,
  container: HTMLElement,
  kind: AreaPaneKind,
): void {
  if (isAreaPanelKind(kind)) {
    panelPaneAdd(host, areaId, container, kind);
    return;
  }
  viewportPaneAdd(host, areaId, container, kind);
}

/**
 * Opens an Outliner or Inspector pane in an area and wires its title bar.
 *
 * @param host Layout wiring host.
 * @param areaId Area id.
 * @param container Pane host element.
 * @param kind Panel kind.
 */
function panelPaneAdd(
  host: WorkspaceAreaWiringHost,
  areaId: string,
  container: HTMLElement,
  kind: AreaPanelKind,
): void {
  const chromeHost = host.getViewportChromeHost();
  const panelPanes = chromeHost.viewportPaneLayout.getPanelPanes();
  if (panelPanes.getPaneById(areaId)?.getKind() === kind) return;
  wirePanelPaneToolbar(chromeHost, panelPanes.addPane(areaId, container, kind));
}

/**
 * Creates a 3D viewport pane in an area and attaches chrome.
 *
 * @param host Layout wiring host.
 * @param areaId Area id.
 * @param container Pane host element.
 * @param viewportKind Viewport kind to create.
 */
function viewportPaneAdd(
  host: WorkspaceAreaWiringHost,
  areaId: string,
  container: HTMLElement,
  viewportKind: ViewportKind,
): void {
  if (host.getViewportRegistry().getPaneById(areaId)) return;
  const pane = host.getViewportRegistry().addPaneWithKind(areaId, container, viewportKind);
  const viewport = pane.getViewport();
  if (!viewport) return;
  wireReplacedPane(host.getViewportChromeHost(), pane, viewport);
}

/**
 * Removes the pane of an area that was joined, detached or switched to another
 * kind.
 *
 * @param host Layout wiring host.
 * @param areaId Removed area id.
 */
export function handleAreaLayoutAreaRemoved(host: WorkspaceAreaWiringHost, areaId: string): void {
  host.getViewportRegistry().removePane(areaId);
  host.getViewportChromeHost().viewportPaneLayout.getPanelPanes().removePane(areaId);
}

/**
 * Rebinds tools, rulers, and chrome after a structural area mutation.
 *
 * @param host Layout wiring host.
 */
export function handleAreaLayoutStructureChanged(host: WorkspaceAreaWiringHost): void {
  host.refreshNamedViewportFields();
  syncActivePanesFromVisibleLayout(host.getViewportChromeHost());
  host
    .getViewportRegistry()
    .getPanes()
    .forEach((pane: ViewportPane) => {
      const viewport = pane.getViewport();
      if (!viewport) return;
      wireToolbarForPane(host.getViewportChromeHost(), pane, viewport as ViewportEditor);
    });
  host.rewireAfterAreaStructureChange();
  host.getWorkspaceController()?.persistCurrentIntoActive();
}

/**
 * Replaces the live pane kind when a workspace layout carries a different kind
 * for an existing area id (e.g. dual layout with TOP after a previous FRONT, or
 * an Outliner where a 3D view was).
 *
 * @param host Layout wiring host.
 * @param areaId Area / pane id.
 * @param kind Kind from the applied layout.
 */
export function handleAreaLayoutAreaKindChanged(
  host: WorkspaceAreaWiringHost,
  areaId: string,
  kind: AreaPaneKind,
): void {
  const pane = host.getViewportRegistry().getPaneById(areaId);
  if (!pane || isAreaPanelKind(kind)) {
    areaPaneRecreate(host, areaId, kind);
    return;
  }
  viewportPaneKindReplace(host, areaId, kind);
}

/**
 * Switches an area to another kind on user request (type menu), keeping its
 * place in the layout, then rewires and saves the workspace.
 *
 * @param host Layout wiring host.
 * @param areaId Area id.
 * @param kind New 3D view or panel kind.
 */
export function areaPaneKindReplace(host: WorkspaceAreaWiringHost, areaId: string, kind: AreaPaneKind): void {
  if (!host.getAreaLayoutController().setAreaPaneKind(areaId, kind)) return;
  areaPaneRecreate(host, areaId, kind);
  handleAreaLayoutStructureChanged(host);
}

/**
 * Closes whatever an area shows and opens a pane of another kind in a fresh
 * container, so no chrome of the old kind stays behind.
 *
 * @param host Layout wiring host.
 * @param areaId Area id.
 * @param kind New kind.
 */
function areaPaneRecreate(host: WorkspaceAreaWiringHost, areaId: string, kind: AreaPaneKind): void {
  handleAreaLayoutAreaRemoved(host, areaId);
  const controller = host.getAreaLayoutController();
  controller.getLayoutDom().removeContainer(areaId);
  const container = controller.getLayoutDom().ensureContainer(createAreaLeafPayload(areaId, kind));
  controller.apply();
  handleAreaLayoutAreaAdded(host, areaId, container, kind);
}

/**
 * Swaps the 3D view kind of an existing viewport pane in place.
 *
 * @param host Layout wiring host.
 * @param areaId Area / pane id.
 * @param viewportKind New viewport kind.
 */
function viewportPaneKindReplace(host: WorkspaceAreaWiringHost, areaId: string, viewportKind: ViewportKind): void {
  const pane = host.getViewportRegistry().getPaneById(areaId);
  if (!pane || pane.getKind() === viewportKind) return;
  const created = host.getViewportRegistry().replaceKind(areaId, viewportKind);
  if (!created) return;
  wireReplacedPane(host.getViewportChromeHost(), pane, created);
}

/**
 * Shared structure callbacks for workspace controller and area interaction.
 *
 * @param host Layout wiring host.
 * @returns Callback bag.
 */
function createStructureCallbacks(host: WorkspaceAreaWiringHost) {
  return {
    onAreaAdded: (areaId: string, container: HTMLElement, kind: AreaPaneKind) =>
      handleAreaLayoutAreaAdded(host, areaId, container, kind),
    onAreaRemoved: (areaId: string) => handleAreaLayoutAreaRemoved(host, areaId),
    onAreaKindChanged: (areaId: string, kind: AreaPaneKind) => handleAreaLayoutAreaKindChanged(host, areaId, kind),
    onStructureChanged: () => handleAreaLayoutStructureChanged(host),
  };
}
