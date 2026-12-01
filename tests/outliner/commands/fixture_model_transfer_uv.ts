import * as THREE from 'three';
import { modifierBevelRefreshScene } from '@/modifier/compile/modifier_bevel_scene_refresh.js';
import { modifierGeneratorNodeCreate } from '@/modifier/stack/modifier_generator_node.js';
import {
  modifierVolumeTemplateCreate,
  modifierVolumeTemplateEntries,
} from '@/modifier/stack/modifier_volume_templates.js';
import { modifierStackOwnerDecode } from '@/modifier/stack/owner/modifier_stack_owner.js';
import { ModifierVolumeBevel } from '@/modifier/volume/modifier_volume_bevel.js';
import { markAsSolidCsgGroup } from '@/solid/model/solid_group.js';
import { SolidModel } from '@/solid/model/solid_model.js';
import type { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import { SurfaceUvMatrix } from '@/texture/uv_matrix/surface_uv_matrix.js';

/** What moves between the two solids in a UV fixture. */
export type FixtureUvContent =
  | 'brush'
  | 'nested group'
  | 'stairs generator'
  | 'arch generator'
  | 'world bevel volume'
  | 'local bevel volume'
  | 'brush modifier stack'
  | 'shatter volume';

/** Every content kind, for test tables. */
export const FIXTURE_UV_CONTENTS: readonly FixtureUvContent[] = [
  'brush',
  'nested group',
  'stairs generator',
  'arch generator',
  'world bevel volume',
  'local bevel volume',
  'brush modifier stack',
  'shatter volume',
];

/** World point the moved content sits at, away from both base blocks. */
const FIXTURE_UV_SPOT = new THREE.Vector3(5, 1, 0);

/** Two solids with different poses and the content that moves between them. */
export interface FixtureUvScene {
  world: THREE.Group;
  source: SolidModel;
  target: SolidModel;
  /** Subtree root that moves. */
  mover: THREE.Object3D;
  /** Texture stick setting of each solid. */
  stick: ReadonlyMap<SolidModel, boolean>;
}

/** One result triangle in world space with its texture coordinates. */
export interface FixtureUvTriangle {
  corners: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  uvs: [THREE.Vector2, THREE.Vector2, THREE.Vector2];
  normal: THREE.Vector3;
}

/** Result of comparing what two compiles render. */
export interface FixtureUvComparison {
  /** Sample points of one compile with no surface of the other there. */
  unmatched: number;
  /** Largest texture coordinate difference at a matched sample. */
  worst: number;
  /** Samples taken. */
  samples: number;
}

/**
 * Builds the source and target solids: translated, turned about all three axes,
 * and scaled differently; the target optionally stretched unevenly.
 *
 * @param stretchTarget True gives the target a non-uniform scale.
 * @returns World and the two solids, not compiled yet.
 */
function fixtureUvSolids(stretchTarget: boolean): Pick<FixtureUvScene, 'world' | 'source' | 'target'> {
  const world = new THREE.Group();
  const source = new SolidModel('UV Source Solid');
  source.root.position.set(2.5, -1, 3);
  source.root.rotation.set(0.1, 0.6, -0.2);
  source.root.scale.setScalar(0.8);
  const target = new SolidModel('UV Target Solid');
  target.root.position.set(-4, 1.5, 2);
  target.root.rotation.set(0.3, -0.4, 0.2);
  target.root.scale.setScalar(1.25);
  if (stretchTarget) target.root.scale.set(1, 2, 0.5);
  world.add(source.root, target.root);
  world.updateMatrixWorld(true);
  for (const model of [source, target]) model.addBoxBrush(1, SolidOperation.Additive).mesh?.position.set(-60, 0, 0);
  return { world, source, target };
}

/**
 * Adds a turned, unevenly scaled brush at the fixture spot with one face on a
 * custom turned, offset and scaled texture mapping.
 *
 * @param model Solid that owns the brush.
 * @param parent Parent object inside the solid, or the root when omitted.
 * @returns The brush.
 */
export function fixtureUvBrushAdd(model: SolidModel, parent?: THREE.Object3D): SolidBrushInstance {
  const brush = model.addBoxBrush(1.3, SolidOperation.Additive, parent);
  const mapping = SurfaceUvMatrix.fromTrs(new THREE.Vector2(0.3, 0.1), new THREE.Vector3(1, 0, 0), 25, 0.7, 1.4);
  brush.setFaceSurface(0, { ...brush.getFaceSurface(0), uv: mapping });
  const mesh = brush.mesh;
  if (!mesh?.parent) throw new Error('brush without mesh');
  mesh.parent.updateWorldMatrix(true, false);
  mesh.position.copy(mesh.parent.worldToLocal(FIXTURE_UV_SPOT.clone()));
  mesh.rotation.set(0.2, 0.35, -0.1);
  mesh.scale.set(1, 1.5, 0.7);
  return brush;
}

/**
 * Adds a modifier volume around the fixture spot in the world.
 *
 * @param world Scene world.
 * @param template Volume template id.
 * @param size Edge length of the volume box.
 * @returns The volume.
 */
function fixtureUvVolumeAdd(world: THREE.Object3D, template: string, size: number): THREE.Mesh {
  const volume = modifierVolumeTemplateCreate(template);
  volume.position.copy(FIXTURE_UV_SPOT);
  volume.rotation.set(0, 0.3, 0);
  volume.scale.setScalar(size);
  world.add(volume);
  return volume;
}

/**
 * Adds a bevel volume around the fixture spot with the given UV space.
 *
 * @param world Scene world.
 * @param uvSpace Bevel UV space, world or local.
 */
function fixtureUvBevelAdd(world: THREE.Object3D, uvSpace: 'world' | 'local'): void {
  const volume = fixtureUvVolumeAdd(world, 'bevel', 4);
  ModifierVolumeBevel.writeSettings(volume, { ...ModifierVolumeBevel.readSettings(volume), uvSpace });
}

/**
 * Adds a CSG group, turned and unevenly scaled, holding one brush.
 *
 * @param model Solid that owns the group.
 * @returns The group.
 */
function fixtureUvGroupAdd(model: SolidModel): THREE.Group {
  const group = new THREE.Group();
  group.name = 'UV Group';
  markAsSolidCsgGroup(group, SolidOperation.Additive);
  model.root.add(group);
  group.position.set(1, 1, 0);
  group.rotation.set(0, 0.25, 0.1);
  group.scale.set(1.5, 0.7, 1.1);
  fixtureUvBrushAdd(model, group);
  return group;
}

/**
 * Adds a generator node at the fixture spot.
 *
 * @param model Solid that owns the node.
 * @param kind Generator kind.
 * @returns The node.
 */
function fixtureUvGeneratorAdd(model: SolidModel, kind: string): THREE.Mesh {
  const node = modifierGeneratorNodeCreate(kind);
  model.root.add(node);
  node.position.copy(model.root.worldToLocal(FIXTURE_UV_SPOT.clone()));
  node.rotation.set(0.1, 0.4, 0);
  return node;
}

/**
 * Adds the content that moves, and any volume acting on it.
 *
 * @param solids World and solids.
 * @param content Content kind.
 * @returns Subtree root that moves.
 */
function fixtureUvContentAdd(solids: Pick<FixtureUvScene, 'world' | 'source'>, content: FixtureUvContent) {
  const { world, source } = solids;
  if (content === 'nested group') return fixtureUvGroupAdd(source);
  if (content === 'stairs generator') return fixtureUvGeneratorAdd(source, 'stairs');
  if (content === 'arch generator') return fixtureUvGeneratorAdd(source, 'arch');
  const mesh = fixtureUvBrushAdd(source).mesh as THREE.Mesh;
  if (content === 'world bevel volume') fixtureUvBevelAdd(world, 'world');
  if (content === 'local bevel volume') fixtureUvBevelAdd(world, 'local');
  if (content === 'shatter volume') fixtureUvVolumeAdd(world, 'physicsShatter', 4);
  if (content === 'brush modifier stack')
    modifierStackOwnerDecode(mesh, { modifiers: modifierVolumeTemplateEntries(['linear']) });
  return mesh;
}

/**
 * Builds and compiles a UV fixture.
 *
 * @param content What moves.
 * @param stick Texture stick setting of the source and the target solid.
 * @param stretchTarget True gives the target a non-uniform scale.
 * @returns Compiled scene.
 */
export function fixtureUvScene(
  content: FixtureUvContent,
  stick: { source: boolean; target: boolean },
  stretchTarget = false,
): FixtureUvScene {
  const solids = fixtureUvSolids(stretchTarget);
  solids.source.setUvStickToBrush(stick.source);
  solids.target.setUvStickToBrush(stick.target);
  const mover = fixtureUvContentAdd(solids, content);
  fixtureUvCompile(solids.world);
  const sticks = new Map([
    [solids.source, stick.source],
    [solids.target, stick.target],
  ]);
  return { ...solids, mover, stick: sticks };
}

/**
 * Compiles every solid of a world from scratch, with modifiers.
 *
 * @param world Scene world.
 */
export function fixtureUvCompile(world: THREE.Object3D): void {
  world.updateMatrixWorld(true);
  const models = fixtureUvModels(world);
  for (const model of models) {
    model.syncBrushesFromScene();
    model.markDirty();
  }
  modifierBevelRefreshScene(world);
  for (const model of models) model.rebuild(true);
}

/**
 * Lists the solids of a world.
 *
 * @param world Scene world.
 * @returns Solids in scene order.
 */
export function fixtureUvModels(world: THREE.Object3D): SolidModel[] {
  const models: SolidModel[] = [];
  world.traverse((object) => {
    const model = SolidModel.fromObject(object);
    if (model && model.root === object) models.push(model);
  });
  return models;
}

/**
 * Pulls every solid's brush poses with the texture lock flags of its stick
 * setting, as the editor does after a history step, and recompiles.
 *
 * @param scene UV fixture.
 */
export function fixtureUvEditorSync(scene: FixtureUvScene): void {
  for (const [model, stick] of scene.stick) {
    model.syncBrushesFromScene({ positionLock: stick, stretchLock: stick });
    model.rebuild(true);
  }
}

/**
 * Reads one result mesh triangle in world space.
 *
 * @param model Solid.
 * @param corner First corner index of the triangle.
 * @returns Triangle, or null when degenerate.
 */
function fixtureUvTriangleRead(model: SolidModel, corner: number): FixtureUvTriangle | null {
  const geometry = model.getResultMesh().geometry;
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  const index = geometry.getIndex();
  const vertex = (offset: number) => (index ? index.getX(corner + offset) : corner + offset);
  const point = (at: number) =>
    new THREE.Vector3().fromBufferAttribute(position, at).applyMatrix4(model.root.matrixWorld);
  const corners: FixtureUvTriangle['corners'] = [point(vertex(0)), point(vertex(1)), point(vertex(2))];
  const uvs: FixtureUvTriangle['uvs'] = [0, 1, 2].map((offset) =>
    new THREE.Vector2().fromBufferAttribute(uv, vertex(offset)),
  ) as FixtureUvTriangle['uvs'];
  const normal = new THREE.Triangle(...corners).getNormal(new THREE.Vector3());
  return normal.lengthSq() > 0.5 ? { corners, uvs, normal } : null;
}

/**
 * Lists every result triangle of every solid of a world.
 *
 * @param world Scene world.
 * @returns Triangles in world space with their texture coordinates.
 */
export function fixtureUvTriangles(world: THREE.Object3D): FixtureUvTriangle[] {
  world.updateMatrixWorld(true);
  const triangles: FixtureUvTriangle[] = [];
  for (const model of fixtureUvModels(world)) {
    const geometry = model.getResultMesh().geometry;
    const count = geometry.getIndex()?.count ?? geometry.getAttribute('position').count;
    for (let corner = 0; corner + 2 < count; corner += 3) {
      const triangle = fixtureUvTriangleRead(model, corner);
      if (triangle) triangles.push(triangle);
    }
  }
  return triangles;
}

/** Barycentric weights of the sample points taken inside each triangle. */
const FIXTURE_UV_SAMPLE_WEIGHTS: readonly [number, number, number][] = [
  [0.6, 0.2, 0.2],
  [0.2, 0.6, 0.2],
  [0.2, 0.2, 0.6],
  [1 / 3, 1 / 3, 1 / 3],
];

/**
 * Interpolates a point and its texture coordinates inside a triangle.
 *
 * @param triangle Triangle.
 * @param weights Barycentric weights.
 * @returns World point and texture coordinates.
 */
function fixtureUvSample(triangle: FixtureUvTriangle, weights: readonly number[]) {
  const point = new THREE.Vector3();
  const uv = new THREE.Vector2();
  triangle.corners.forEach((corner, index) => point.addScaledVector(corner, weights[index] ?? 0));
  triangle.uvs.forEach((coordinate, index) => uv.addScaledVector(coordinate, weights[index] ?? 0));
  return { point, uv };
}

/**
 * Returns the texture coordinates other triangles facing the same way render at
 * a world point.
 *
 * @param triangles Triangles to search.
 * @param point World point.
 * @param normal Facing of the sampled surface.
 * @returns Interpolated coordinates of each covering triangle.
 */
function fixtureUvRenderedAt(
  triangles: readonly FixtureUvTriangle[],
  point: THREE.Vector3,
  normal: THREE.Vector3,
): THREE.Vector2[] {
  const found: THREE.Vector2[] = [];
  const weights = new THREE.Vector3();
  for (const triangle of triangles) {
    if (triangle.normal.dot(normal) < 0.999) continue;
    if (Math.abs(triangle.normal.dot(point.clone().sub(triangle.corners[0]))) > 1e-4) continue;
    THREE.Triangle.getBarycoord(point, ...triangle.corners, weights);
    if (Math.min(weights.x, weights.y, weights.z) < -1e-5) continue;
    found.push(fixtureUvSample(triangle, weights.toArray()).uv);
  }
  return found;
}

/**
 * Compares what one compile renders against another: at points inside every
 * triangle of the first, the second must have surface facing the same way with
 * the same texture coordinates.
 *
 * @param from Triangles sampled.
 * @param to Triangles searched.
 * @returns Comparison.
 */
function fixtureUvCompareOneWay(from: readonly FixtureUvTriangle[], to: readonly FixtureUvTriangle[]) {
  const result: FixtureUvComparison = { unmatched: 0, worst: 0, samples: 0 };
  for (const triangle of from) {
    for (const weights of FIXTURE_UV_SAMPLE_WEIGHTS) {
      const sample = fixtureUvSample(triangle, weights);
      const rendered = fixtureUvRenderedAt(to, sample.point, triangle.normal);
      result.samples++;
      if (rendered.length === 0) result.unmatched++;
      else result.worst = Math.max(result.worst, Math.min(...rendered.map((uv) => uv.distanceTo(sample.uv))));
    }
  }
  return result;
}

/**
 * Compares what two compiles render, both ways.
 *
 * @param before Triangles of the first compile.
 * @param after Triangles of the second compile.
 * @returns Combined comparison.
 */
export function fixtureUvCompare(
  before: readonly FixtureUvTriangle[],
  after: readonly FixtureUvTriangle[],
): FixtureUvComparison {
  const forward = fixtureUvCompareOneWay(before, after);
  const backward = fixtureUvCompareOneWay(after, before);
  return {
    unmatched: forward.unmatched + backward.unmatched,
    worst: Math.max(forward.worst, backward.worst),
    samples: forward.samples + backward.samples,
  };
}
