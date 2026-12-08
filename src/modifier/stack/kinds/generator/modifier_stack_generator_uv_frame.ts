import * as THREE from 'three';
import { MODIFIER_STACK_USERDATA_KEY, modifierVolumeRecordOwner } from '@/modifier/volume/modifier_volume_record.js';
import type { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';
import { solidBrushInstanceRebase, solidBrushRebaseIsIdentity } from '@/solid/model/solid_brush_rebase.js';

/**
 * Reads the texture frame of a generator node: the matrix from its solid model
 * space to the space its world-aligned faces project textures from.
 *
 * @param node Generator node, or an evaluation proxy of one.
 * @returns Frame matrix, or null when faces project from the node's own solid.
 */
export function modifierStackGeneratorUvFrameRead(node: THREE.Object3D): THREE.Matrix4 | null {
  const stored = modifierVolumeRecordOwner(node).userData[MODIFIER_STACK_USERDATA_KEY] as
    { uvFrame?: unknown } | undefined;
  const frame = stored?.uvFrame;
  if (!Array.isArray(frame) || frame.length !== 16) return null;
  if (!frame.every((value) => typeof value === 'number' && Number.isFinite(value))) return null;
  return new THREE.Matrix4().fromArray(frame as number[]);
}

/**
 * Returns the texture frame a generator node needs after it moves from one
 * solid model to another, so its pieces keep their texture coordinates.
 *
 * @param current Frame before the move, or null for the giving solid's space.
 * @param sourceRootWorld World matrix of the giving solid's root.
 * @param targetRootWorld World matrix of the receiving solid's root.
 * @returns Frame elements, or undefined when the receiving solid's own space
 *   already projects the same way. A move between a mirrored and an unmirrored
 *   solid keeps the current frame, since pieces cannot be rebuilt mirrored.
 */
export function modifierStackGeneratorUvFrameAfterMove(
  current: THREE.Matrix4 | null,
  sourceRootWorld: THREE.Matrix4,
  targetRootWorld: THREE.Matrix4,
): number[] | undefined {
  const next = (current ?? new THREE.Matrix4())
    .clone()
    .multiply(sourceRootWorld.clone().invert())
    .multiply(targetRootWorld);
  if (next.determinant() <= 0) return current?.toArray();
  if (solidBrushRebaseIsIdentity(next)) return undefined;
  return next.toArray();
}

/**
 * Places a piece built in a generator node's texture space into its solid: the
 * piece keeps its texture-space geometry and surfaces, and its pose maps
 * texture space back into the solid, so everything that reads the piece's own
 * frame (default face textures, bevel layouts) sees what it saw before the node
 * moved. Whatever a position, rotation and scale cannot express goes into the
 * geometry with compensated surfaces.
 *
 * @param brush Piece whose geometry and surfaces are in texture space.
 * @param uvFrame Frame from solid space to texture space.
 */
export function modifierStackGeneratorUvFramePlace(brush: SolidBrushInstance, uvFrame: THREE.Matrix4): void {
  const toSolid = uvFrame.clone().invert();
  const quaternion = new THREE.Quaternion();
  toSolid.decompose(brush.position, quaternion, brush.scale);
  brush.rotation.setFromQuaternion(quaternion.normalize());
  const pose = new THREE.Matrix4().compose(brush.position, quaternion.setFromEuler(brush.rotation), brush.scale);
  const remainder = pose.invert().multiply(toSolid);
  if (!solidBrushRebaseIsIdentity(remainder)) solidBrushInstanceRebase(brush, remainder);
}

/**
 * Copies a placed piece's pose onto its derived mesh.
 *
 * @param brush Placed piece with its mesh attached.
 */
export function modifierStackGeneratorUvFrameMeshPose(brush: SolidBrushInstance): void {
  if (!brush.mesh) return;
  brush.mesh.position.copy(brush.position);
  brush.mesh.rotation.copy(brush.rotation);
  brush.mesh.scale.copy(brush.scale);
}
