import type * as THREE from 'three';
import type { GizmoTransform } from '@/transform/gizmo/gizmo_transform.js';
import type { ViewportEditor } from '@/viewports/core/viewport_editor.js';
import { getGizmoPlaneForKind } from '@/viewports/core/viewport_editor.js';
import { ViewportKind, getViewportKindDisplayLabel } from '@/viewports/core/viewport_kind.js';
import { AREA_PANE_KIND_MENU_ORDER, isAreaPanelKind, type AreaPaneKind } from '@/layout/area/area_pane_kind.js';
import type { AreaPanelPane } from '@/layout/panel/area_panel_pane.js';
import type { ViewportToolbar } from '@/ui/viewport_chrome/viewport_toolbar.js';
import type { ViewportPane } from '@/layout/viewport/viewport_pane.js';
import type { ViewportPaneLayout } from '@/layout/viewport/viewport_pane_layout.js';
import type { ViewportRegistry } from '@/layout/viewport/viewport_registry.js';
import type { ManagerViewportSync } from '@/layout/viewport/manager_viewport_sync.js';
import type { ControllerSelectionVisual } from '@/selection/object/controller_selection_visual.js';
import type { BridgeTransformInteraction } from '@/tools/bridge/bridge_transform_interaction.js';
import type { CoordinatorShadingMode } from '@/navigation/camera/coordinator_shading_mode.js';
import type { CoordinatorFaceMode } from '@/tools/face/coordinator_face_mode.js';
import type { HandlerClipPlane } from '@/tools/clip_plane/handler_clip_plane.js';

/** Host surface for viewport maximize and type-menu chrome. */
export interface LayoutViewportChromeHost {
  viewportRegistry: ViewportRegistry;
  viewportPaneLayout: ViewportPaneLayout;
  viewportSyncManager: ManagerViewportSync;
  worldObject: THREE.Group;
  transformGizmo: GizmoTransform;
  selectionVisualController: ControllerSelectionVisual | undefined;
  transformInteractionBridge: BridgeTransformInteraction | undefined;
  shadingModeCoordinator: CoordinatorShadingMode | undefined;
  faceModeCoordinator: CoordinatorFaceMode | undefined;
  clipPlaneHandler: HandlerClipPlane | null;
  resizeAll(): void;
  attachCadRulers(): void;
  refreshNamedViewportFields(): void;
  showStatusMessage(message: string): void;
  /**
   * Writes the live area tree (including viewport kinds) into the active
   * workspace and persists it.
   */
  persistActiveWorkspaceLayout(): void;
  /**
   * Switches an area to another kind when the switch involves a panel (Outliner
   * or Inspector), rebuilding the pane in place.
   *
   * @param paneId Area / pane id.
   * @param kind New kind.
   */
  replaceAreaPaneKind(paneId: string, kind: AreaPaneKind): void;
}

/**
 * Wires maximize/restore actions on all viewport overlay toolbars.
 *
 * @param host Layout chrome host.
 */
export function setupViewportMaximizeControls(host: LayoutViewportChromeHost): void {
  host.viewportRegistry.getPanes().forEach((pane) => {
    const viewport = pane.getViewport();
    if (!viewport) return;
    viewport.getViewportToolbar().setOnToggleMaximize(() => {
      toggleMaximizeForPane(host, pane.getId());
    });
  });
}

/**
 * Syncs registry active flags from classic grid slot names (top/front/side/
 * perspective).
 *
 * @param host Layout chrome host.
 * @param slots Visible slot names from the pane layout.
 */
export function syncActivePanesFromSlots(host: LayoutViewportChromeHost, slots: readonly string[]): void {
  const slotToIndex: Record<string, number> = {
    top: 0,
    front: 1,
    side: 2,
    perspective: 3,
  };
  const activeIds = slots
    .map((slot) => host.viewportRegistry.getPaneByIndex(slotToIndex[slot] ?? -1)?.getId())
    .filter((id): id is string => typeof id === 'string');
  if (activeIds.length > 0) {
    host.viewportRegistry.setActivePaneIds(activeIds);
  }
}

