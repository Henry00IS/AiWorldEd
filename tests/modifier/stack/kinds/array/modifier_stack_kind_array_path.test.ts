import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SceneSerializer } from '@/io/scene/scene_serializer.js';
import { SceneDeserializer } from '@/io/scene/scene_deserializer.js';
import { SolidModelRegistry } from '@/solid/model/solid_model_registry.js';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import { modifierStackKindFind } from '@/modifier/stack/modifier_stack_catalog.js';
import { modifierStackEntryCreate } from '@/modifier/stack/modifier_stack_settings.js';
import { modifierStackCompile } from '@/modifier/stack/evaluate/modifier_stack_compile.js';
import { modifierStackOwnerEncode, modifierStackOwnerIs } from '@/modifier/stack/owner/modifier_stack_owner.js';
import {
  modifierStackParametersCommit,
  modifierStackParametersStackRead,
} from '@/modifier/stack/modifier_stack_parameters_commit.js';
import { modifierStackInputPatch, modifierStackPaths } from '@/modifier/stack/widgets/modifier_stack_sliders.js';
import { ModifierStackFieldRows } from '@/modifier/stack/ui/modifier_stack_field_rows.js';
import { MODIFIER_STACK_ARRAY_PATH_KIND } from '@/modifier/stack/kinds/array/modifier_stack_kind_array_path.js';
import { MODIFIER_STACK_PATH_INPUT } from '@/modifier/stack/kinds/generator/path/modifier_stack_path_object.js';
import { CommandStack } from '@/commands/command_stack.js';
import { ReplicaCollaborationScene } from '@/collaboration/sync/replica_collaboration_scene.js';
import { TrackerCollaboration } from '@/collaboration/sync/tracker_collaboration_commit.js';
import {
  PATH_ASSET_DEFAULT,
  PATH_ASSET_FROM_CENTER,
  pathAssetEncode,
  type PathAsset,
} from '@/path/model/path_asset.js';
import { pathReferenceEncode } from '@/path/model/path_reference.js';
import { HARNESS_SPEED_SKIPPED } from '../../../../harness_speed.js';
import {
  modifierPortBrushKeys,
  modifierPortCompile,
  modifierPortScene,
  type ModifierPortScene,
} from '../generator/solid_script/solid_script_modifier_port_harness.js';
import { pathArrayPath } from '../generator/solid_script/solid_script_modifier_port_path_array_cases.js';

/** A closed, tilted, bent path. */
const LOOP: PathAsset = pathArrayPath(
  [
    [0, 0, 0],
    [4, 0, 0],
    [4, 2, -4],
    [0, 1, -4],
  ],
  { kind: 'Smooth' },
  true,
  [0, 30, -45, 720],
);

/** Parameters of a Path Array along the loop. */
const LOOP_PARAMETERS = { count: 6, align: true, inputs: { Path: pathAssetEncode(LOOP) } };

/**
 * Returns the Path Array kind.
 *
 * @returns Kind.
 */
function kindOf() {
  const kind = modifierStackKindFind(MODIFIER_STACK_ARRAY_PATH_KIND);
  if (!kind) throw new Error('no Path Array');
  return kind;
}

/**
 * Returns the id of the first step a stack owner holds.
 *
 * @param owner Stack owner.
 * @returns Step id.
 */
function stepIdOf(owner: THREE.Object3D): string {
  return modifierStackParametersStackRead(owner)?.modifiers[0]?.id ?? '';
}

/**
 * Returns the stored parameters of the first step of a stack owner.
 *
 * @param owner Stack owner.
 * @returns Parameters.
 */
function parametersOf(owner: THREE.Object3D): Record<string, unknown> {
  return modifierStackParametersStackRead(owner)?.modifiers[0]?.parameters ?? {};
}

/**
 * Saves a port scene and loads it into a new group, then builds it.
 *
 * @param scene Scene.
 * @returns Built brush keys and the loaded stack.
 */
