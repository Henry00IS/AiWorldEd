import * as THREE from 'three';
import { SolidModel } from '@/solid/model/solid_model.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import { markAsSolidCsgGroup } from '@/solid/model/solid_group.js';
import type { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';

/** Name of the additive source brush that moves. */
export const FIXTURE_MOVER_NAME = 'Mover Brush';

/** Name of the subtractive source CSG group that moves. */
export const FIXTURE_GROUP_NAME = 'Cutter Group';

/**
 * Scene with two differently placed solids, each with a base block and a far
 * block, a bystander solid and movers.
 */
export interface FixtureModelTransferScene {
  world: THREE.Group;
  source: SolidModel;
  target: SolidModel;
  bystander: SolidModel;
  /** Additive source brush whose world spot overlaps the target's block. */
  mover: SolidBrushInstance;
  /** Subtractive source CSG group holding one brush, overlapping the target. */
  group: THREE.Group;
  /** Brush inside {@link group}. */
  groupChild: SolidBrushInstance;
}

/**
 * Places and names a brush mesh at a point given in another solid's model
 * space, then pulls the pose into the owning solid.
 *
 * @param owner Solid owning the brush.
 * @param brush Brush to place.
 * @param other Solid whose model space the point is given in.
 * @param otherLocal Point in the other solid's model space.
 * @param name Display name given to the brush.
 */
function fixtureBrushPlaceNear(
  owner: SolidModel,
  brush: SolidBrushInstance,
  other: SolidModel,
  otherLocal: THREE.Vector3,
  name: string,
): void {
  const mesh = brush.mesh;
  if (!mesh?.parent) throw new Error('brush without mesh');
  const world = other.root.localToWorld(otherLocal.clone());
  mesh.position.copy(mesh.parent.worldToLocal(world));
  mesh.rotation.set(0.2, 0.35, -0.1);
  mesh.name = name;
  mesh.updateMatrixWorld(true);
  owner.syncBrushesFromScene();
}

/**
 * Adds a block far from everything else in a solid, which partial compiles that
 * do not touch it must reuse.
 *
 * @param model Solid to extend.
 */
function fixtureFarBrushAdd(model: SolidModel): void {
  const far = model.addBoxBrush(1, SolidOperation.Additive);
  far.mesh?.position.set(12, 0, 0);
  model.syncBrushesFromScene();
}

/**
 * Builds the solids with distinct root transforms (translation, rotation and a
 * uniform scale) so a move between them must re-express brush poses.
 *
 * @returns World and solids, all compiled.
 */
function fixtureSolidsCreate(): Pick<FixtureModelTransferScene, 'world' | 'source' | 'target' | 'bystander'> {
  const world = new THREE.Group();
  const source = new SolidModel('Source Solid');
  source.root.position.set(2.5, -1, 3);
  source.root.rotation.set(0, 0.6, 0);
  const target = new SolidModel('Target Solid');
  target.root.position.set(-4, 1.5, 2);
  target.root.rotation.set(0.3, -0.4, 0.2);
  target.root.scale.setScalar(1.25);
  const bystander = new SolidModel('Bystander Solid');
  bystander.root.position.set(40, 0, 0);
  world.add(source.root, target.root, bystander.root);
  world.updateMatrixWorld(true);
  return { world, source, target, bystander };
}

/**
 * Builds the transfer scene: each solid has a base block, the source also has a
 * mover brush and a subtractive group that overlap the target's block.
 *
 * @returns Compiled scene.
 */
export function fixtureModelTransferScene(): FixtureModelTransferScene {
  const solids = fixtureSolidsCreate();
  const { source, target, bystander } = solids;
  source.addBoxBrush(3, SolidOperation.Additive);
  target.addBoxBrush(3, SolidOperation.Additive);
  bystander.addBoxBrush(2, SolidOperation.Additive);
  for (const model of [source, target]) fixtureFarBrushAdd(model);
  const mover = source.addBoxBrush(1.2, SolidOperation.Additive);
  fixtureBrushPlaceNear(source, mover, target, new THREE.Vector3(1.4, 0.5, 0.2), FIXTURE_MOVER_NAME);
  const group = new THREE.Group();
  group.name = FIXTURE_GROUP_NAME;
  markAsSolidCsgGroup(group, SolidOperation.Subtractive);
  source.root.add(group);
  group.position.set(0.3, 0.1, -0.2);
  group.rotation.set(0, 0.25, 0);
  const groupChild = source.addBoxBrush(0.8, SolidOperation.Additive, group);
  fixtureBrushPlaceNear(source, groupChild, target, new THREE.Vector3(-1.3, 1.2, 0.4), 'Group Child Brush');
  for (const model of [source, target, bystander]) fixtureModelRebuildFull(model);
  return { ...solids, mover, group, groupChild };
}

/**
 * Recompiles a solid from scratch.
 *
 * @param model Solid to compile.
 */
export function fixtureModelRebuildFull(model: SolidModel): void {
  model.syncBrushOrderFromScene();
  model.markDirty();
  model.rebuild(true);
}

/**
 * Lists the result triangles of a solid as sorted, rounded position keys so two
 * compiles can be compared regardless of triangle order.
 *
 * @param model Compiled solid.
 * @returns Sorted triangle keys in model space.
 */
export function fixtureResultTriangles(model: SolidModel): string[] {
  const geometry = model.getResultMesh().geometry;
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const count = index ? index.count : position.count;
  const triangles: string[] = [];
  for (let corner = 0; corner + 2 < count; corner += 3) {
    const keys = [0, 1, 2].map((offset) => {
      const vertex = index ? index.getX(corner + offset) : corner + offset;
      return [position.getX(vertex), position.getY(vertex), position.getZ(vertex)].map((v) => v.toFixed(4)).join(',');
    });
    const start = keys.indexOf([...keys].sort()[0] ?? '');
    triangles.push([...keys.slice(start), ...keys.slice(0, start)].join(' '));
  }
  return triangles.sort();
}

/**
 * Returns the world matrix elements of an object.
 *
 * @param object Scene object.
 * @returns Column-major matrix elements.
 */
export function fixtureWorldMatrix(object: THREE.Object3D): number[] {
  object.updateWorldMatrix(true, false);
  return object.matrixWorld.toArray();
}
