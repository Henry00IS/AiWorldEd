import * as THREE from 'three';
import { resolveInspectorObjects } from './resolve_transform_targets.js';
import { isDescendantOf } from '@/utils/utils_hierarchy.js';

/**
 * Callback invoked when the selection set changes.
 *
 * @param selected The current set of selected meshes.
 */
export type SelectionChangedCallback = (selected: Set<THREE.Mesh>) => void;

/** Guard that reports whether selection mutations must be refused. */
export type SelectionChangeLockGuard = () => boolean;

/**
 * Decides whether meshes and inspector objects may join the selection.
 *
 * @param meshes Meshes that would become selected.
 * @param inspectorObjects Hierarchy objects that would become inspected.
 * @returns True to allow the selection change.
 */
export type SelectionAdmission = (
  meshes: readonly THREE.Mesh[],
  inspectorObjects: readonly THREE.Object3D[],
) => boolean;

/**
 * Maintains a set of selected meshes, optional preferred hierarchy objects, and
 * notifies registered callbacks when that selection state changes. When a lock
 * guard is installed and reports locked, selection mutations are refused
 * without changing state.
 */
export class ManagerSelection {
  private selectedObjects: Set<THREE.Mesh>;
  private changeCallbacks: SelectionChangedCallback[];
  /**
   * Most recently selected mesh that was added or chosen by a selection
   * mutation.
   */
  private lastSelectedMesh: THREE.Mesh | null;
  /** How many times the user has picked objects. */
  private picks = 0;
  /**
   * Preferred hierarchy objects associated with the current selection when they
   * differ from the selected meshes themselves.
   */
  private inspectorObjects: THREE.Object3D[];
  private selectionChangeLockGuard: SelectionChangeLockGuard | null;
  private selectionChangeBlockedCallback: (() => void) | null;
  private selectionAdmission: SelectionAdmission | null;
  /** Called when the user clears an already empty selection. */
  private emptyClearListener: (() => void) | null;

  /** Creates a new selection manager with an initially empty selection set. */
  constructor() {
    this.selectedObjects = new Set();
    this.changeCallbacks = [];
    this.lastSelectedMesh = null;
    this.inspectorObjects = [];
    this.selectionChangeLockGuard = null;
    this.selectionChangeBlockedCallback = null;
    this.selectionAdmission = null;
    this.emptyClearListener = null;
  }

  /**
   * Installs or removes the listener for a clear of an already empty selection
   * (no change event fires then), so a room can release objects the user
   * created but never selected.
   *
   * @param listener Listener, or null to remove it.
   */
  emptyClearListenerSet(listener: (() => void) | null): void {
    this.emptyClearListener = listener;
  }

  /**
   * Installs or removes the admission check consulted before meshes are added.
   *
   * @param admission Admission callback, or null to admit everything.
   */
  selectionAdmissionSet(admission: SelectionAdmission | null): void {
    this.selectionAdmission = admission;
  }

  /**
   * Returns whether an admission check is installed (the editor is in a shared
   * room, where selecting takes locks).
   *
   * @returns True when selection changes are admitted by a callback.
   */
  isAdmissionActive(): boolean {
    return this.selectionAdmission !== null;
  }

  /**
   * Installs a selection-change lock. When the guard returns true, all user
   * selection mutations return false without changing state.
   *
   * @param isLocked Guard that reports lock state, or null to clear.
   * @param onBlocked Optional callback when a mutation is refused.
   */
  setSelectionChangeLockGuard(isLocked: SelectionChangeLockGuard | null, onBlocked: (() => void) | null = null): void {
    this.selectionChangeLockGuard = isLocked;
    this.selectionChangeBlockedCallback = onBlocked;
  }

  /**
   * Returns whether selection mutations are currently locked.
   *
   * @returns True when the lock guard refuses changes.
   */
  isSelectionChangeLocked(): boolean {
    return this.selectionChangeLockGuard?.() === true;
  }

  /** Invokes the installed blocked callback, if any. */
  notifySelectionChangeBlocked(): void {
    this.selectionChangeBlockedCallback?.();
  }

