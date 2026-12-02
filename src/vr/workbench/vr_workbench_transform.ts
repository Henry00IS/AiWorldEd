import * as THREE from 'three';
import type { UndoCommand } from '@/commands/command_undo.js';
import { CommandTransformRotationSet } from '@/transform/commands/command_transform_rotation_set.js';
import { CommandTransformScaleSet } from '@/transform/commands/command_transform_scale_set.js';
import { vrWorkbenchToolId, type VrWorkbenchTool } from './vr_workbench_tool.js';

/** Bench tab of the inspector's transform edits that need no typing. */
export const VR_WORKBENCH_TRANSFORM = 'Transform';

/** A transform edit from the bench. */
export type VrTransformAction =
  | 'rotation_reset'
  | 'scale_reset'
  | 'turn_left'
  | 'turn_right'
  | 'tip_forward'
  | 'roll_right'
  | 'scale_double'
  | 'scale_half';

/** What the Transform tab needs from the editor. */
export interface VrWorkbenchTransformHost {
  /** Applies a transform edit to the selection (one undo step). */
  transformApply?: (action: VrTransformAction) => void;
}

/** Tiles of the Transform tab: label and edit. */
const VR_WORKBENCH_TRANSFORM_TILES: ReadonlyArray<readonly [string, VrTransformAction]> = [
  ['Turn Left 90°', 'turn_left'],
  ['Turn Right 90°', 'turn_right'],
  ['Tip Forward 90°', 'tip_forward'],
  ['Roll Right 90°', 'roll_right'],
  ['Reset Rotation', 'rotation_reset'],
  ['Scale ×2', 'scale_double'],
  ['Scale ×½', 'scale_half'],
  ['Reset Scale', 'scale_reset'],
];

/** World axis and angle of each quarter turn. */
const VR_TRANSFORM_TURNS: Partial<Record<VrTransformAction, readonly [THREE.Vector3, number]>> = {
  turn_left: [new THREE.Vector3(0, 1, 0), Math.PI / 2],
  turn_right: [new THREE.Vector3(0, 1, 0), -Math.PI / 2],
  tip_forward: [new THREE.Vector3(1, 0, 0), -Math.PI / 2],
  roll_right: [new THREE.Vector3(0, 0, 1), -Math.PI / 2],
};

/** Scale factor of each scale edit (zero resets to one). */
const VR_TRANSFORM_SCALES: Partial<Record<VrTransformAction, number>> = {
  scale_double: 2,
  scale_half: 0.5,
  scale_reset: 0,
};

/**
 * Tells whether an edit changes scale (texture locks treat it differently).
 *
 * @param action Edit.
 * @returns True for scale edits.
 */
export function vrTransformIsScale(action: VrTransformAction): boolean {
  return VR_TRANSFORM_SCALES[action] !== undefined;
}

/**
 * Builds the next rotation of an object for a rotation edit.
 *
 * @param object Object.
 * @param action Rotation edit.
 * @returns Next local rotation.
 */
function vrTransformRotation(object: THREE.Object3D, action: VrTransformAction): THREE.Euler {
  const turn = VR_TRANSFORM_TURNS[action];
  if (!turn) return new THREE.Euler(0, 0, 0, object.rotation.order);
  const quaternion = new THREE.Quaternion().setFromAxisAngle(turn[0], turn[1]).multiply(object.quaternion);
  return new THREE.Euler().setFromQuaternion(quaternion, object.rotation.order);
}

/**
 * Builds the next scale of an object for a scale edit.
 *
 * @param object Object.
 * @param factor Factor, or zero to reset to one.
 * @returns Next local scale.
 */
function vrTransformScale(object: THREE.Object3D, factor: number): THREE.Vector3 {
  return factor === 0 ? new THREE.Vector3(1, 1, 1) : object.scale.clone().multiplyScalar(factor);
}

/**
 * Builds the undo step of a transform edit, as the inspector's fields would
 * write it (turns are about the world axes, through each object's center).
 *
 * @param objects Unlocked selected objects.
 * @param action Edit.
 * @returns Command, or null when nothing is selected.
 */
export function vrTransformCommandBuild(objects: THREE.Object3D[], action: VrTransformAction): UndoCommand | null {
  if (objects.length === 0) return null;
  const factor = VR_TRANSFORM_SCALES[action];
  if (factor !== undefined) {
    return new CommandTransformScaleSet(
      objects,
      objects.map((object) => vrTransformScale(object, factor)),
    );
  }
  return new CommandTransformRotationSet(
    objects,
    objects.map((object) => vrTransformRotation(object, action)),
  );
}

/**
 * Builds the Transform tab.
 *
 * @param host Editor.
 * @returns Tools (none without transform support).
 */
export function vrWorkbenchCatalogTransform(host: VrWorkbenchTransformHost): VrWorkbenchTool[] {
  const apply = host.transformApply;
  if (!apply) return [];
  return VR_WORKBENCH_TRANSFORM_TILES.map(([label, action]) => ({
    id: vrWorkbenchToolId(VR_WORKBENCH_TRANSFORM, label),
    category: VR_WORKBENCH_TRANSFORM,
    label,
    kind: 'action',
    run: () => apply(action),
    isEnabled: () => true,
  }));
}