function saveAndLoad(scene: ModifierPortScene) {
  const loaded = new THREE.Group();
  new SceneDeserializer().deserialize(new SceneSerializer().serialize(scene.world) as never, loaded);
  const [model] = [...SolidModelRegistry.collectUnder(loaded)];
  if (!model) throw new Error('Expected the loaded model');
  loaded.updateMatrixWorld(true);
  const brushes = modifierStackCompile(model.getBrushes(), model.root).instances;
  const owner = model.getBrushes().find((brush) => modifierStackOwnerIs(brush.mesh as THREE.Object3D));
  return { keys: modifierPortBrushKeys(brushes), stack: owner ? modifierStackOwnerEncode(owner.mesh) : null };
}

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
 * Writes a path into the Path input of a stack owner's first step, as the scene
 * editor does.
 *
 * @param owner Stack owner.
 * @param path Path.
 * @param commandStack Undo stack, or null.
 */
function pathSet(owner: THREE.Object3D, path: PathAsset, commandStack: CommandStack | null): void {
  const patch = modifierStackInputPatch(owner, stepIdOf(owner), MODIFIER_STACK_PATH_INPUT, pathAssetEncode(path));
  if (!patch) throw new Error('no patch');
  modifierStackParametersCommit(owner, stepIdOf(owner), patch, commandStack);
}

/**
 * Warmed median time of building a fresh scene with one modifier.
 *
 * @param kind Modifier kind.
 * @param parameters Its parameters.
 * @returns Milliseconds.
 */
function buildMs(kind: string, parameters: Record<string, unknown>): number {
  const times: number[] = [];
  for (let run = 0; run < 7; run++) {
    const scene = modifierPortScene(kind, parameters);
    const start = performance.now();
    modifierPortCompile(scene);
    times.push(performance.now() - start);
  }
  return times.sort((a, b) => a - b)[3] ?? 0;
}