  /**
   * Selects a single object, clearing any previous selection.
   *
   * @param mesh The mesh to select.
   * @returns True when applied or already selected; false when locked.
   */
  selectObject(mesh: THREE.Mesh): boolean {
    const nextInspector = resolveInspectorObjects([mesh]);
    if (
      this.selectedObjects.size === 1 &&
      this.selectedObjects.has(mesh) &&
      this.isSameInspectorObjects(nextInspector)
    ) {
      return true;
    }
    if (
      !this.tryAllowSelectionChange() ||
      (this.selectionAdmission !== null && !this.selectionAdmission([mesh], nextInspector))
    ) {
      return false;
    }
    this.selectedObjects.clear();
    this.selectedObjects.add(mesh);
    this.lastSelectedMesh = mesh;
    this.inspectorObjects = nextInspector;
    this.notifyChange();
    return true;
  }

  /**
   * Replaces the selection with the given meshes and optional preferred
   * hierarchy objects. When the meshes and inspector objects already match the
   * current state, returns true without notifying callbacks.
   *
   * @param meshes The meshes that should become the selection set.
   * @param inspectorObjects Optional preferred hierarchy objects; when omitted,
   *   they are derived from meshes.
   * @returns True when applied or already matching; false when locked.
   */
  setSelection(meshes: THREE.Mesh[], inspectorObjects?: THREE.Object3D[]): boolean {
    const nextInspector = inspectorObjects ?? resolveInspectorObjects(meshes);
    if (this.isSameSelection(meshes) && this.isSameInspectorObjects(nextInspector)) {
      return true;
    }
    if (
      !this.tryAllowSelectionChange() ||
      (this.selectionAdmission !== null && !this.selectionAdmission(meshes, nextInspector))
    ) {
      return false;
    }
    this.selectedObjects.clear();
    meshes.forEach((mesh) => this.selectedObjects.add(mesh));
    this.lastSelectedMesh = meshes[meshes.length - 1] ?? null;
    this.inspectorObjects = nextInspector.slice();
    this.notifyChange();
    return true;
  }

  /**
   * Returns a copy of the preferred hierarchy objects for the current
   * selection, or objects derived from the selected meshes when none are
   * stored.
   *
   * @returns The preferred hierarchy objects for the selection.
   */
  getInspectorObjects(): THREE.Object3D[] {
    if (this.inspectorObjects.length > 0) return this.inspectorObjects.slice();
    return resolveInspectorObjects(Array.from(this.selectedObjects));
  }

  /**
   * Returns whether the given meshes match the current selection set.
   *
   * @param meshes Candidate selection.
   * @returns True when membership is identical.
   */
  private isSameSelection(meshes: THREE.Mesh[]): boolean {
    if (meshes.length !== this.selectedObjects.size) return false;
    return meshes.every((mesh) => this.selectedObjects.has(mesh));
  }

  /**
   * Adds an object to the current selection set.
   *
   * @param mesh The mesh to add to selection.
   * @returns True when applied or already selected; false when locked.
   */
  addToSelection(mesh: THREE.Mesh): boolean {
    if (this.selectedObjects.has(mesh)) {
      return true;
    }
    if (!this.tryAllowSelectionChange() || (this.selectionAdmission !== null && !this.selectionAdmission([mesh], []))) {
      return false;
    }
    this.selectedObjects.add(mesh);
    this.lastSelectedMesh = mesh;
    this.inspectorObjects = resolveInspectorObjects(Array.from(this.selectedObjects));
    this.notifyChange();
    return true;
  }

  /**
   * Toggles a mesh in or out of the multi-selection set.
   *
   * @param mesh The mesh to toggle.
   * @returns True when applied; false when locked.
   */
  toggleSelection(mesh: THREE.Mesh): boolean {
    if (!this.tryAllowSelectionChange()) {
      return false;
    }
    if (this.selectionAdmission !== null && !this.selectedObjects.has(mesh) && !this.selectionAdmission([mesh], [])) {
      return false;
    }
    if (this.selectedObjects.has(mesh)) {
      this.selectedObjects.delete(mesh);
      if (this.lastSelectedMesh === mesh) {
        this.lastSelectedMesh = this.getFirstSelectedObject();
      }
    } else {
      this.selectedObjects.add(mesh);
      this.lastSelectedMesh = mesh;
    }
    this.inspectorObjects = resolveInspectorObjects(Array.from(this.selectedObjects));
    this.notifyChange();
    return true;
  }

  /**
   * Applies a selection change for a single mesh using multi-select flags.
   * Toggle membership when toggle is true; otherwise add when additive is true;
   * otherwise replace the selection with only this mesh.
   *
   * @param mesh The mesh to select, add, or toggle.
   * @param additive True to add the mesh if it is not already selected.
   * @param toggle True to toggle the mesh in or out of the selection set.
   * @returns True when applied or already matching; false when locked.
   */
  selectFromClick(mesh: THREE.Mesh, additive: boolean, toggle: boolean): boolean {
    const applied = toggle
      ? this.toggleSelection(mesh)
      : additive
        ? this.addToSelection(mesh)
        : this.selectObject(mesh);
    if (applied) this.pickNote();
    return applied;
  }

