import type * as THREE from 'three';
import type { ManagerSelection } from '@/selection/object/manager_selection.js';
import { collapseToHierarchyRoots } from '@/utils/hierarchy_selection.js';
import { PanelGroupBase } from '@/ui/panel_group/panel_group_base.js';
import { outlinerSelectionApply } from '@/outliner/ui/outliner_selection_apply.js';
import type { OutlinerRemoteHolderResolver } from '@/outliner/ui/outliner_item.js';
import {
  PanelOutliner,
  type OutlinerContextCallback,
  type OutlinerEditGate,
  type OutlinerFaceModeSelectionHandler,
  type OutlinerGroupCallback,
  type OutlinerLockCallback,
  type OutlinerMoveGate,
  type OutlinerRenameCallback,
  type OutlinerReparentCallback,
  type OutlinerUngroupCallback,
  type OutlinerVisibilityCallback,
} from '@/outliner/ui/panel_outliner.js';

/**
 * Every open Outliner pane. All copies follow the shared selection; callbacks
 * and collaboration gates set here reach Outliners opened later too. Edits made
 * outside the Outliner still pass the collaboration edit gate when no Outliner
 * is open.
 */
export class PanelOutlinerGroup extends PanelGroupBase<PanelOutliner> {
  private readonly selectionManager: ManagerSelection;
  private readonly root: THREE.Object3D;
  private editGate: OutlinerEditGate | null = null;

  /**
   * Creates an empty group; Outliner panes open through panelCreate.
   *
   * @param selectionManager Shared selection manager.
   * @param root Scene hierarchy root the Outliners show.
   */
  constructor(selectionManager: ManagerSelection, root: THREE.Object3D) {
    super();
    this.selectionManager = selectionManager;
    this.root = root;
  }

  /**
   * Returns hierarchy nodes to group: the outermost selected Outliner rows, or
   * the outermost inspected objects when no Outliner is open.
   *
   * @returns Objects to pass into CommandObjectGroup.
   */
  getObjectsForGrouping(): THREE.Object3D[] {
    const panel = this.panelFirst();
    if (panel) return panel.getObjectsForGrouping();
    const inspected = this.selectionManager.getInspectorObjects();
    if (inspected.length > 0) return collapseToHierarchyRoots(inspected);
    return this.selectionManager.getAllSelectedObjectsAsArray();
  }

  /**
   * Registers the Duplicate and Delete context menu callbacks.
   *
   * @param onDuplicate Called on Duplicate.
   * @param onDelete Called on Delete.
   */
  setContextCallbacks(onDuplicate: OutlinerContextCallback | null, onDelete: OutlinerContextCallback | null): void {
    this.settingApply('context', (panel) => panel.setContextCallbacks(onDuplicate, onDelete));
  }

  /**
   * Registers the Group context menu callback.
   *
   * @param callback Called on Group.
   */
  setGroupCallback(callback: OutlinerGroupCallback | null): void {
    this.settingApply('group', (panel) => panel.setGroupCallback(callback));
  }

  /**
   * Registers the Ungroup context menu callback.
   *
   * @param callback Called on Ungroup.
   */
  setUngroupCallback(callback: OutlinerUngroupCallback | null): void {
    this.settingApply('ungroup', (panel) => panel.setUngroupCallback(callback));
  }

  /**
   * Registers the rename callback.
   *
   * @param callback Called on rename.
   */
  setRenameCallback(callback: OutlinerRenameCallback | null): void {
    this.settingApply('rename', (panel) => panel.setRenameCallback(callback));
  }

  /**
   * Registers the visibility toggle callback.
   *
   * @param callback Called on visibility toggle.
   */
  setVisibilityCallback(callback: OutlinerVisibilityCallback | null): void {
    this.settingApply('visibility', (panel) => panel.setVisibilityCallback(callback));
  }

  /**
   * Registers the lock toggle callback.
   *
   * @param callback Called on lock toggle.
   */
  setLockCallback(callback: OutlinerLockCallback | null): void {
    this.settingApply('lock', (panel) => panel.setLockCallback(callback));
  }

