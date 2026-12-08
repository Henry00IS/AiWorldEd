import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ReplicaCollaborationScene } from '@/collaboration/sync/replica_collaboration_scene.js';
import { TrackerCollaboration } from '@/collaboration/sync/tracker_collaboration_commit.js';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import { modifierGeneratorNodeCreate } from '@/modifier/stack/modifier_generator_node.js';
import { modifierStackParametersCommand } from '@/modifier/stack/modifier_stack_parameters_commit.js';
import { modifierStackInputPatch } from '@/modifier/stack/widgets/modifier_stack_sliders.js';
import {
  MODIFIER_STACK_PATH_INPUT,
  MODIFIER_STACK_PATH_KIND,
  modifierStackPathObjectAsset,
} from '@/modifier/stack/kinds/generator/path/modifier_stack_path_object.js';
import { PATH_ASSET_DEFAULT, pathAssetEncode, type PathAsset } from '@/path/model/path_asset.js';
import { pathAssetClosedSet, pathAssetPointInsert, pathAssetPointMove } from '@/path/model/path_asset_edit.js';
import { pathEditTwist } from '@/path/edit/path_edit_actions.js';

/**
 * Builds an owner and a joiner already synced to an empty world.
 *
 * @returns Owner, joiner and the owner's tracker.
 */
function pair() {
  const owner = new ReplicaCollaborationScene(new THREE.Group());
  owner.locks.selfSet(1);
  owner.baselineInitialize();
  const joiner = new ReplicaCollaborationScene(new THREE.Group());
  joiner.locks.selfSet(2);
  joiner.snapshotApply(JSON.parse(JSON.stringify(owner.snapshotStates())));
  const tracker = new TrackerCollaboration(owner, 1 << 22);
  return { owner, joiner, tracker };
}

/**
 * Returns a replica's copy of an object.
 *
 * @param replica Replica.
 * @param uuid Node id.
 * @returns Object.
 */
function replicaObject(replica: ReplicaCollaborationScene, uuid: string): THREE.Object3D {
  replica.applier.invalidate();
  const object = replica.applier.nodes().get(uuid)?.object;
  if (!object) throw new Error(`missing ${uuid}`);
  return object;
}

/**
 * Sends one side's latest edits to the other.
 *
 * @param to Receiving replica.
 * @param tracker Sender tracker.
 */
function sync(to: ReplicaCollaborationScene, tracker: TrackerCollaboration): void {
  to.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
}

/**
 * Reads the path a Path object stores.
 *
 * @param node Path object.
 * @returns Path.
 */
function pathOf(node: THREE.Object3D): PathAsset {
  return modifierStackPathObjectAsset(ModifierVolume.read(node).modifiers[0]?.parameters ?? {});
}

/**
 * Writes a path into a Path object as the editor does.
 *
 * @param node Path object.
 * @param path Path.
 */
function pathSet(node: THREE.Object3D, path: PathAsset): void {
  const step = ModifierVolume.read(node).modifiers[0];
  if (!step) throw new Error('no step');
  const patch = modifierStackInputPatch(node, step.id, MODIFIER_STACK_PATH_INPUT, pathAssetEncode(path));
  const command = patch ? modifierStackParametersCommand(node, step.id, patch) : null;
  if (!command) throw new Error('no command');
  command.execute();
}

describe('collaboration of Path objects', () => {
  it('shares every kind of path edit with a joiner, closed and twisted paths included', () => {
    const { owner, joiner, tracker } = pair();
    const node = modifierGeneratorNodeCreate(MODIFIER_STACK_PATH_KIND);
    owner.world.add(node);
    sync(joiner, tracker);
    expect(pathOf(replicaObject(joiner, node.uuid))).toEqual(PATH_ASSET_DEFAULT);
    let path = pathAssetPointInsert(PATH_ASSET_DEFAULT, 0, [0.5, 0, 1]);
    path = pathAssetClosedSet(path, true);
    path = pathEditTwist(path, { points: [0, 1], segments: [] }, 720)?.path ?? path;
    path = pathAssetPointMove(path, 1, [0.25, 0.5, 1]);
    pathSet(node, path);
    sync(joiner, tracker);
    expect(pathOf(replicaObject(joiner, node.uuid))).toEqual(path);
  });

  it('shares an undone path edit and an open path back again', () => {
    const { owner, joiner, tracker } = pair();
    const node = modifierGeneratorNodeCreate(MODIFIER_STACK_PATH_KIND);
    owner.world.add(node);
    sync(joiner, tracker);
    const moved = pathAssetPointMove(PATH_ASSET_DEFAULT, 1, [4, 0, 0]);
    pathSet(node, moved);
    sync(joiner, tracker);
    pathSet(node, PATH_ASSET_DEFAULT);
    sync(joiner, tracker);
    expect(pathOf(replicaObject(joiner, node.uuid))).toEqual(PATH_ASSET_DEFAULT);
  });

  it('lets a joiner edit a path and the owner see it', () => {
    const { owner, joiner, tracker } = pair();
    const node = modifierGeneratorNodeCreate(MODIFIER_STACK_PATH_KIND);
    owner.world.add(node);
    sync(joiner, tracker);
    const back = new TrackerCollaboration(joiner, 1 << 22);
    back.commit();
    pathSet(replicaObject(joiner, node.uuid), pathAssetPointMove(PATH_ASSET_DEFAULT, 1, [7, 0, 0]));
    sync(owner, back);
    expect(pathOf(replicaObject(owner, node.uuid)).points[1]).toEqual([7, 0, 0]);
  });

  it('keeps a joiner that missed no step identical after many small drag steps', () => {
    const { owner, joiner, tracker } = pair();
    const node = modifierGeneratorNodeCreate(MODIFIER_STACK_PATH_KIND);
    owner.world.add(node);
    sync(joiner, tracker);
    let path = PATH_ASSET_DEFAULT;
    for (let i = 1; i <= 40; i++) {
      path = pathAssetPointMove(path, 1, [i * 0.25, 0, 0]);
      pathSet(node, path);
      if (i % 7 === 0) sync(joiner, tracker);
    }
    sync(joiner, tracker);
    expect(pathOf(replicaObject(joiner, node.uuid))).toEqual(path);
  });
});