describe('Path Array modifier', () => {
  it('is a duplicate modifier with Count, Path and Align, Align off by default', () => {
    const kind = kindOf();
    expect([kind.label, kind.category]).toEqual(['Path Array', 'duplicate']);
    expect(kind.fields.map((field) => field.label)).toEqual(['Count', 'Path', 'Align']);
    const defaults = kind.normalizeParameters({});
    expect([defaults['count'], defaults['align']]).toEqual([3, false]);
    expect(defaults['inputs']).toEqual({ Path: pathAssetEncode(PATH_ASSET_FROM_CENTER) });
    expect(`${kind.description} ${kind.fields.map((field) => field.hint ?? '').join(' ')}`).not.toMatch(
      /script|matri|Array Along Path|NaN/i,
    );
  });

  it('takes a path an assistant writes as text, keeps the stored one for text that is no path, and settles', () => {
    const kind = kindOf();
    const stored = kind.normalizeParameters({ path: pathAssetEncode(LOOP) });
    expect(stored['inputs']).toEqual({ Path: pathAssetEncode(LOOP) });
    expect(stored).not.toHaveProperty('path');
    expect(kind.normalizeParameters({ ...stored, path: 'nope' })['inputs']).toEqual(stored['inputs']);
    expect(kind.normalizeParameters(stored)).toEqual(stored);
    const odd = kind.normalizeParameters({ count: Number.NaN, align: 'yes', inputs: { Path: 'nope' } });
    expect([odd['count'], odd['align'], odd['inputs']]).toEqual([
      3,
      false,
      { Path: pathAssetEncode(PATH_ASSET_DEFAULT) },
    ]);
    expect(kind.normalizeParameters({ count: Infinity })['count']).toBe(3);
  });

  it('edits its own path in the scene, and offers a Follows choice of scene Paths', () => {
    const scene = modifierPortScene(MODIFIER_STACK_ARRAY_PATH_KIND, LOOP_PARAMETERS);
    modifierPortCompile(scene);
    expect(modifierStackPaths(scene.source).map((record) => [record.name, record.path])).toEqual([['Path', LOOP]]);
    expect(kindOf().hasEditMode(LOOP_PARAMETERS)).toBe(true);
    const following = { ...LOOP_PARAMETERS, inputs: { Path: pathReferenceEncode('Rail', LOOP) } };
    expect(kindOf().hasEditMode(following)).toBe(false);
    const commandStack = new CommandStack(10);
    const rows = new ModifierStackFieldRows(
      kindOf().fields,
      () => undefined,
      () => [],
      {},
      (status) => ({ volume: scene.source, stepId: stepIdOf(scene.source), commandStack, status }),
    );
    rows.update(kindOf().normalizeParameters(parametersOf(scene.source)));
    expect(rows.getElement().querySelector('[data-path-follows]')).not.toBeNull();
  });

  it('saves and loads with the same path, settings and copies', () => {
    const scene = modifierPortScene(MODIFIER_STACK_ARRAY_PATH_KIND, LOOP_PARAMETERS);
    const before = modifierPortCompile(scene);
    expect(before.brushes).toHaveLength(6);
    const loaded = saveAndLoad(scene);
    expect(loaded.stack).toEqual(modifierStackOwnerEncode(scene.source));
    expect(loaded.keys).toEqual(modifierPortBrushKeys(before.brushes));
  });

  it('undoes and redoes a path edit and a count change, copies included', () => {
    const scene = modifierPortScene(MODIFIER_STACK_ARRAY_PATH_KIND, LOOP_PARAMETERS);
    const commandStack = new CommandStack(10);
    const first = modifierPortBrushKeys(modifierPortCompile(scene).brushes);
    pathSet(
      scene.source,
      pathArrayPath(
        [
          [0, 0, 0],
          [0, 6, 0],
        ],
        { kind: 'Straight' },
      ),
      commandStack,
    );
    modifierStackParametersCommit(scene.source, stepIdOf(scene.source), { count: 9 }, commandStack);
    const edited = modifierPortBrushKeys(modifierPortCompile(scene).brushes);
    expect(edited).toHaveLength(9);
    commandStack.undo();
    commandStack.undo();
    expect(parametersOf(scene.source)['inputs']).toEqual(LOOP_PARAMETERS.inputs);
    expect(modifierPortBrushKeys(modifierPortCompile(scene).brushes)).toEqual(first);
    commandStack.redo();
    commandStack.redo();
    expect(modifierPortBrushKeys(modifierPortCompile(scene).brushes)).toEqual(edited);
  });

  it('shares its path, settings and a followed Path name with a joiner, and back', () => {
    const { owner, joiner, tracker } = pair();
    const entry = modifierStackEntryCreate(MODIFIER_STACK_ARRAY_PATH_KIND, []);
    Object.assign(entry.parameters, LOOP_PARAMETERS);
    const volume = ModifierVolume.create({ modifiers: [entry] });
    owner.world.add(volume);
    sync(joiner, tracker);
    expect(ModifierVolume.read(replicaObject(joiner, volume.uuid))).toEqual(ModifierVolume.read(volume));
    pathSet(volume, PATH_ASSET_DEFAULT, null);
    modifierStackParametersCommit(volume, entry.id, { align: false, count: 12 }, null);
    sync(joiner, tracker);
    expect(ModifierVolume.read(replicaObject(joiner, volume.uuid))).toEqual(ModifierVolume.read(volume));
    const back = new TrackerCollaboration(joiner, 1 << 22);
    back.commit();
    const followed = pathReferenceEncode('Rail', LOOP);
    modifierStackParametersCommit(replicaObject(joiner, volume.uuid), entry.id, { inputs: { Path: followed } }, null);
    sync(owner, back);
    expect(parametersOf(replicaObject(owner, volume.uuid))['inputs']).toEqual({ Path: followed });
  });

  it.skipIf(HARNESS_SPEED_SKIPPED)('builds 256 copies along a tilted loop about as fast as a Linear Array', () => {
    const along = { ...LOOP_PARAMETERS, count: 256 };
    buildMs(MODIFIER_STACK_ARRAY_PATH_KIND, along);
    const path = buildMs(MODIFIER_STACK_ARRAY_PATH_KIND, along);
    const linear = buildMs('linear', { count: 256 });
    expect(path, `${path.toFixed(1)} ms vs ${linear.toFixed(1)} ms`).toBeLessThanOrEqual(
      Math.max(linear * 1.5, linear + 15),
    );
  });
});
