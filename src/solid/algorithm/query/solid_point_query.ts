import * as THREE from 'three';
import { BrushMembership } from '@/solid/algorithm/spatial/brush_membership.js';
import type { PreparedBrush } from '@/solid/algorithm/compile/solid_compile_types.js';
import { SolidCsgTree, type SolidCsgTreeNode } from '@/solid/algorithm/compile/solid_csg_tree.js';
import { SolidCsgTreeEvaluator } from '@/solid/algorithm/compile/solid_csg_tree_evaluator.js';
import { isSolidBrushMarkedNonConvex } from '@/edit/transform/brush_edit_convexity.js';
import type { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';
import type { SolidModel } from '@/solid/model/solid_model.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';

/** Which brushes a point query evaluates. */
export interface SolidPointQueryOptions {
  /** When true, only brushes the compiler uses (visible and convex). */
  compiledBrushesOnly: boolean;
}

/**
 * Prepares one brush instance for point membership tests.
 *
 * @param instance Brush instance.
 * @returns Prepared brush entry.
 */
export function prepareSolidBrushForQuery(instance: SolidBrushInstance): PreparedBrush {
  instance.pullTransformFromMesh();
  const brush = instance.getModelSpaceBrush();
  return {
    instance,
    brush,
    bounds: brush.computeLocalBounds(),
    overlappingPeerIndices: [],
    operation: instance.operation,
  };
}

/**
 * Tests whether a model-space point is inside a prepared brush volume.
 *
 * @param modelPoint Model-space point.
 * @param entry Prepared brush.
 * @returns True when inside or on boundary.
 */
export function isPointInsidePreparedBrush(modelPoint: THREE.Vector3, entry: PreparedBrush): boolean {
  return BrushMembership.isInsidePlanes(modelPoint, entry.brush.planes);
}

/**
 * Snapshot of one solid model for fast repeated point membership tests: its
 * prepared brushes, CSG tree, and world-to-model transform. Callers narrow a
 * region to the brushes overlapping it and a pruned tree, so each test costs
 * only the nearby brushes.
 */
export class SolidPointQuery {
  readonly prepared: readonly PreparedBrush[];
  readonly tree: SolidCsgTree;
  readonly invertedWorld: boolean;
  /** World-to-model transform at snapshot time. */
  readonly worldToModel: THREE.Matrix4;

  /**
   * Snapshots a solid model from brushes prepared in its evaluation order.
   *
   * @param model Solid model.
   * @param prepared Prepared brushes, from {@link collectSolidQueryBrushes}.
   */
  constructor(model: SolidModel, prepared: readonly PreparedBrush[]) {
    model.root.updateMatrixWorld(true);
    this.prepared = prepared;
    this.tree = SolidCsgTree.fromSceneGraph(model.root, this.prepared);
    this.invertedWorld = model.isInvertedWorld();
    this.worldToModel = model.root.matrixWorld.clone().invert();
  }

  /**
   * Snapshots a solid model, preparing every selected brush now.
   *
   * @param model Solid model.
   * @param options Brush selection.
   * @returns Point query.
   */
  static create(model: SolidModel, options: SolidPointQueryOptions): SolidPointQuery {
    const instances = collectSolidQueryBrushes(model, options);
    return new SolidPointQuery(
      model,
      instances.map((instance) => prepareSolidBrushForQuery(instance)),
    );
  }

  /**
   * Collects the prepared brushes whose bounds overlap a model-space box.
   *
   * @param modelBox Region in model space.
   * @param target Receives prepared indices (cleared first).
   * @returns The target.
   */
  collectRelevant(modelBox: THREE.Box3, target: Set<number>): Set<number> {
    target.clear();
    this.prepared.forEach((entry, index) => {
      if (entry.bounds.intersectsBox(modelBox)) target.add(index);
    });
    return target;
  }

  /**
   * Evaluates membership at a model-space point against a (pruned) tree.
   *
   * @param modelPoint Point in model space.
   * @param tree Tree to evaluate, usually {@link pruneSolidCsgTree} of this one.
   * @param relevant Prepared indices that may contain the point.
   * @returns True when the point is solid.
   */
  isSolidAt(modelPoint: THREE.Vector3, tree: SolidCsgTree, relevant: ReadonlySet<number>): boolean {
    return SolidCsgTreeEvaluator.evaluateMembershipFiltered(
      modelPoint,
      this.prepared,
      tree,
      this.invertedWorld,
      isPointInsidePreparedBrush,
      relevant,
    );
  }
}

/**
 * Returns a model's brushes for point queries, in evaluation order.
 *
 * @param model Solid model.
 * @param options Brush selection.
 * @returns Brush instances.
 */
export function collectSolidQueryBrushes(model: SolidModel, options: SolidPointQueryOptions): SolidBrushInstance[] {
  model.syncBrushOrderFromScene();
  return model.getBrushes().filter((instance) => !options.compiledBrushesOnly || isSolidBrushCompiled(instance));
}

/**
 * Drops tree nodes that cannot change membership inside a region: an additive
 * or subtractive node without relevant brushes contributes nothing there.
 * Intersecting nodes are kept, since an empty intersection still clears solid.
 *
 * @param tree Full tree.
 * @param relevant Prepared indices overlapping the region.
 * @returns Pruned tree with the same membership inside the region.
 */
export function pruneSolidCsgTree(tree: SolidCsgTree, relevant: ReadonlySet<number>): SolidCsgTree {
  return new SolidCsgTree(pruneNodes(tree.roots, relevant));
}

/**
 * Prunes a list of sibling nodes.
 *
 * @param nodes Sibling nodes.
 * @param relevant Relevant prepared indices.
 * @returns Kept nodes, with pruned children.
 */
function pruneNodes(nodes: readonly SolidCsgTreeNode[], relevant: ReadonlySet<number>): SolidCsgTreeNode[] {
  const kept: SolidCsgTreeNode[] = [];
  for (const node of nodes) {
    const pruned = node.kind === 'brush' ? node : { ...node, children: pruneNodes(node.children, relevant) };
    if (node.operation === SolidOperation.Intersecting || hasRelevantLeaf(pruned, relevant)) kept.push(pruned);
  }
  return kept;
}

/**
 * Tells whether a node holds a relevant brush leaf.
 *
 * @param node Tree node.
 * @param relevant Relevant prepared indices.
 * @returns True when some leaf is relevant.
 */
function hasRelevantLeaf(node: SolidCsgTreeNode, relevant: ReadonlySet<number>): boolean {
  if (node.kind === 'brush') return relevant.has(node.preparedIndex);
  return node.children.some((child) => hasRelevantLeaf(child, relevant));
}

/**
 * Tells whether the compiler uses a brush (visible and not marked non-convex).
 *
 * @param instance Brush instance.
 * @returns True when compiled.
 */
export function isSolidBrushCompiled(instance: SolidBrushInstance): boolean {
  return (
    instance.mesh?.visible !== false &&
    instance.visible &&
    !(instance.mesh && isSolidBrushMarkedNonConvex(instance.mesh))
  );
}
