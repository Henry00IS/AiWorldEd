import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SceneSerializer } from '@/io/scene/scene_serializer.js';
import { SceneDeserializer } from '@/io/scene/scene_deserializer.js';
import { SolidModel } from '@/solid/model/solid_model.js';
import { ReplicaCollaborationScene } from '@/collaboration/sync/replica_collaboration_scene.js';
import {
  TrackerCollaboration,
  type TrackerCollaborationCommit,
} from '@/collaboration/sync/tracker_collaboration_commit.js';
import { CommandStack } from '@/commands/command_stack.js';
import { CommandObjectModelTransfer } from '@/outliner/commands/command_object_model_transfer.js';
import { isSolidCsgGroup } from '@/solid/model/solid_group.js';
import { SolidBrushVisual } from '@/solid/model/solid_brush_visual.js';
import {
  FIXTURE_GROUP_NAME,
  FIXTURE_MOVER_NAME,
  fixtureModelTransferScene,
  fixtureResultTriangles,
  fixtureWorldMatrix,
} from '../../outliner/commands/fixture_model_transfer.js';
import {
  fixtureUvCompare,
  fixtureUvScene,
  fixtureUvTriangles,
  type FixtureUvTriangle,
} from '../../outliner/commands/fixture_model_transfer_uv.js';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';

const OWNER = 1;
const JOINER = 2;
const SOLID_NAMES = ['Source Solid', 'Target Solid', 'Bystander Solid'];

/**
 * Creates an owner replica of the transfer scene, normalized through save and
 * load like editor content, and a joiner synced from its snapshot.
 *
 * @returns Owner and joiner.
 */
function replicasPair(): { owner: ReplicaCollaborationScene; joiner: ReplicaCollaborationScene } {
  const normalized = new THREE.Group();
  new SceneDeserializer().deserialize(new SceneSerializer().serialize(fixtureModelTransferScene().world), normalized);
  normalized.updateMatrixWorld(true);
  const owner = new ReplicaCollaborationScene(normalized);
  owner.locks.selfSet(OWNER);
  owner.baselineInitialize();
  const joiner = new ReplicaCollaborationScene(new THREE.Group());
  joiner.locks.selfSet(JOINER);
  joiner.snapshotApply(JSON.parse(JSON.stringify(owner.snapshotStates())));
  return { owner, joiner };
}

/**
 * Finds a solid model by root name.
 *
 * @param replica Replica.
 * @param name Root name.
 * @returns Solid model.
 */
function modelNamed(replica: ReplicaCollaborationScene, name: string): SolidModel {
  const root = replica.world.getObjectByName(name);
  const model = root ? SolidModel.fromObject(root) : null;
  if (!model) throw new Error(`missing ${name}`);
  return model;
}

/**
 * Returns the agreed baseline texts sorted by node id.
 *
 * @param replica Replica.
 * @returns Baseline texts.
 */
function agreedTexts(replica: ReplicaCollaborationScene): string[] {
  return [...replica.baselines.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, baseline]) => baseline.text);
}

/**
 * Requests the selection lock on every synchronized node of subtrees, as the
 * editor does for selected objects.
 *
 * @param replica Replica.
 * @param roots Subtree roots.
 */
function lockSubtrees(replica: ReplicaCollaborationScene, roots: readonly THREE.Object3D[]): void {
  replica.applier.invalidate();
  const nodes = replica.applier.nodes();
  const ids: string[] = [];
  for (const root of roots) {
    root.traverse((object) => {
      const ref = nodes.forObject(object);
      if (ref) ids.push(ref.id);
    });
  }
  replica.locks.requestSet(ids);
}

/**
 * Lists brush and CSG group names under a solid root in scene order.
 *
 * @param model Solid.
 * @returns Names.
 */
function solidTreeNames(model: SolidModel): string[] {
  const names: string[] = [];
  model.root.traverse((object) => {
    if (SolidBrushVisual.isBrushObject(object) || isSolidCsgGroup(object)) names.push(object.name);
  });
  return names;
}

/**
 * Expects the joiner to hold the same agreed states, solid trees and compiled
 * results as the owner.
 *
 * @param owner Owner replica.
 * @param joiner Joiner replica.
 */
function expectReplicasMatch(owner: ReplicaCollaborationScene, joiner: ReplicaCollaborationScene): void {
  expect(agreedTexts(joiner)).toEqual(agreedTexts(owner));
  for (const name of SOLID_NAMES) {
    expect(solidTreeNames(modelNamed(joiner, name))).toEqual(solidTreeNames(modelNamed(owner, name)));
    expect(fixtureResultTriangles(modelNamed(joiner, name))).toEqual(fixtureResultTriangles(modelNamed(owner, name)));
  }
}

/**
 * Moves the fixture's mover brush and CSG group into the target solid on a
 * replica, holding their selection locks first.
 *
 * @param replica Replica that edits.
 * @param stack Undo stack receiving the move.
 * @returns Moved brush mesh.
 */
function moveIntoTarget(replica: ReplicaCollaborationScene, stack: CommandStack): THREE.Object3D {
  const group = replica.world.getObjectByName(FIXTURE_GROUP_NAME);
  const mover = replica.world.getObjectByName(FIXTURE_MOVER_NAME);
  if (!group || !mover) throw new Error('fixture changed');
  lockSubtrees(replica, [group, mover]);
  const target = modelNamed(replica, 'Target Solid');
  stack.push(
    new CommandObjectModelTransfer([
      { object: mover, newParent: target.root, insertBefore: null },
      { object: group, newParent: target.root, insertBefore: null },
    ]),
  );
  return mover;
}

