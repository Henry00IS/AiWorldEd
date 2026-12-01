import * as THREE from 'three';
import { CommandStack } from '@/commands/command_stack.js';
import { ReplicaCollaborationScene } from '@/collaboration/sync/replica_collaboration_scene.js';
import { TrackerCollaboration } from '@/collaboration/sync/tracker_collaboration_commit.js';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import { modifierGeneratorNodeCreate } from '@/modifier/stack/modifier_generator_node.js';
import { modifierStackParametersCommit } from '@/modifier/stack/modifier_stack_parameters_commit.js';
import { MODIFIER_STACK_SOLID_SCRIPT_KIND } from '@/modifier/stack/kinds/generator/solid_script/modifier_stack_solid_script_keys.js';
import type { ModifierStackActionTarget } from '@/modifier/stack/modifier_stack_types.js';
import {
  solidScriptDocumentCreate,
  solidScriptDocumentNormalize,
  type SolidScriptDocument,
} from '@/solid_script/document/solid_script_document.js';

/**
 * A shared level: the owner made a Solid Script generator and a joiner holds
 * its own copy of it.
 *
 * @returns Both replicas, the owner's tracker, the generator id and its step
 *   id.
 */
export function sharedGenerator() {
  const owner = new ReplicaCollaborationScene(new THREE.Group());
  owner.locks.selfSet(1);
  owner.baselineInitialize();
  const joiner = new ReplicaCollaborationScene(new THREE.Group());
  joiner.locks.selfSet(2);
  joiner.snapshotApply(JSON.parse(JSON.stringify(owner.snapshotStates())));
  const tracker = new TrackerCollaboration(owner, 1 << 22);
  const node = modifierGeneratorNodeCreate(MODIFIER_STACK_SOLID_SCRIPT_KIND);
  node.name = 'Script';
  owner.world.add(node);
  const stepId = ModifierVolume.read(node).modifiers[0]?.id ?? '';
  const script = solidScriptDocumentCreate([{ command: 'cube' }], 'Shared Script');
  modifierStackParametersCommit(node, stepId, { script }, null);
  const shared = { owner, joiner, tracker, node, stepId };
  sharedSync(shared);
  return shared;
}

/** Parts of a shared level. */
export type SharedGenerator = ReturnType<typeof sharedGenerator>;

/**
 * Sends the owner's latest edits to the joiner.
 *
 * @param shared Shared level.
 */
export function sharedSync(shared: SharedGenerator): void {
  shared.joiner.remoteApply(JSON.parse(JSON.stringify(shared.tracker.commit().ops)));
}

/**
 * Returns the joiner's current copy of the generator.
 *
 * @param shared Shared level.
 * @returns Generator, or undefined when it is gone.
 */
export function joinerGenerator(shared: SharedGenerator): THREE.Object3D | undefined {
  shared.joiner.applier.invalidate();
  return shared.joiner.applier.nodes().get(shared.node.uuid)?.object;
}

/**
 * Rebuilds every node of the joiner from the agreed states, as a shared session
 * does when textures it waited for arrive. The generator becomes a fresh object
 * with the same id.
 *
 * @param shared Shared level.
 */
export function joinerRebuild(shared: SharedGenerator): void {
  const states = [...shared.joiner.baselines.values()].map((baseline) => baseline.state);
  shared.joiner.statesApply(states, [], new Map(), false, 'rebuild');
}

/**
 * Builds what the joiner's Edit Script button acts on.
 *
 * @param shared Shared level.
 * @param volume Generator object the button holds.
 * @returns Target.
 */
export function joinerTarget(shared: SharedGenerator, volume: THREE.Object3D): ModifierStackActionTarget {
  return { volume, stepId: shared.stepId, commandStack: new CommandStack(50), status: () => {} };
}

/**
 * Reads the script stored on a generator.
 *
 * @param node Generator.
 * @param stepId Script step id.
 * @returns Script.
 */
export function sharedScript(node: THREE.Object3D, stepId: string): SolidScriptDocument {
  return solidScriptDocumentNormalize(
    ModifierVolume.read(node).modifiers.find((step) => step.id === stepId)?.parameters['script'],
  );
}
