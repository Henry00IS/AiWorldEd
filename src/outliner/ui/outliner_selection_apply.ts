import * as THREE from 'three';
import type { ManagerSelection } from '@/selection/object/manager_selection.js';
import { collectMeshesUnder } from '@/utils/utils_hierarchy.js';
import { SolidModel } from '@/solid/model/solid_model.js';

/**
 * Selects hierarchy rows (meshes, groups, solids) in the selection manager.
 * Solid model roots select their result mesh only (not every brush) so the
 * solid can be transformed as a unit; inspector objects keep the hierarchy
 * rows.
 *
 * @param selectionManager Selection manager to update.
 * @param hierarchyObjects Rows to select, in selection order.
 * @returns False when the selection manager refused the change (Edit Mode lock
 *   or a collaborator holding one of the objects).
 */
export function outlinerSelectionApply(
  selectionManager: ManagerSelection,
  hierarchyObjects: Iterable<THREE.Object3D>,
): boolean {
  const meshes: THREE.Mesh[] = [];
  const inspectorObjects: THREE.Object3D[] = [];
  for (const object of hierarchyObjects) {
    inspectorObjects.push(object);
    outlinerSelectionMeshesAppend(object, meshes);
  }
  return selectionManager.setSelection(meshes, inspectorObjects);
}

/**
 * Adds the meshes one row selects in the viewports.
 *
 * @param object Hierarchy row.
 * @param meshes Mesh selection accumulator.
 */
function outlinerSelectionMeshesAppend(object: THREE.Object3D, meshes: THREE.Mesh[]): void {
  if (SolidModel.isSolidModelObject(object)) {
    const resultMesh = SolidModel.fromObject(object)?.getResultMesh();
    if (resultMesh && !meshes.includes(resultMesh)) meshes.push(resultMesh);
    return;
  }
  collectMeshesUnder(object).forEach((mesh) => {
    if (SolidModel.isResultMesh(mesh)) return;
    if (!meshes.includes(mesh)) meshes.push(mesh);
  });
}
