import type * as THREE from 'three';
import type { MenuContextItem } from '@/ui/menu/menu_context.js';
import { SolidModel } from '@/solid/model/solid_model.js';
import { hierarchyMoveSolidAllowed } from '@/outliner/hierarchy/hierarchy_move_solid_rules.js';

/** Label of the outliner context submenu that moves solid content. */
export const OUTLINER_MENU_MODEL_TRANSFER_LABEL = 'Move To Model';

/**
 * Builds the "Move To Model" submenu for solid content (brushes, CSG groups,
 * generators, modifier volumes): one row per other solid model in the world, in
 * outliner order. Returns nothing when no object is solid content or no other
 * solid exists.
 *
 * @param world Scene world root.
 * @param objects Objects the move would take along.
 * @param move Moves the objects into the chosen solid root.
 * @returns Zero or one submenu item.
 */
export function outlinerMenuModelTransferItems(
  world: THREE.Object3D,
  objects: readonly THREE.Object3D[],
  move: (solidRoot: THREE.Object3D) => void,
): MenuContextItem[] {
  const owners = new Set(objects.flatMap((object) => outlinerMenuSolidContentOwner(object) ?? []));
  if (owners.size === 0) return [];
  const targets = outlinerMenuSolidRootsCollect(world).filter((root) => !(owners.size === 1 && owners.has(root)));
  if (targets.length === 0) return [];
  const children: MenuContextItem[] = targets.map((root) => ({
    label: root.name || 'Solid Model',
    callback: () => move(root),
  }));
  return [{ kind: 'submenu', label: OUTLINER_MENU_MODEL_TRANSFER_LABEL, children }];
}

/**
 * Returns the solid root owning an object when the object is solid content
 * (brush, CSG group, generator or modifier volume) that may move within solid
 * trees.
 *
 * @param object Candidate object.
 * @returns Owning solid root, or null.
 */
function outlinerMenuSolidContentOwner(object: THREE.Object3D): THREE.Object3D | null {
  const model = SolidModel.fromObject(object);
  if (!model || object === model.root || SolidModel.isResultMesh(object)) return null;
  return hierarchyMoveSolidAllowed(object, model.root) ? model.root : null;
}

/**
 * Lists solid model roots under the world in scene order.
 *
 * @param world Scene world root.
 * @returns Solid roots.
 */
function outlinerMenuSolidRootsCollect(world: THREE.Object3D): THREE.Object3D[] {
  const roots: THREE.Object3D[] = [];
  world.traverse((object) => {
    if (SolidModel.isSolidModelObject(object)) roots.push(object);
  });
  return roots;
}