  /**
   * Registers the drag-and-drop reparent callback.
   *
   * @param callback Called when rows are dropped on another row.
   */
  setReparentCallback(callback: OutlinerReparentCallback | null): void {
    this.settingApply('reparent', (panel) => panel.setReparentCallback(callback));
  }

  /**
   * Registers the face-mode row pick handler.
   *
   * @param handler Face-mode pick handler, or null to disable.
   */
  setFaceModeSelectionHandler(handler: OutlinerFaceModeSelectionHandler | null): void {
    this.settingApply('faceMode', (panel) => panel.setFaceModeSelectionHandler(handler));
  }

  /**
   * Sets the collaborator lookup that marks rows held by other users.
   *
   * @param resolver Holder lookup, or null outside collaboration rooms.
   */
  remoteHolderResolverSet(resolver: OutlinerRemoteHolderResolver | null): void {
    this.settingApply('remoteHolder', (panel) => panel.remoteHolderResolverSet(resolver));
  }

  /**
   * Sets the gate that admits rename, visibility, lock and context-menu edits.
   *
   * @param gate Edit gate, or null to apply edits directly.
   */
  editGateSet(gate: OutlinerEditGate | null): void {
    this.editGate = gate;
    this.settingApply('editGate', (panel) => panel.editGateSet(gate));
  }

  /**
   * Sets the gate that admits drag-and-drop moves.
   *
   * @param gate Move gate, or null to apply moves directly.
   */
  moveGateSet(gate: OutlinerMoveGate | null): void {
    this.settingApply('moveGate', (panel) => panel.moveGateSet(gate));
  }

  /**
   * Runs a one-shot edit of an object through the edit gate; also used by edits
   * made outside the Outliner, such as a texture dropped on a face.
   *
   * @param obj Object the edit changes.
   * @param apply Applies the edit.
   */
  gated(obj: THREE.Object3D, apply: () => void): void {
    const panel = this.panelFirst();
    if (panel) {
      panel.gated(obj, apply);
      return;
    }
    if (this.editGate === null) {
      apply();
      return;
    }
    this.editGate(
      obj,
      () => this.objectSelectForEdit(obj),
      apply,
      () => undefined,
    );
  }

  /** Rebuilds every open Outliner tree. */
  refresh(): void {
    this.panelsEach((panel) => panel.refresh());
  }

  /**
   * Copies expand/collapse state from a duplicated root onto its clone.
   *
   * @param sourceRoot Source hierarchy root.
   * @param cloneRoot Clone with the same structure.
   */
  copyExpandStateFromSource(sourceRoot: THREE.Object3D, cloneRoot: THREE.Object3D): void {
    this.panelsEach((panel) => panel.copyExpandStateFromSource(sourceRoot, cloneRoot));
  }

  /**
   * Expands ancestors and scrolls every Outliner to an object.
   *
   * @param object Object to reveal.
   */
  revealObject(object: THREE.Object3D): void {
    this.panelsEach((panel) => panel.revealObject(object));
  }

  /** Repaints every open Outliner for the active theme. */
  refreshThemeChrome(): void {
    this.panelsEach((panel) => panel.refreshThemeChrome());
  }

  /**
   * Constructs one Outliner.
   *
   * @param host Element that receives the Outliner.
   * @returns New Outliner.
   */
  protected panelConstruct(host: HTMLElement): PanelOutliner {
    return new PanelOutliner(host, this.selectionManager, this.root);
  }

  /**
   * Shows the current scene and selection in a newly opened Outliner.
   *
   * @param panel New Outliner.
   */
  protected panelOpened(panel: PanelOutliner): void {
    panel.syncFromSelection();
  }

  /**
   * Selects an object for an edit when no Outliner is open, unless it is
   * already inspected.
   *
   * @param obj Object the edit changes.
   * @returns True when the object is selected.
   */
  private objectSelectForEdit(obj: THREE.Object3D): boolean {
    if (this.selectionManager.getInspectorObjects().includes(obj)) return true;
    if (!outlinerSelectionApply(this.selectionManager, [obj])) return false;
    return this.selectionManager.getInspectorObjects().includes(obj);
  }
}