  /**
   * Notes that the user picked objects, as with a click in a pane or on a row
   * of the Outliner, whether or not the selection changed.
   */
  pickNote(): void {
    this.picks++;
  }

  /**
   * Returns how many times the user has picked objects, so a pick of what is
   * already selected can be told from no pick at all.
   *
   * @returns Pick count.
   */
  pickCount(): number {
    return this.picks;
  }

  /**
   * Removes an object from the current selection set.
   *
   * @param mesh The mesh to deselect.
   * @returns True when applied or not selected; false when locked.
   */
  removeFromSelection(mesh: THREE.Mesh): boolean {
    if (!this.selectedObjects.has(mesh)) {
      return true;
    }
    if (!this.tryAllowSelectionChange()) {
      return false;
    }
    this.selectedObjects.delete(mesh);
    if (this.lastSelectedMesh === mesh) {
      this.lastSelectedMesh = this.getFirstSelectedObject();
    }
    this.inspectorObjects = resolveInspectorObjects(Array.from(this.selectedObjects));
    this.notifyChange();
    return true;
  }

  /**
   * Clears all selected objects.
   *
   * @returns True when applied or already empty; false when locked.
   */
  clearSelection(): boolean {
    if (this.selectedObjects.size === 0 && this.inspectorObjects.length === 0) {
      this.emptyClearListener?.();
      return true;
    }
    if (!this.tryAllowSelectionChange()) {
      return false;
    }
    this.selectedObjects.clear();
    this.lastSelectedMesh = null;
    this.inspectorObjects = [];
    this.notifyChange();
    return true;
  }

  /**
   * Removes selected meshes that are not the given root and not descendants of
   * it, updates preferred hierarchy objects, and notifies callbacks. Does not
   * consult the selection lock.
   *
   * @param sceneRoot The root each remaining selected mesh must be under.
   * @returns True when at least one mesh was removed from the selection.
   */
  pruneSelectionNotInScene(sceneRoot: THREE.Object3D): boolean {
    return this.selectionKeepInScene(sceneRoot, false);
  }

  /**
   * Swaps selected meshes that left the scene for the scene mesh with the same
   * uuid (a node a room rebuilt), drops the rest, and notifies callbacks. Does
   * not consult the selection lock.
   *
   * @param sceneRoot The root each remaining selected mesh must be under.
   * @returns True when the selection changed.
   */
  rebindSelectionToScene(sceneRoot: THREE.Object3D): boolean {
    return this.selectionKeepInScene(sceneRoot, true);
  }

  /**
   * Keeps selected meshes under a root, optionally replacing detached ones by
   * uuid.
   *
   * @param sceneRoot Scene root.
   * @param rebind True to look up replacements by uuid.
   * @returns True when the selection changed.
   */
  private selectionKeepInScene(sceneRoot: THREE.Object3D, rebind: boolean): boolean {
    const survivors: THREE.Mesh[] = [];
    let changed = false;
    this.selectedObjects.forEach((mesh) => {
      const kept = this.isDescendantOf(mesh, sceneRoot) ? mesh : rebind ? sceneMeshByUuid(sceneRoot, mesh.uuid) : null;
      if (kept !== mesh) changed = true;
      if (kept !== null && !survivors.includes(kept)) survivors.push(kept);
    });
    if (!changed) return false;
    this.selectedObjects.clear();
    survivors.forEach((mesh) => this.selectedObjects.add(mesh));
    if (!this.lastSelectedMesh || !this.selectedObjects.has(this.lastSelectedMesh)) {
      this.lastSelectedMesh = survivors[survivors.length - 1] ?? null;
    }
    this.inspectorObjects = resolveInspectorObjects(survivors);
    this.notifyChange();
    return true;
  }

  /**
   * Returns whether a selection mutation is allowed. Invokes the blocked
   * callback when refused.
   *
   * @returns True when the mutation may proceed.
   */
  private tryAllowSelectionChange(): boolean {
    if (!this.isSelectionChangeLocked()) {
      return true;
    }
    this.notifySelectionChangeBlocked();
    return false;
  }

