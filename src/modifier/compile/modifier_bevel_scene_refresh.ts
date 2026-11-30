import type * as THREE from 'three';
import type { SolidModel } from '@/solid/model/solid_model.js';
import type { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';
import { SolidModelRegistry } from '@/solid/model/solid_model_registry.js';
import {
  ModifierVolume,
  modifierVolumeSceneRoot,
  modifierVolumesActive,
  modifierStackNodesActive,
  modifierVolumesAll,
} from '@/modifier/stack/modifier_volume.js';
import { modifierStackBrushTouches, modifierStackUnder } from '@/modifier/stack/evaluate/modifier_stack_capture.js';
import { modifierStackOwnersActive } from '@/modifier/stack/owner/modifier_stack_owner.js';
import {
  modifierStackDerivedByRoot,
  modifierStackMeshesIdleOwned,
} from '@/modifier/stack/evaluate/modifier_stack_compile.js';
import { modifierStackReplacedIds } from '@/modifier/stack/evaluate/modifier_stack_reshape.js';
import {
  modifierStackStatusRead,
  modifierStackStatusReset,
  modifierStackStatusWrite,
} from '@/modifier/stack/evaluate/modifier_stack_status.js';
import { MODIFIER_STACK_KIND_BEVEL } from '@/modifier/volume/modifier_volume_record.js';
import { modifierStackHelpersRefresh } from '@/modifier/stack/helpers/modifier_stack_helpers.js';
import { ModifierBevelAffectedSet } from './modifier_bevel_affected_set.js';
import { modifierBevelRememberVolumePoses, modifierBevelVolumePosesChanged } from './modifier_bevel_volume_pose.js';

/**
 * Rebuilds solids touched by a moved or retuned modifier volume.
 *
 * @param objects Objects whose pose just changed.
 * @param sceneRoot Scene root that contains solid models.
 */
export function modifierBevelRefreshIfVolumesMoved(
  objects: readonly THREE.Object3D[],
  sceneRoot: THREE.Object3D,
): void {
  if (!objects.some((object) => ModifierVolume.isVolume(object) || object.children.length > 0)) return;
  modifierBevelRefreshScene(sceneRoot);
}

/**
 * Re-evaluates every modifier volume: solids with derived output rebuild in
 * full, others rebuild the brushes that meet a volume or recently did.
 *
 * @param sceneRoot Scene root.
 */
export function modifierBevelRefreshScene(sceneRoot: THREE.Object3D): void {
  sceneRoot.updateMatrixWorld(true);
  const all = modifierVolumesAll(sceneRoot);
  for (const volume of all) modifierStackStatusReset(volume);
  modifierBevelRememberVolumePoses(sceneRoot, all);
  const active = modifierVolumesActive(sceneRoot);
  const derives = modifierStackNodesActive(sceneRoot).some(modifierBevelVolumeDerives);
  for (const model of SolidModelRegistry.collectUnder(sceneRoot)) modifierBevelRefreshModel(model, active, derives);
  for (const volume of active) {
    if (modifierStackStatusRead(volume)) continue;
    const settings = ModifierVolume.read(volume);
    modifierStackStatusWrite(volume, '', {
      captured: 0,
      derived: 0,
      skipped: 0,
      unbevelled: 0,
      steps: settings.modifiers.map(() => ({ outputs: 0, error: '' })),
    });
  }
  modifierStackHelpersRefresh(all);
}

/**
 * Rebuilds after an object was shown or hidden, when the scene has modifier
 * volumes: a hidden volume (or one under a hidden group) stops acting, and a
 * hidden captured brush or cap stops being copied.
 *
 * @param object Object whose visibility changed.
 */
export function modifierBevelRefreshAfterVisibility(object: THREE.Object3D): void {
  const sceneRoot = modifierVolumeSceneRoot(object);
  if (modifierVolumesAll(sceneRoot).length === 0) return;
  modifierBevelRefreshScene(sceneRoot);
}

/**
 * Rebuilds when undo or redo moved or retuned a modifier volume.
 *
 * @param sceneRoot Scene root.
 */
export function modifierBevelRefreshAfterHistory(sceneRoot: THREE.Object3D): void {
  sceneRoot.updateMatrixWorld(true);
  if (!modifierBevelVolumePosesChanged(sceneRoot, modifierVolumesAll(sceneRoot))) return;
  modifierBevelRefreshScene(sceneRoot);
}

/**
 * Returns whether a volume runs any modifier that produces new brushes.
 *
 * @param volume Active modifier volume or stack owner.
 * @returns True when a non-bevel modifier is enabled.
 */
function modifierBevelVolumeDerives(volume: THREE.Object3D): boolean {
  return ModifierVolume.read(volume).modifiers.some((step) => step.enabled && step.kind !== MODIFIER_STACK_KIND_BEVEL);
}

/**
 * Rebuilds one solid incrementally: authored brushes a volume touches now or
 * touched before, brushes a modifier still replaces, and brushes under a brush
 * or CSG group that owns a stack, become dirty seeds, and the rebuild pipeline
 * adds only the derived brushes whose volume was re-evaluated.
 *
 * @param model Solid model.
 * @param volumes Active volumes.
 * @param derives True when some volume produces derived brushes.
 */
function modifierBevelRefreshModel(model: SolidModel, volumes: readonly THREE.Object3D[], derives: boolean): void {
  const owners = modifierStackOwnersActive(model.root);
  const next = new Set<string>(modifierStackReplacedIds(model.root.uuid));
  for (const brush of model.getBrushes()) if (modifierBevelRefreshSeeds(brush, volumes, owners)) next.add(brush.id);
  const ids = ModifierBevelAffectedSet.union(model.root.uuid, next);
  const ownersDerive = owners.some(modifierBevelVolumeDerives);
  if (
    ids.length === 0 &&
    !derives &&
    !ownersDerive &&
    !modifierStackDerivedByRoot.has(model.root) &&
    !modifierStackMeshesIdleOwned(model.root)
  )
    return;
  model.markBrushesDirty(ids);
  model.rebuild();
}

/**
 * Returns whether a brush must rebuild with the modifiers: a volume touches it
 * or it sits under a brush or CSG group that owns a stack.
 *
 * @param brush Authored brush.
 * @param volumes Active volumes.
 * @param owners Active stack owners of the brush's solid.
 * @returns True for a dirty seed.
 */
function modifierBevelRefreshSeeds(
  brush: SolidBrushInstance,
  volumes: readonly THREE.Object3D[],
  owners: readonly THREE.Object3D[],
): boolean {
  if (volumes.some((volume) => modifierStackBrushTouches(brush, volume))) return true;
  const mesh = brush.mesh;
  return mesh !== null && owners.some((owner) => modifierStackUnder(mesh, owner));
}
