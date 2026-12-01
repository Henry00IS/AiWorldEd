import type * as THREE from 'three';
import { SolidModel } from '@/solid/model/solid_model.js';
import { modifierBevelRefreshScene } from '@/modifier/compile/modifier_bevel_scene_refresh.js';
import { modifierStackDerivedByRoot } from '@/modifier/stack/evaluate/modifier_stack_compile.js';
import { modifierVolumeSceneRoot } from '@/modifier/stack/modifier_volume.js';
import { hierarchySeedBrushIdsCollectUnder } from './solid_hierarchy_seed_collector.js';
import { hierarchyOrderSeedsMarkDirty, hierarchySubtreeHoldsVolume } from './solid_hierarchy_mutation_refresh.js';

/**
 * Hands the brushes of hierarchy subtrees from one solid model to another and
 * recompiles only the solids involved: partial CSG seeded by the moved brushes
 * in the receiving solid and by their former touch peers in the giving solid. A
 * subtree holding a generator or modifier volume recompiles both solids in
 * full, since their derived pieces change.
 */
export class SolidHierarchyModelTransfer {
  private readonly seedsByModel = new Map<SolidModel, Set<string>>();
  private readonly fullModels = new Set<SolidModel>();

  /**
   * Moves brush ownership of a subtree that already sits in the receiving
   * solid's tree. Brushes keep their ids, meshes and surfaces; their model
   * transform is pulled from the mesh at its new place.
   *
   * @param root Moved subtree root.
   * @param source Solid that owned the subtree, or null for a modifier volume
   *   entering from outside solids.
   * @param target Solid that receives the subtree, or null for a modifier
   *   volume leaving solids.
   */
  ownershipMove(root: THREE.Object3D, source: SolidModel | null, target: SolidModel | null): void {
    if (!source || !target) {
      this.volumeMoveRecord(source ?? target);
      return;
    }
    const brushIds = hierarchySeedBrushIdsCollectUnder(source, root);
    if (source !== target) this.brushesHandOver(brushIds, source, target);
    this.seedsEnsure(source);
    const seeds = this.seedsEnsure(target);
    for (const brushId of brushIds) seeds.add(brushId);
    if (source !== target && hierarchySubtreeHoldsVolume(root)) {
      this.fullModels.add(source);
      this.fullModels.add(target);
    }
  }

  /**
   * Records a modifier volume entering or leaving a solid tree, which
   * recompiles that solid in full.
   *
   * @param model Solid the volume entered or left, or null.
   */
  private volumeMoveRecord(model: SolidModel | null): void {
    if (!model) return;
    this.seedsEnsure(model);
    this.fullModels.add(model);
  }

  /**
   * Releases brushes from one solid and adopts them into another.
   *
   * @param brushIds Brush ids to hand over.
   * @param source Giving solid.
   * @param target Receiving solid.
   */
  private brushesHandOver(brushIds: readonly string[], source: SolidModel, target: SolidModel): void {
    const released = source.releaseBrushesForTransfer(brushIds);
    for (const brush of released) brush.pullTransformFromMesh();
    target.adoptPlacedBrushes(released);
  }

  /**
   * Returns the seed set of a solid, registering the solid as touched.
   *
   * @param model Touched solid.
   * @returns Mutable seed set.
   */
  private seedsEnsure(model: SolidModel): Set<string> {
    let seeds = this.seedsByModel.get(model);
    if (!seeds) {
      seeds = new Set();
      this.seedsByModel.set(model, seeds);
    }
    return seeds;
  }

  /**
   * Returns the solids this transfer touched.
   *
   * @returns Giving and receiving solids.
   */
  touchedModels(): SolidModel[] {
    return [...this.seedsByModel.keys()];
  }

  /** Recompiles every touched solid once and refreshes bevel modifiers. */
  refresh(): void {
    const scenes = new Set<THREE.Object3D>();
    for (const [model, seeds] of this.seedsByModel) {
      if (!model.root.parent) continue;
      this.modelRecompile(model, seeds);
      if (this.fullModels.has(model) || modifierStackDerivedByRoot.has(model.root)) {
        scenes.add(modifierVolumeSceneRoot(model.root));
      }
    }
    for (const scene of scenes) modifierBevelRefreshScene(scene);
  }

  /**
   * Recompiles one touched solid with the cheapest exact strategy.
   *
   * @param model Touched solid.
   * @param seeds Moved brush ids that now belong to the solid.
   */
  private modelRecompile(model: SolidModel, seeds: ReadonlySet<string>): void {
    model.syncBrushOrderFromScene();
    if (this.fullModels.has(model)) model.markDirty();
    else if (seeds.size > 0) hierarchyOrderSeedsMarkDirty(model, seeds);
    model.rebuild(true);
    if (modifierStackDerivedByRoot.has(model.root)) model.refreshAfterHistoryChange();
  }
}