/**
 * Marks only layout-visible areas active so multi-view does not prepare or draw
 * hidden panes. When maximized, the display tree has a single leaf, so only
 * that pane stays in the render list.
 *
 * @param host Layout chrome host.
 */
export function syncActivePanesFromVisibleLayout(host: LayoutViewportChromeHost): void {
  const placements = host.viewportPaneLayout.getAreaLayoutController().getPlacements();
  const activeIds = placements.map((placement) => placement.payload.areaId);
  if (activeIds.length === 0) {
    host.viewportRegistry.activateAllPanes();
    return;
  }
  host.viewportRegistry.setActivePaneIds(activeIds);
}

/**
 * Maximizes a pane by area/pane id (deactivates siblings so they are not
 * rendered), or restores the full layout when the same pane is toggled again.
 *
 * @param host Layout chrome host.
 * @param paneId Stable area / registry pane id.
 */
export function toggleMaximizeForPane(host: LayoutViewportChromeHost, paneId: string): void {
  const controller = host.viewportPaneLayout.getAreaLayoutController();
  const maximizedAreaId = controller.toggleMaximized(paneId);
  syncActivePanesFromVisibleLayout(host);
  updateMaximizeToolbarState(host, maximizedAreaId);
  host.resizeAll();
}

/**
 * Updates maximize/restore button appearance on every pane toolbar.
 *
 * @param host Layout chrome host.
 * @param maximizedAreaId Maximized area id, or null when restored.
 */
function updateMaximizeToolbarState(host: LayoutViewportChromeHost, maximizedAreaId: string | null): void {
  host.viewportRegistry.getPanes().forEach((pane) => {
    pane
      .getViewport()
      ?.getViewportToolbar()
      .setMaximized(pane.getId() === maximizedAreaId);
  });
  host.viewportPaneLayout
    .getPanelPanes()
    .getPanes()
    .forEach((pane) => pane.getToolbar().setMaximized(pane.getId() === maximizedAreaId));
}

/**
 * Wires the viewport kind dropdown on every live toolbar.
 *
 * @param host Layout chrome host.
 */
export function setupViewportTypeMenus(host: LayoutViewportChromeHost): void {
  host.viewportRegistry.getPanes().forEach((pane) => {
    const viewport = pane.getViewport();
    if (!viewport) return;
    wireTypeMenuForPane(host, pane.getId(), pane.getKind(), viewport.getViewportToolbar());
  });
}

/**
 * Wires a pane title bar's type menu: every 3D view and panel kind, with the
 * current kind marked.
 *
 * @param host Layout chrome host.
 * @param paneId Area / pane id.
 * @param kind Kind the pane shows now.
 * @param toolbar Pane title bar.
 */
function wireTypeMenuForPane(
  host: LayoutViewportChromeHost,
  paneId: string,
  kind: AreaPaneKind,
  toolbar: ViewportToolbar,
): void {
  toolbar.setTypeMenuKinds(AREA_PANE_KIND_MENU_ORDER);
  toolbar.setViewportKind(kind);
  toolbar.setOnViewportKindChange((nextKind) => onViewportKindChange(host, paneId, nextKind));
}

/**
 * Wires the type menu and maximize button of an Outliner or Inspector pane.
 *
 * @param host Layout chrome host.
 * @param pane Panel pane.
 */
export function wirePanelPaneToolbar(host: LayoutViewportChromeHost, pane: AreaPanelPane): void {
  const toolbar = pane.getToolbar();
  wireTypeMenuForPane(host, pane.getId(), pane.getKind(), toolbar);
  toolbar.setOnToggleMaximize(() => toggleMaximizeForPane(host, pane.getId()));
  const maximizedId = host.viewportPaneLayout.getAreaLayoutController().getMaximizedAreaId();
  toolbar.setMaximized(pane.getId() === maximizedId);
}

/**
 * Switches a pane to the kind picked in its type menu. Between two 3D views
 * only the viewport instance is replaced; a switch to or from a panel rebuilds
 * the pane.
 *
 * @param host Layout chrome host.
 * @param paneId Target pane id.
 * @param kind Desired kind.
 */