/**
 * Commits the owner's changes and applies them on the joiner.
 *
 * @param tracker Owner tracker.
 * @param joiner Joiner replica.
 * @returns The commit.
 */
function relay(tracker: TrackerCollaboration, joiner: ReplicaCollaborationScene): TrackerCollaborationCommit {
  const commit = tracker.commit();
  joiner.remoteApply(JSON.parse(JSON.stringify(commit.ops)));
  return commit;
}

/**
 * Creates an owner replica of a UV fixture holding a stairs generator, saved
 * and loaded like editor content, and a joiner synced from its snapshot.
 *
 * @returns Owner, joiner and the generator node's name.
 */
function generatorReplicasPair(): {
  owner: ReplicaCollaborationScene;
  joiner: ReplicaCollaborationScene;
  nodeName: string;
} {
  const scene = fixtureUvScene('stairs generator', { source: true, target: false });
  const normalized = new THREE.Group();
  new SceneDeserializer().deserialize(new SceneSerializer().serialize(scene.world), normalized);
  normalized.updateMatrixWorld(true);
  const owner = new ReplicaCollaborationScene(normalized);
  owner.locks.selfSet(OWNER);
  owner.baselineInitialize();
  const joiner = new ReplicaCollaborationScene(new THREE.Group());
  joiner.locks.selfSet(JOINER);
  joiner.snapshotApply(JSON.parse(JSON.stringify(owner.snapshotStates())));
  return { owner, joiner, nodeName: scene.mover.name };
}

/**
 * Expects two compiles to render the same texture coordinates everywhere.
 *
 * @param before Triangles of one compile.
 * @param after Triangles of the other.
 */
function expectSameUvs(before: readonly FixtureUvTriangle[], after: readonly FixtureUvTriangle[]): void {
  const comparison = fixtureUvCompare(before, after);
  expect(comparison.samples).toBeGreaterThan(0);
  expect(comparison.unmatched).toBe(0);
  expect(comparison.worst).toBeLessThan(1e-5);
}

describe('collaboration sync of moves between solid models', () => {
  it('replicates a brush and a CSG group moving to another solid, with the same result on the joiner', () => {
    const { owner, joiner } = replicasPair();
    const tracker = new TrackerCollaboration(owner, 1 << 20);
    const mover = moveIntoTarget(owner, new CommandStack(8));
    const commit = relay(tracker, joiner);
    expect(commit.reverted).toEqual([]);
    expect(commit.ops.length).toBeGreaterThan(0);
    expectReplicasMatch(owner, joiner);
    const joinerMover = joiner.world.getObjectByName(FIXTURE_MOVER_NAME);
    if (!joinerMover) throw new Error('mover missing on joiner');
    const ownerWorld = fixtureWorldMatrix(mover);
    fixtureWorldMatrix(joinerMover).forEach((value, index) => expect(value).toBeCloseTo(ownerWorld[index] ?? NaN, 6));
  });

  it('replicates the undo of a move between solids', () => {
    const { owner, joiner } = replicasPair();
    const tracker = new TrackerCollaboration(owner, 1 << 20);
    const before = SOLID_NAMES.map((name) => fixtureResultTriangles(modelNamed(joiner, name)));
    const stack = new CommandStack(8);
    moveIntoTarget(owner, stack);
    relay(tracker, joiner);
    stack.undo();
    SolidModel.refreshAfterHistoryChange(owner.world);
    relay(tracker, joiner);
    expectReplicasMatch(owner, joiner);
    expect(SOLID_NAMES.map((name) => fixtureResultTriangles(modelNamed(joiner, name)))).toEqual(before);
  });

  it('replicates the texture frame of a generator moved to another solid, so the joiner renders the same UVs', () => {
    const { owner, joiner, nodeName } = generatorReplicasPair();
    const tracker = new TrackerCollaboration(owner, 1 << 20);
    const before = fixtureUvTriangles(joiner.world);
    const node = owner.world.getObjectByName(nodeName);
    const target = modelNamed(owner, 'UV Target Solid');
    if (!node) throw new Error('generator missing');
    lockSubtrees(owner, [node]);
    const stack = new CommandStack(8);
    stack.push(new CommandObjectModelTransfer([{ object: node, newParent: target.root, insertBefore: null }]));
    expect(relay(tracker, joiner).reverted).toEqual([]);
    const joinerNode = joiner.world.getObjectByName(nodeName);
    expect(ModifierVolume.read(node).uvFrame).toHaveLength(16);
    expect(joinerNode && ModifierVolume.read(joinerNode).uvFrame).toEqual(ModifierVolume.read(node).uvFrame);
    expectSameUvs(before, fixtureUvTriangles(joiner.world));
    stack.undo();
    SolidModel.refreshAfterHistoryChange(owner.world);
    relay(tracker, joiner);
    expect(joinerNode && ModifierVolume.read(joinerNode).uvFrame).toBeUndefined();
    expectSameUvs(before, fixtureUvTriangles(joiner.world));
  });
});
