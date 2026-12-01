import * as THREE from 'three';
import type { SolidModelOpsHost } from '@/solid/model/solid_model_ops.js';
import { SolidModel } from '@/solid/model/solid_model.js';
import { modifierBevelRefreshScene } from '@/modifier/compile/modifier_bevel_scene_refresh.js';
import { modifierStackDerivedByRoot } from '@/modifier/stack/evaluate/modifier_stack_compile.js';
import { ModifierVolume, modifierVolumeSceneRoot } from '@/modifier/stack/modifier_volume.js';
import {
  hierarchySeedBrushIdsByModelCollect,
  hierarchySeedBrushIdsCollectUnder,
} from './solid_hierarchy_seed_collector.js';

/**
 * After group/ungroup/reparent on one solid: resync evaluation order and
 * recompile only seed brushes plus cached touch peers. Evaluation-order changes
 * no longer force a full-map rebuild (same partial strategy as To First/Last).
 *
 * @param host Solid model host.
 * @param seedBrushIds Brushes whose hierarchy placement changed.
 */
export function hierarchyMutationRefreshOnHost(host: SolidModelOpsHost, seedBrushIds: readonly string[]): void {
  host.brushes.syncBrushOrderFromScene();
  const dirtyBrushIds = expandHierarchySeedsWithTouchPeers(host, seedBrushIds);
  host.pipeline.clearRoutingTables();
  if (dirtyBrushIds.size === 0) {
    host.markDirty();
  } else {
    host.markBrushesDirty(dirtyBrushIds);
  }
  host.rebuild(true);
}

/**
 * Expands hierarchy seeds with one-hop cached touch peers for partial CSG.
 *
 * @param host Solid model host.
 * @param seedBrushIds Moved or regrouped brush ids.
 * @returns Dirty set for markBrushesDirty.
 */
function expandHierarchySeedsWithTouchPeers(host: SolidModelOpsHost, seedBrushIds: readonly string[]): Set<string> {
  const dirtyBrushIds = new Set<string>(seedBrushIds);
  for (const brushId of seedBrushIds) {
    for (const peerId of host.pipeline.getCachedTouchPeerIds(brushId)) {
      dirtyBrushIds.add(peerId);
    }
  }
  return dirtyBrushIds;
}

/**
 * Refreshes only solid models that own the given hierarchy roots, using brush
 * descendants under those roots as partial CSG seeds. Unrelated solids are left
 * untouched.
 *
 * @param seedRoots Hierarchy nodes that moved, grouped, or ungrouped.
 */
export function hierarchyMutationRefreshFromRoots(seedRoots: readonly THREE.Object3D[]): void {
  const seedsByModel = hierarchySeedBrushIdsByModelCollect(seedRoots);
  for (const [model, seedIds] of seedsByModel) {
    model.hierarchyMutationRefresh(Array.from(seedIds));
  }
  const stacked = hierarchyMutationStackModels(seedRoots);
  for (const scene of new Set(Array.from(stacked, (model) => modifierVolumeSceneRoot(model.root)))) {
    modifierBevelRefreshScene(scene);
  }
  // Brush order follows the scene again with the pieces at their new place.
  for (const model of stacked) model.refreshAfterHistoryChange();
}

/**
 * Lists the solids whose generator or volume output a hierarchy change moved: a
 * moved subtree holds a generator or volume, or its solid has derived pieces.
 * Their pieces sit in the CSG tree where their node sits, so they must be
 * placed again, as a brush moved there would be; brush seeds alone miss them.
 *
 * @param seedRoots Hierarchy nodes that moved, grouped, or ungrouped.
 * @returns Solids to re-evaluate.
 */
function hierarchyMutationStackModels(seedRoots: readonly THREE.Object3D[]): Set<SolidModel> {
  const models = new Set<SolidModel>();
  for (const root of seedRoots) {
    const model = SolidModel.fromObject(root);
    if (model && (modifierStackDerivedByRoot.has(model.root) || hierarchySubtreeHoldsVolume(root))) models.add(model);
  }
  return models;
}

/**
 * Returns whether a hierarchy subtree holds a generator or modifier volume.
 *
 * @param root Subtree root to scan.
 * @returns True when the root or a descendant is a volume.
 */
export function hierarchySubtreeHoldsVolume(root: THREE.Object3D): boolean {
  let holds = false;
  root.traverse((node) => {
    holds ||= ModifierVolume.isVolume(node);
  });
  return holds;
}

/**
 * Collects unique brush ids under several hierarchy roots for one solid.
 *
 * @param model Owning solid model.
 * @param seedRoots Hierarchy roots to scan.
 * @returns Unique brush instance ids.
 */
export function hierarchySeedBrushIdsCollectUnderRoots(
  model: SolidModel,
  seedRoots: readonly THREE.Object3D[],
): string[] {
  const seedIds = new Set<string>();
  for (const root of seedRoots) {
    for (const brushId of hierarchySeedBrushIdsCollectUnder(model, root)) {
      seedIds.add(brushId);
    }
  }
  return Array.from(seedIds);
}

/**
 * Resyncs evaluation order from the scene and marks only the seed brushes and
 * their cached touch peers dirty, clearing routing tables, without rebuilding.
 * An empty seed list marks the whole model dirty.
 *
 * @param model Solid model whose sibling order changed.
 * @param seedBrushIds Brushes whose evaluation order or operation changed.
 */
export function hierarchyOrderSeedsMarkDirty(model: SolidModel, seedBrushIds: Iterable<string>): void {
  model.syncBrushOrderFromScene();
  const dirtyBrushIds = new Set<string>(seedBrushIds);
  for (const brushId of [...dirtyBrushIds]) {
    for (const peerId of model.getCachedTouchPeerIds(brushId)) dirtyBrushIds.add(peerId);
  }
  model.clearRoutingTables();
  if (dirtyBrushIds.size === 0) model.markDirty();
  else model.markBrushesDirty(dirtyBrushIds);
}