export function onViewportKindChange(host: LayoutViewportChromeHost, paneId: string, kind: AreaPaneKind): void {
  const viewportPane = host.viewportRegistry.getPaneById(paneId);
  const liveKind = viewportPane?.getKind() ?? host.viewportPaneLayout.getPanelPanes().getPaneById(paneId)?.getKind();
  if (liveKind === undefined || liveKind === kind) return;
  if (viewportPane && !isAreaPanelKind(kind)) {
    viewportKindReplace(host, paneId, kind);
    return;
  }
  host.replaceAreaPaneKind(paneId, kind);
}

/**
 * Replaces only the target pane's viewport instance and wires that pane.
 *
 * @param host Layout chrome host.
 * @param paneId Target pane id.
 * @param kind Desired viewport kind.
 */
function viewportKindReplace(host: LayoutViewportChromeHost, paneId: string, kind: ViewportKind): void {
  const pane = host.viewportRegistry.getPaneById(paneId);
  if (!pane) return;
  const created = host.viewportRegistry.replaceKind(paneId, kind);
  if (!created) return;
  host.viewportPaneLayout.getAreaLayoutController().setAreaPaneKind(paneId, kind);
  wireReplacedPane(host, pane, created);
  host.refreshNamedViewportFields();
  host.attachCadRulers();
  host.shadingModeCoordinator?.rebindViewportUi();
  host.faceModeCoordinator?.rebindViewportFaceCallbacks();
  resizeReplacedPane(created);
  host.persistActiveWorkspaceLayout();
  host.showStatusMessage(`Viewport set to ${getViewportKindDisplayLabel(kind)}`);
}

/**
 * Wires world, gizmo, selection, and toolbar hooks for one replaced pane.
 *
 * @param host Layout chrome host.
 * @param pane Pane descriptor that owns the container.
 * @param viewport Newly created viewport instance.
 */
export function wireReplacedPane(host: LayoutViewportChromeHost, pane: ViewportPane, viewport: ViewportEditor): void {
  const plane = getGizmoPlaneForKind(viewport.getViewportKind());
  viewport.setWorldGroup(host.worldObject);
  viewport.setMeshResolveCallback((mesh) => host.viewportSyncManager.resolveToWorldMesh(mesh));
  viewport.setGizmoGroup(host.transformGizmo.getHandleGroupClone(plane));
  host.viewportSyncManager.setViewportRoles(null, host.viewportRegistry.getAllViewports());
  host.viewportSyncManager.syncWorldObjectToViewports(host.worldObject);
  host.selectionVisualController?.wireViewports([viewport]);
  host.transformInteractionBridge?.wireViewports([viewport]);
  wireToolbarForPane(host, pane, viewport);
  wireClipCallbackOnViewport(host, viewport);
  host.shadingModeCoordinator?.updateShadingMeshes();
}

/**
 * Wires maximize and type-menu actions for one pane toolbar.
 *
 * @param host Layout chrome host.
 * @param pane Pane descriptor.
 * @param viewport Live viewport in that pane.
 */
export function wireToolbarForPane(host: LayoutViewportChromeHost, pane: ViewportPane, viewport: ViewportEditor): void {
  const toolbar = viewport.getViewportToolbar();
  wireTypeMenuForPane(host, pane.getId(), pane.getKind(), toolbar);
  toolbar.setOnToggleMaximize(() => toggleMaximizeForPane(host, pane.getId()));
  const maximizedId = host.viewportPaneLayout.getAreaLayoutController().getMaximizedAreaId();
  toolbar.setMaximized(pane.getId() === maximizedId);
}

/**
 * Resizes only the replaced pane's camera from its content element size.
 *
 * @param viewport Newly created viewport.
 */
export function resizeReplacedPane(viewport: ViewportEditor): void {
  const rect = viewport.getContentElement().getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    viewport.resize(Math.max(1, Math.floor(rect.width)), Math.max(1, Math.floor(rect.height)));
  }
}

/**
 * No-op: clip input is owned by ClipTool through EditorWindow. Kept so layout
 * rewire call sites remain stable.
 *
 * @param _host Layout chrome host.
 * @param _viewport Viewport to wire.
 */
export function wireClipCallbackOnViewport(_host: LayoutViewportChromeHost, _viewport: ViewportEditor): void {}
