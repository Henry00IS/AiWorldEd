import * as THREE from 'three';
import type { SolidBrush } from '@/solid/brush/solid_brush.js';
import type { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';
import type { SolidModel } from '@/solid/model/solid_model.js';
import { SolidBrushVisual } from '@/solid/model/solid_brush_visual.js';
import { solidBrushInstanceRebase, solidBrushRebaseIsIdentity } from '@/solid/model/solid_brush_rebase.js';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import {
  modifierStackGeneratorUvFrameAfterMove,
  modifierStackGeneratorUvFrameRead,
} from '@/modifier/stack/kinds/generator/modifier_stack_generator_uv_frame.js';
import type { FaceSurfaceDescriptionSerialized } from '@/texture/uv_matrix/face_surface_description.js';

/** Local pose of a moved subtree root. */
interface SolidHierarchyTransferPose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
}

/** Geometry and surfaces of a brush at one side of the move. */
interface SolidHierarchyTransferBrushState {
  brush: SolidBrush;
  defaultSurface: FaceSurfaceDescriptionSerialized;
  faceSurfaces: (FaceSurfaceDescriptionSerialized | undefined)[];
}

/** Brush whose geometry absorbed what its new parent chain cannot express. */
interface SolidHierarchyTransferBrushRecord {
  instance: SolidBrushInstance;
  before: SolidHierarchyTransferBrushState;
  after: SolidHierarchyTransferBrushState;
}

/** Generator node whose texture frame changed with the move. */
interface SolidHierarchyTransferGeneratorRecord {
  node: THREE.Object3D;
  before: number[] | undefined;
  after: number[] | undefined;
}

/**
 * Keeps one moved subtree looking exactly as it did: the same world geometry
 * and the same texture coordinates at every point, whatever the transforms and
 * texture lock settings of the two solid models. Brushes whose new parent chain
 * cannot express their old world matrix (shear under a non-uniformly scaled
 * parent) take the remainder into their geometry, with face UV matrices
 * compensated. Generator nodes that leave their solid keep projecting
 * world-aligned textures from the space they were made in. Undo and redo put
 * back exact local poses, geometry, surfaces and frames.
 */
export class SolidHierarchyTransferFidelity {
  private readonly brushWorlds = new Map<SolidBrushInstance, THREE.Matrix4>();
  private readonly generatorFramesBefore = new Map<THREE.Object3D, number[] | undefined>();
  private readonly brushRecords: SolidHierarchyTransferBrushRecord[] = [];
  private readonly generatorRecords: SolidHierarchyTransferGeneratorRecord[] = [];
  private poseBefore: SolidHierarchyTransferPose | null = null;
  private poseAfter: SolidHierarchyTransferPose | null = null;

  /**
   * Creates the fidelity record of one move.
   *
   * @param object Moved subtree root.
   * @param source Solid that owns the subtree before the move, or null.
   * @param target Solid that receives the subtree, or null.
   */
  constructor(
    private readonly object: THREE.Object3D,
    private readonly source: SolidModel | null,
    private readonly target: SolidModel | null,
  ) {}

  /** Records poses, brush world matrices and generator frames before the move. */
  capture(): void {
    this.poseBefore = solidHierarchyTransferPoseRead(this.object);
    this.object.updateWorldMatrix(true, true);
    this.object.traverse((child) => this.captureChild(child));
  }

  /**
   * Records one object of the subtree.
   *
   * @param child Subtree object.
   */
  private captureChild(child: THREE.Object3D): void {
    const instance = this.source?.findBrushByMesh(child);
    if (instance) this.brushWorlds.set(instance, child.matrixWorld.clone());
    if (this.crossesModels() && ModifierVolume.isGenerator(child)) {
      this.generatorFramesBefore.set(child, modifierStackGeneratorUvFrameRead(child)?.toArray());
    }
  }

  /**
   * Returns whether the move changes solid model.
   *
   * @returns True when both solids exist and differ.
   */
  private crossesModels(): boolean {
    return this.source !== null && this.target !== null && this.source !== this.target;
  }

  /**
   * Compensates brushes and generator frames once the subtree sits at its new
   * place.
   */
  settle(): void {
    solidHierarchyTransferRotationNormalize(this.object);
    this.poseAfter = solidHierarchyTransferPoseRead(this.object);
    this.object.updateWorldMatrix(true, true);
    for (const [instance, world] of this.brushWorlds) this.settleBrush(instance, world);
    for (const [node, before] of this.generatorFramesBefore) this.settleGenerator(node, before);
    this.brushWorlds.clear();
    this.generatorFramesBefore.clear();
  }

