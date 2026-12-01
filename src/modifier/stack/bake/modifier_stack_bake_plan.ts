import * as THREE from 'three';
import type { SolidBrush } from '@/solid/brush/solid_brush.js';
import type { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';
import type { SolidModel } from '@/solid/model/solid_model.js';
import { SolidModelRegistry } from '@/solid/model/solid_model_registry.js';
import type {
  FaceSurfaceDescription,
  FaceSurfaceDescriptionSerialized,
} from '@/texture/uv_matrix/face_surface_description.js';
import { serializeFaceSurface } from '@/texture/uv_matrix/face_surface_description.js';
import { modifierSmoothFaces } from '@/modifier/smooth/modifier_smooth_shading.js';
import { modifierStackAuthoredBevelDerive } from '@/modifier/stack/evaluate/modifier_stack_authored_bevel.js';
import {
  modifierStackCaptureOf,
  modifierStackRecordsSeed,
  modifierStackReplacements,
  modifierStackRunCapture,
  modifierStackSharedCreate,
} from '@/modifier/stack/evaluate/modifier_stack_compile.js';
import { ModifierVolume, modifierGeneratorsActive, modifierVolumeSceneRoot } from '@/modifier/stack/modifier_volume.js';
import { ModifierStackRecords } from '@/modifier/stack/evaluate/modifier_stack_records.js';
import type { ModifierStackUnit } from '@/modifier/stack/modifier_stack_types.js';
import { modifierStackBakeGroupChains, type ModifierStackBakeGroup } from './modifier_stack_bake_groups.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';

/** Brush geometry and surfaces, enough to restore an authored brush. */
export interface ModifierStackBakeShape {
  /** Convex topology in brush-local space. */
  brush: SolidBrush;
  /** Default surface. */
  defaultSurface: FaceSurfaceDescriptionSerialized;
  /** Per-face surfaces. */
  faceSurfaces: (FaceSurfaceDescriptionSerialized | undefined)[];
  /** False when the brush leaves the CSG, such as one a bisect cut away. */
  visible: boolean;
}

/** New authored brush made from one derived brush. */
export interface ModifierStackBakeCreation {
  /** Display name of the derived brush. */
  name: string;
  /** Source brush operation. */
  operation: SolidBrushInstance['operation'];
  /** Model-local position of the recentred brush. */
  position: THREE.Vector3;
  /** Topology centred on its own origin. */
  brush: SolidBrush;
  /** Face surfaces in the recentred frame. */
  surfaces: FaceSurfaceDescription[];
  /** Scene-order anchor: the authored node or volume slot it follows. */
  anchor: Pick<ModifierStackUnit, 'origin' | 'slot'>;
  /** CSG groups the brush sits in, outermost first. */
  groups: readonly ModifierStackBakeGroup[];
}

/** Everything one solid needs to bake a volume. */
export interface ModifierStackBakeModelPlan {
  /** Solid model. */
  model: SolidModel;
  /** Brushes to create, in output order. */
  created: ModifierStackBakeCreation[];
  /** Authored brushes whose shape the volume chamfered, reshaped or removed. */
  replaced: { id: string; before: ModifierStackBakeShape; after: ModifierStackBakeShape }[];
  /** Generator nodes baked along with the volume, which the bake removes. */
  removed: THREE.Object3D[];
}

/**
 * Evaluates one volume against every solid, without touching the live scene,
 * and lists what baking would create and reshape.
 *
 * @param volume Modifier volume to bake.
 * @returns One plan per solid the volume changes.
 */
export function modifierStackBakePlan(volume: THREE.Object3D): ModifierStackBakeModelPlan[] {
  const sceneRoot = modifierVolumeSceneRoot(volume);
  sceneRoot.updateMatrixWorld(true);
  const plans: ModifierStackBakeModelPlan[] = [];
  for (const model of SolidModelRegistry.collectUnder(sceneRoot)) {
    const plan = modifierStackBakeModel(model, volume, sceneRoot);
    if (plan.created.length + plan.replaced.length + plan.removed.length > 0) plans.push(plan);
  }
  return plans;
}

/**
 * Plans the bake for one solid. A volume that touches generator pieces bakes
 * those generators too: their pieces become brushes with the volume's effect,
 * since a live generator cannot keep it.
 *
 * @param model Solid model.
 * @param volume Modifier volume or generator node.
 * @param sceneRoot Scene root.
 * @returns Plan for this solid.
 */
function modifierStackBakeModel(
  model: SolidModel,
  volume: THREE.Object3D,
  sceneRoot: THREE.Object3D,
): ModifierStackBakeModelPlan {
  const authored = model.getBrushes();
  const generators = ModifierVolume.isGenerator(volume) ? [] : modifierStackBakeGenerators(model, sceneRoot);
  const capture = modifierStackCaptureOf(
    volume,
    authored,
    model.root,
    new Map(generators.map((node) => [node.node, node.units])),
  );
  const operands = [...authored, ...generators.flatMap((node) => node.units.flatMap((unit) => unit.brushes))];
  const { run, swapped } = modifierStackBakeRun(capture, operands, model, sceneRoot);
  const touched = generators.filter((node) =>
    node.units.some((unit) => capture.units.some((captured) => captured.brushes === unit.brushes)),
  );
  const own = modifierStackBakeOwn(volume, run.units);
  const created = [...touched.flatMap((node) => modifierStackBakePieces(node, swapped)), ...own];
  const replaced = [...swapped.entries()].flatMap(([id, standIn]) =>
    modifierStackBakeReplacement(authored, id, standIn),
  );
  return { model, created, replaced, removed: touched.map((node) => node.node) };
}

/**
 * Turns what the baked volume or generator itself outputs into creations; a
 * generator keeps its operation through a group.
 *
 * @param volume Baked volume or generator node.
 * @param units Its output units.
 * @returns Creations.
 */
function modifierStackBakeOwn(
  volume: THREE.Object3D,
  units: readonly ModifierStackUnit[],
): ModifierStackBakeCreation[] {
  if (ModifierVolume.isGenerator(volume)) return modifierStackBakeGenerated(units, (unit) => unit.brushes, volume.name);
  return units.flatMap((unit) => modifierStackBakeUnit(unit, unit.brushes, volume.name));
}

/** A generator node of the solid with the pieces it builds. */
interface ModifierStackBakeGenerator {
  /** Generator node. */
  node: THREE.Object3D;
  /** Its pieces. */
  units: ModifierStackUnit[];
}

/**
 * Builds every active generator node of a solid, like the first compile phase.
 *
 * @param model Solid model.
 * @param sceneRoot Scene root.
 * @returns Nodes with their pieces.
 */
function modifierStackBakeGenerators(model: SolidModel, sceneRoot: THREE.Object3D): ModifierStackBakeGenerator[] {
  const shared = modifierStackSharedCreate(model.root, new ModifierStackRecords(), (brush) => brush);
  return modifierGeneratorsActive(model.root).map((node) => ({
    node,
    units: modifierStackRunCapture(modifierStackCaptureOf(node, [], model.root), shared, sceneRoot).units,
  }));
}

/**
 * Runs the baked volume and merges what it did to its operands.
 *
 * @param capture Volume capture.
 * @param operands Authored brushes and generator pieces.
 * @param model Solid model.
 * @param sceneRoot Scene root.
 * @returns The run and each operand's replacement by id.
 */
function modifierStackBakeRun(
  capture: ReturnType<typeof modifierStackCaptureOf>,
  operands: readonly SolidBrushInstance[],
  model: SolidModel,
  sceneRoot: THREE.Object3D,
) {
  const bevel = modifierStackAuthoredBevelDerive([capture]);
  const shared = modifierStackSharedCreate(
    model.root,
    modifierStackRecordsSeed(operands, bevel.derived),
    (brush) => bevel.standIns.get(brush.id) ?? brush,
  );
  const run = modifierStackRunCapture(capture, shared, sceneRoot);
  return { run, swapped: new Map([...bevel.standIns, ...modifierStackReplacements(operands, [run])]) };
}

/**
 * Turns a baked generator's pieces into creations, with what the volume did to
 * each piece; pieces it removed are dropped.
 *
 * @param generator Generator node and its pieces.
 * @param swapped Replacement per piece id.
 * @returns Creations.
 */
function modifierStackBakePieces(
  generator: ModifierStackBakeGenerator,
  swapped: ReadonlyMap<string, SolidBrushInstance>,
): ModifierStackBakeCreation[] {
  return modifierStackBakeGenerated(
    generator.units,
    (unit) => unit.brushes.map((brush) => swapped.get(brush.id) ?? brush).filter((brush) => brush.visible),
    generator.node.name,
  );
}

/**
 * Turns a generator's pieces into creations that keep its CSG operation and
 * groups. A top-level piece that stands alone takes the operation itself;
 * several top-level pieces in a row with the same operation go into one group
 * with that operation and add inside it, so a subtracted shape stays one
 * subtracted shape. Pieces already inside the generator's own CSG groups keep
 * those groups.
 *
 * @param units Generator units in output order.
 * @param brushesOf Brushes to create for a unit.
 * @param name Generator name the brushes and group are named after.
 * @returns Creations.
 */
function modifierStackBakeGenerated(
  units: readonly ModifierStackUnit[],
  brushesOf: (unit: ModifierStackUnit) => readonly SolidBrushInstance[],
  name: string,
): ModifierStackBakeCreation[] {
  const creations = units.flatMap((unit) => modifierStackBakeUnit(unit, brushesOf(unit), name));
  return modifierStackBakeRuns(creations).flatMap((run) => {
    const operation = run[0]?.operation ?? SolidOperation.Additive;
    if (run.length < 2 || run[0]?.groups.length) return run;
    const group = { name, operation };
    return run.map((creation) => ({ ...creation, operation: SolidOperation.Additive, groups: [group] }));
  });
}

/**
 * Splits creations into runs of top-level pieces with the same operation, such
 * as the cut pieces and the filled-back pieces of a subtracting generator. A
 * piece inside a CSG group is a run of its own.
 *
 * @param creations Creations in output order.
 * @returns Runs in order.
 */
function modifierStackBakeRuns(creations: readonly ModifierStackBakeCreation[]): ModifierStackBakeCreation[][] {
  const runs: ModifierStackBakeCreation[][] = [];
  for (const creation of creations) {
    const last = runs[runs.length - 1];
    const joins = last?.[0] && last[0].groups.length === 0 && creation.groups.length === 0;
    if (last && joins && last[0]?.operation === creation.operation) last.push(creation);
    else runs.push([creation]);
  }
  return runs;
}

/**
 * Turns brushes of one unit into creations anchored where the unit sits, inside
 * the same CSG groups as in the unit.
 *
 * @param unit Unit.
 * @param brushes Its brushes to create.
 * @param fallbackName Name for brushes that have none.
 * @returns Creations.
 */
function modifierStackBakeUnit(
  unit: ModifierStackUnit,
  brushes: readonly SolidBrushInstance[],
  fallbackName: string,
): ModifierStackBakeCreation[] {
  const chains = modifierStackBakeGroupChains(unit);
  return brushes.map((brush) => {
    const creation = modifierStackBakeCreationOf(brush, { origin: unit.origin, slot: unit.slot });
    const groups = chains.get(brush.id) ?? [];
    return { ...creation, name: creation.name || fallbackName, groups };
  });
}

/**
 * Describes the reshape of one chamfered authored brush.
 *
 * @param authored Authored brushes.
 * @param id Brush id.
 * @param standIn Chamfered stand-in.
 * @returns Zero or one replacement.
 */
function modifierStackBakeReplacement(
  authored: readonly SolidBrushInstance[],
  id: string,
  standIn: SolidBrushInstance,
): ModifierStackBakePlanReplacement[] {
  const source = authored.find((brush) => brush.id === id);
  if (!source) return [];
  return [{ id, before: modifierStackBakeShapeOf(source), after: modifierStackBakeSmoothShapeOf(standIn) }];
}

type ModifierStackBakePlanReplacement = ModifierStackBakeModelPlan['replaced'][number];

/**
 * Captures the topology and surfaces of a brush.
 *
 * @param instance Brush.
 * @returns Detached shape.
 */
export function modifierStackBakeShapeOf(instance: SolidBrushInstance): ModifierStackBakeShape {
  return {
    brush: instance.brush.clone(),
    defaultSurface: instance.serializeDefaultSurface(),
    faceSurfaces: instance.serializeFaceSurfaces(),
    visible: instance.visible,
  };
}

/**
 * Captures a reshaped brush, storing its smooth shading in every face so the
 * baked brush keeps it.
 *
 * @param instance Reshaped stand-in.
 * @returns Detached shape.
 */
function modifierStackBakeSmoothShapeOf(instance: SolidBrushInstance): ModifierStackBakeShape {
  const shape = modifierStackBakeShapeOf(instance);
  const smooth = modifierSmoothFaces(instance);
  if (smooth.length === 0) return shape;
  const faceSurfaces = instance.brush.faces.map((_, index) => {
    const surface = serializeFaceSurface(instance.getFaceSurface(index));
    const faceSmooth = smooth[index];
    return faceSmooth ? { ...surface, smooth: faceSmooth } : surface;
  });
  return { ...shape, faceSurfaces };
}

/**
 * Recentres a derived brush on its vertex centroid so the new authored brush
 * gets a sensible pivot; UVs follow so textures do not move. A piece posed in
 * its solid, such as one of a generator that keeps a texture frame from another
 * solid, is first expressed in model space.
 *
 * @param derived Derived brush, in model space or posed in it.
 * @param anchor Scene-order anchor of its unit.
 * @returns Creation record.
 */
function modifierStackBakeCreationOf(
  derived: SolidBrushInstance,
  anchor: ModifierStackBakeCreation['anchor'],
): Omit<ModifierStackBakeCreation, 'groups'> {
  const pose = derived.getModelSpaceMatrix();
  const brush = derived.brush.clone();
  brush.transformVertices(pose);
  const center = new THREE.Vector3();
  for (const vertex of brush.vertices) center.add(vertex);
  center.divideScalar(Math.max(1, brush.vertices.length));
  brush.transformVertices(new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z));
  const shift = pose.invert().multiply(new THREE.Matrix4().makeTranslation(center.x, center.y, center.z));
  const smooth = modifierSmoothFaces(derived);
  const surfaces = derived.brush.faces.map((_, index) => {
    const surface = derived.getFaceSurface(index);
    surface.uv = surface.uv.multiplyMatrix4(shift);
    const faceSmooth = smooth[index];
    if (faceSmooth) surface.smooth = faceSmooth;
    return surface;
  });
  return { name: derived.name, operation: derived.operation, position: center, brush, surfaces, anchor };
}