  /**
   * Returns whether inspector objects match the candidate list.
   *
   * @param objects Candidate inspector objects.
   * @returns True when equal by reference and order length.
   */
  private isSameInspectorObjects(objects: THREE.Object3D[]): boolean {
    if (objects.length !== this.inspectorObjects.length) return false;
    return objects.every((object, index) => object === this.inspectorObjects[index]);
  }

  /**
   * Returns whether an object is the root or a descendant of the root.
   *
   * @param object The object to test.
   * @param root The scene root to search toward.
   * @returns True when object is under root in the parent chain.
   */
  private isDescendantOf(object: THREE.Object3D, root: THREE.Object3D): boolean {
    let current: THREE.Object3D | null = object;
    while (current) {
      if (current === root) return true;
      current = current.parent;
    }
    return false;
  }

  /**
   * Returns the current set of selected objects.
   *
   * @returns A set containing all selected meshes.
   */
  getSelectedObjects(): Set<THREE.Mesh> {
    return this.selectedObjects;
  }

  /**
   * Returns the count of currently selected objects.
   *
   * @returns The number of selected meshes.
   */
  getSelectedObjectCount(): number {
    return this.selectedObjects.size;
  }

  /**
   * Checks whether a mesh is currently selected.
   *
   * @param mesh The mesh to check.
   * @returns True if the mesh is in the selection set.
   */
  isObjectSelected(mesh: THREE.Mesh): boolean {
    return this.selectedObjects.has(mesh);
  }

  /**
   * Returns the first selected object from the selection set.
   *
   * @returns The first selected mesh, or null if the selection is empty.
   */
  getFirstSelectedObject(): THREE.Mesh | null {
    const iterator = this.selectedObjects.values();
    const first = iterator.next();
    if (first.done) return null;
    return first.value;
  }

  /**
   * Returns all selected objects as a standard array.
   *
   * @returns An array containing all selected meshes.
   */
  getAllSelectedObjectsAsArray(): THREE.Mesh[] {
    return Array.from(this.selectedObjects);
  }

  /**
   * Returns the most recently selected mesh when it is still in the selection
   * set; otherwise returns the first selected mesh, or null when empty.
   *
   * @returns The last selected mesh still selected, a fallback first selected
   *   mesh, or null when the selection is empty.
   */
  getLastSelectedObject(): THREE.Mesh | null {
    if (this.lastSelectedMesh && this.selectedObjects.has(this.lastSelectedMesh)) {
      return this.lastSelectedMesh;
    }
    return this.getFirstSelectedObject();
  }

  /**
   * Returns the hierarchy object picked most recently: the inspector object
   * that is or contains the last selected mesh, else that mesh, else the last
   * inspector object.
   *
   * @returns Most recently picked hierarchy object, or null when empty.
   */
  getLastSelectedHierarchyObject(): THREE.Object3D | null {
    const mesh = this.getLastSelectedObject();
    const inspectorObjects = this.getInspectorObjects();
    if (!mesh) return inspectorObjects.at(-1) ?? null;
    return inspectorObjects.find((object) => object === mesh || isDescendantOf(mesh, object)) ?? mesh;
  }

  /**
   * Registers a callback to be invoked whenever the selection changes.
   *
   * @param callback The function to call on selection changes.
   */
  onSelectionChanged(callback: SelectionChangedCallback): void {
    this.changeCallbacks.push(callback);
  }

  /**
   * Unregisters a previously registered selection change callback.
   *
   * @param callback The function to remove from callbacks.
   */
  offSelectionChanged(callback: SelectionChangedCallback): void {
    const index = this.changeCallbacks.indexOf(callback);
    if (index !== -1) {
      this.changeCallbacks.splice(index, 1);
    }
  }

  /** Removes all change callbacks and clears selection (bypasses lock). */
  dispose(): void {
    this.selectedObjects.clear();
    this.inspectorObjects = [];
    this.lastSelectedMesh = null;
    this.changeCallbacks = [];
    this.selectionChangeLockGuard = null;
    this.selectionChangeBlockedCallback = null;
  }

  /** Notifies all registered callbacks of a selection change. */
  private notifyChange(): void {
    this.changeCallbacks.forEach((callback) => {
      callback(this.selectedObjects);
    });
  }
}

/**
 * Finds a mesh under a root by uuid.
 *
 * @param sceneRoot Scene root.
 * @param uuid Object uuid.
 * @returns Mesh, or null when absent.
 */
function sceneMeshByUuid(sceneRoot: THREE.Object3D, uuid: string): THREE.Mesh | null {
  const found = sceneRoot.getObjectByProperty('uuid', uuid);
  return found instanceof THREE.Mesh ? found : null;
}