  /**
   * Moves the remainder between a brush's old and new world matrix into its
   * geometry, keeping its rendered texture coordinates.
   *
   * @param instance Moved brush.
   * @param worldBefore Its world matrix before the move.
   */
  private settleBrush(instance: SolidBrushInstance, worldBefore: THREE.Matrix4): void {
    const mesh = instance.mesh;
    if (!mesh) return;
    const remainder = mesh.matrixWorld.clone().invert().multiply(worldBefore);
    if (solidBrushRebaseIsIdentity(remainder) || remainder.determinant() <= 0) return;
    const before = solidHierarchyTransferBrushStateRead(instance);
    solidBrushInstanceRebase(instance, remainder);
    SolidBrushVisual.replaceHullGeometry(mesh, instance.brush);
    this.brushRecords.push({ instance, before, after: solidHierarchyTransferBrushStateRead(instance) });
  }

  /**
   * Gives a generator node the frame that keeps its textures in place.
   *
   * @param node Moved generator node.
   * @param before Frame before the move.
   */
  private settleGenerator(node: THREE.Object3D, before: number[] | undefined): void {
    if (!this.source || !this.target) return;
    const current = before ? new THREE.Matrix4().fromArray(before) : null;
    const after = modifierStackGeneratorUvFrameAfterMove(
      current,
      this.source.root.matrixWorld,
      this.target.root.matrixWorld,
    );
    solidHierarchyTransferGeneratorFrameWrite(node, after);
    this.generatorRecords.push({ node, before, after });
  }

  /** Puts back the exact state after the move, for redo. */
  applyAfter(): void {
    this.apply('after', this.poseAfter);
  }

  /** Puts back the exact state before the move, for undo. */
  applyBefore(): void {
    this.apply('before', this.poseBefore);
  }

  /**
   * Restores one side of the move.
   *
   * @param side Side to restore.
   * @param pose Local pose of the subtree root at that side.
   */
  private apply(side: 'before' | 'after', pose: SolidHierarchyTransferPose | null): void {
    if (pose) solidHierarchyTransferPoseWrite(this.object, pose);
    for (const record of this.brushRecords) solidHierarchyTransferBrushStateWrite(record.instance, record[side]);
    for (const record of this.generatorRecords) solidHierarchyTransferGeneratorFrameWrite(record.node, record[side]);
  }
}

/**
 * Makes an object's rotation a unit quaternion again. Decomposing a sheared
 * matrix leaves a non-unit one, which the rotation angles brushes store cannot
 * express.
 *
 * @param object Moved subtree root.
 */
function solidHierarchyTransferRotationNormalize(object: THREE.Object3D): void {
  if (Math.abs(object.quaternion.length() - 1) <= 1e-12) return;
  object.quaternion.normalize();
  object.updateMatrixWorld(true);
}

/**
 * Reads an object's local pose.
 *
 * @param object Scene object.
 * @returns Detached pose.
 */
function solidHierarchyTransferPoseRead(object: THREE.Object3D): SolidHierarchyTransferPose {
  return { position: object.position.clone(), quaternion: object.quaternion.clone(), scale: object.scale.clone() };
}

/**
 * Writes an object's local pose.
 *
 * @param object Scene object.
 * @param pose Pose to apply.
 */
function solidHierarchyTransferPoseWrite(object: THREE.Object3D, pose: SolidHierarchyTransferPose): void {
  object.position.copy(pose.position);
  object.quaternion.copy(pose.quaternion);
  object.scale.copy(pose.scale);
  object.updateMatrixWorld(true);
}

/**
 * Reads a brush's geometry and surfaces.
 *
 * @param instance Brush.
 * @returns Detached state.
 */
function solidHierarchyTransferBrushStateRead(instance: SolidBrushInstance): SolidHierarchyTransferBrushState {
  return {
    brush: instance.brush.clone(),
    defaultSurface: instance.serializeDefaultSurface(),
    faceSurfaces: instance.serializeFaceSurfaces(),
  };
}

/**
 * Writes a brush's geometry and surfaces and refreshes its preview hull.
 *
 * @param instance Brush.
 * @param state State to apply.
 */
function solidHierarchyTransferBrushStateWrite(
  instance: SolidBrushInstance,
  state: SolidHierarchyTransferBrushState,
): void {
  instance.brush = state.brush.clone();
  instance.restoreFaceSurfaces(state.defaultSurface, state.faceSurfaces);
  if (instance.mesh) SolidBrushVisual.replaceHullGeometry(instance.mesh, instance.brush);
}

/**
 * Stores or clears a generator node's texture frame.
 *
 * @param node Generator node.
 * @param frame Frame elements, or undefined for the node's own solid space.
 */
function solidHierarchyTransferGeneratorFrameWrite(node: THREE.Object3D, frame: number[] | undefined): void {
  const settings = ModifierVolume.read(node);
  if (frame) settings.uvFrame = [...frame];
  else delete settings.uvFrame;
  ModifierVolume.write(node, settings);
}
