import { CURVE_PRESETS_EXTENDED } from '@/curve/model/curve_preset_extended.js';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ReplicaCollaborationScene } from '@/collaboration/sync/replica_collaboration_scene.js';
import { TrackerCollaboration } from '@/collaboration/sync/tracker_collaboration_commit.js';
import { nodeVolumeSyncText } from '@/collaboration/scene/node_collaboration_volume.js';
import { SolidModel } from '@/solid/model/solid_model.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import { modifierStackStatusRead } from '@/modifier/stack/evaluate/modifier_stack_status.js';
import { modifierVolumeTemplateCreate } from '@/modifier/stack/modifier_volume_templates.js';
import { modifierGeneratorNodeCreate } from '@/modifier/stack/modifier_generator_node.js';
import { modifierStackCompile } from '@/modifier/stack/evaluate/modifier_stack_compile.js';
import {
  MODIFIER_STACK_PATH_KIND,
  modifierStackPathObjectAsset,
} from '@/modifier/stack/kinds/generator/path/modifier_stack_path_object.js';
import { MODIFIER_STACK_PATH_LINE_KEY } from '@/modifier/stack/kinds/generator/path/modifier_stack_path_line.js';
import { modifierStackParameterSet } from '@/modifier/stack/modifier_stack_operations.js';
import type { ModifierStackValue } from '@/modifier/stack/modifier_stack_types.js';
import { curveEncode } from '@/curve/model/curve_codec.js';
import { pathAssetDecode, pathAssetEncode, PATH_ASSET_TILT_LIMIT, type PathAsset } from '@/path/model/path_asset.js';
import { pathAssetClosedSet, pathAssetSegmentKindSet } from '@/path/model/path_asset_edit.js';
import {
  pathAssetPointAddAfter,
  pathAssetReverse,
  pathAssetTiltsSet,
  pathAssetTiltsTurn,
} from '@/path/model/path_asset_tools.js';
import { pathAssetTwistSize, pathAssetTwistView } from '@/path/model/path_asset_twist_view.js';
import { curvePresetBuild } from '@/curve/model/curve_preset.js';
import { CURVE_PRESETS_TURNERY } from '@/curve/model/curve_preset_turnery.js';
import { CURVE_PRESETS_ARCHITECTURE } from '@/curve/model/curve_preset_architecture.js';

/**
 * Builds an owner with a solid and a linear array volume, and a joiner synced
 * to it.
 *
 * @returns Owner, joiner, tracker and the owner's volume.
 */
function volumePair() {
  const owner = new ReplicaCollaborationScene(new THREE.Group());
  owner.locks.selfSet(1);
  owner.baselineInitialize();
  const joiner = new ReplicaCollaborationScene(new THREE.Group());
  joiner.locks.selfSet(2);
  joiner.snapshotApply(JSON.parse(JSON.stringify(owner.snapshotStates())));
  const tracker = new TrackerCollaboration(owner, 1 << 22);
  const model = new SolidModel('Solid');
  model.addBoxBrush(1, SolidOperation.Additive);
  const volume = modifierVolumeTemplateCreate('linear');
  volume.scale.setScalar(2);
  owner.world.add(model.root, volume);
  joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
  return { owner, joiner, tracker, volume, model };
}

/**
 * Returns the joiner's copy of an object.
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
 * Returns how many brushes a volume made in its last evaluation.
 *
 * @param volume Volume.
 * @returns Derived brush count.
 */
function derivedCount(volume: THREE.Object3D): number {
  return modifierStackStatusRead(volume)?.derived ?? 0;
}

/**
 * Stores a path in a Path object's input, as the path tools do.
 *
 * @param node Path object.
 * @param asset Path to store.
 */
function pathObjectWrite(node: THREE.Object3D, asset: PathAsset): void {
  const stack = ModifierVolume.read(node);
  const step = stack.modifiers[0]!;
  const parameters = { ...step.parameters, inputs: { Path: pathAssetEncode(asset) } };
  ModifierVolume.write(node, { ...stack, modifiers: [{ ...step, parameters }] });
}

/**
 * Returns the path a replica's copy of a Path object holds.
 *
 * @param node Path object.
 * @returns Path.
 */
function pathObjectRead(node: THREE.Object3D): PathAsset {
  return modifierStackPathObjectAsset(ModifierVolume.read(node).modifiers[0]!.parameters);
}

/**
 * Runs the path tools on a path: adds a point, curves stretches, twists ten
 * turns forward and an eighth back, closes the loop and reverses it.
 *
 * @param path Path to edit.
 * @returns Edited path.
 */
function pathToolsRun(path: PathAsset): PathAsset {
  const added = pathAssetPointAddAfter(path, 0);
  if (!added) throw new Error('Expected a point to be added');
  let edited = pathAssetSegmentKindSet(added.path, 0, 'Bezier');
  edited = pathAssetSegmentKindSet(edited, 1, 'Arc');
  edited = pathAssetTiltsSet(edited, [edited.points.length - 1], PATH_ASSET_TILT_LIMIT);
  edited = pathAssetTiltsTurn(edited, [0], -45);
  return pathAssetReverse(pathAssetClosedSet(edited, true));
}

describe('collaboration of modifier volumes', () => {
  it('never echoes received properties while both clients select the volume', () => {
    const { owner, joiner, tracker, volume } = volumePair();
    const remote = replicaObject(joiner, volume.uuid);
    owner.locks.requestSet([volume.uuid]);
    joiner.locks.requestSet([volume.uuid]);
    const other = new TrackerCollaboration(joiner, 1 << 22);
    const remoteStack = ModifierVolume.read(remote);
    ModifierVolume.write(remote, {
      ...remoteStack,
      modifiers: remoteStack.modifiers.map((step) => ({ ...step, expanded: !step.expanded })),
    });
    const stack = ModifierVolume.read(volume);
    ModifierVolume.write(volume, modifierStackParameterSet(stack, stack.modifiers[0]?.id ?? '', 'count', 5));
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    for (let tick = 0; tick < 10; tick++) {
      const received = other.commit();
      expect(received.ops).toEqual([]);
      expect(received.changes).toEqual([]);
      expect(tracker.commit().ops).toEqual([]);
    }
    expect(ModifierVolume.read(remote).modifiers[0]?.parameters['count']).toBe(5);
  });

  it('syncs stack edits in place and the joiner rebuilds the result itself', () => {
    const { joiner, tracker, volume } = volumePair();
    const remote = replicaObject(joiner, volume.uuid);
    expect(ModifierVolume.read(remote)).toEqual(ModifierVolume.read(volume));
    const before = derivedCount(remote);
    expect(before).toBe(2);
    const stack = ModifierVolume.read(volume);
    const step = stack.modifiers[0]?.id ?? '';
    ModifierVolume.write(volume, modifierStackParameterSet(stack, step, 'count', 5));
    const ops = tracker.commit().ops;
    expect(JSON.stringify(ops)).toContain('"count":5');
    joiner.remoteApply(JSON.parse(JSON.stringify(ops)));
    expect(replicaObject(joiner, volume.uuid)).toBe(remote);
    expect(ModifierVolume.read(remote).modifiers[0]?.parameters['count']).toBe(5);
    expect(derivedCount(remote)).toBe(4);
  });

  it('does not turn local folding into an edit even while the volume is selected', () => {
    const { owner, tracker, volume } = volumePair();
    owner.locks.requestSet([volume.uuid]);
    const settings = ModifierVolume.read(volume);
    ModifierVolume.write(volume, {
      ...settings,
      modifiers: settings.modifiers.map((step) => ({ ...step, expanded: false })),
    });
    expect(ModifierVolume.read(volume).modifiers[0]?.expanded).toBe(false);
    expect(tracker.commit().ops).toEqual([]);
    expect(tracker.commit().changes).toEqual([]);
  });

  it('keeps folding local: it neither changes the fingerprint nor overwrites the peer', () => {
    const { joiner, tracker, volume } = volumePair();
    const text = nodeVolumeSyncText(volume);
    const stack = ModifierVolume.read(volume);
    const folded = { ...stack, modifiers: stack.modifiers.map((step) => ({ ...step, expanded: !step.expanded })) };
    ModifierVolume.write(volume, folded);
    expect(nodeVolumeSyncText(volume)).toBe(text);
    const remote = replicaObject(joiner, volume.uuid);
    const remoteExpanded = ModifierVolume.read(remote).modifiers[0]?.expanded;
    const step = folded.modifiers[0]?.id ?? '';
    ModifierVolume.write(volume, modifierStackParameterSet(folded, step, 'count', 4));
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    expect(ModifierVolume.read(remote).modifiers[0]?.expanded).toBe(remoteExpanded);
    expect(nodeVolumeSyncText(remote)).toBe(nodeVolumeSyncText(volume));
  });

  it('syncs randomize, seed and cap settings so both clients build the same layout', () => {
    const { joiner, tracker, volume } = volumePair();
    let stack = ModifierVolume.read(volume);
    const step = stack.modifiers[0]?.id ?? '';
    const edits: [string, ModifierStackValue][] = [
      ['randomize', true],
      ['randomOffsetY', 0.5],
      ['randomRotationZ', 20],
      ['randomSeed', 42],
      ['uvShiftU', 0.25],
    ];
    for (const [key, value] of edits) stack = modifierStackParameterSet(stack, step, key, value);
    ModifierVolume.write(volume, stack);
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    const remote = replicaObject(joiner, volume.uuid);
    expect(ModifierVolume.read(remote).modifiers[0]?.parameters).toEqual(
      ModifierVolume.read(volume).modifiers[0]?.parameters,
    );
    expect(ModifierVolume.read(remote).modifiers[0]?.parameters['randomSeed']).toBe(42);
  });

  it('syncs a Smooth Shading volume and its max angle', () => {
    const { joiner, tracker, owner } = volumePair();
    const smooth = modifierVolumeTemplateCreate('smooth');
    owner.world.add(smooth);
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    const stack = ModifierVolume.read(smooth);
    ModifierVolume.write(smooth, modifierStackParameterSet(stack, stack.modifiers[0]?.id ?? '', 'maxAngle', 45));
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    expect(ModifierVolume.read(replicaObject(joiner, smooth.uuid)).modifiers[0]).toMatchObject({
      kind: 'smooth',
      parameters: { maxAngle: 45 },
    });
  });

  it('syncs a shear volume added by the owner', () => {
    const { joiner, tracker, owner } = volumePair();
    const shear = modifierVolumeTemplateCreate('shear');
    owner.world.add(shear);
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    expect(ModifierVolume.read(replicaObject(joiner, shear.uuid))).toEqual(ModifierVolume.read(shear));
  });

  it('syncs a generator node inside a model with its parent, role and pose', () => {
    const { joiner, tracker, model } = volumePair();
    const stairs = modifierGeneratorNodeCreate('stairs');
    model.root.add(stairs);
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    const remote = replicaObject(joiner, stairs.uuid);
    expect(remote.parent?.uuid).toBe(replicaObject(joiner, model.root.uuid).uuid);
    expect(ModifierVolume.isGenerator(remote)).toBe(true);
    expect(ModifierVolume.read(remote)).toEqual(ModifierVolume.read(stairs));
    stairs.position.set(0.25, 0, -0.5);
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    expect(replicaObject(joiner, stairs.uuid).position.toArray()).toEqual([0.25, 0, -0.5]);
  });

  it('syncs every path tool and a ten-turn twist exactly, and a joiner edit back', () => {
    const { owner, joiner, tracker, model } = volumePair();
    const path = modifierGeneratorNodeCreate(MODIFIER_STACK_PATH_KIND);
    model.root.add(path);
    model.root.updateMatrixWorld(true);
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    const edited = pathToolsRun(pathObjectRead(path));
    pathObjectWrite(path, edited);
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    const remote = replicaObject(joiner, path.uuid);
    const synced = pathObjectRead(remote);
    expect(pathAssetEncode(synced)).toBe(pathAssetEncode(edited));
    expect(synced.tilts).toEqual(edited.tilts);
    expect(Math.max(...(synced.tilts ?? []).map(Math.abs))).toBe(PATH_ASSET_TILT_LIMIT);
    const size = pathAssetTwistSize(edited);
    expect(pathAssetTwistView(synced, size)).toEqual(pathAssetTwistView(edited, size));
    joiner.locks.requestSet([path.uuid]);
    const back = new TrackerCollaboration(joiner, 1 << 22);
    const untwisted = pathAssetTiltsSet(
      synced,
      synced.points.map((_, index) => index),
      0,
    );
    pathObjectWrite(remote, untwisted);
    owner.remoteApply(JSON.parse(JSON.stringify(back.commit().ops)));
    const returned = pathObjectRead(replicaObject(owner, path.uuid));
    expect(pathAssetEncode(returned)).toBe(pathAssetEncode(untwisted));
    expect(returned.tilts?.every((tilt) => tilt === 0) ?? true).toBe(true);
    expect(pathAssetDecode(pathAssetEncode(returned))).toEqual(returned);
  });

  it.each([3600, -3600, 22.5, -0.5])('keeps a twist of %d degrees through a round trip', (degrees) => {
    const { joiner, tracker, model } = volumePair();
    const path = modifierGeneratorNodeCreate(MODIFIER_STACK_PATH_KIND);
    model.root.add(path);
    const twisted = pathAssetTiltsSet(pathObjectRead(path), [1], degrees);
    pathObjectWrite(path, twisted);
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    expect(twisted.tilts?.[1]).toBe(degrees);
    expect(pathObjectRead(replicaObject(joiner, path.uuid)).tilts).toEqual(twisted.tilts);
  });

  it('syncs a Path object and the edits of its path, but never the line it draws', () => {
    const { joiner, tracker, model } = volumePair();
    const path = modifierGeneratorNodeCreate(MODIFIER_STACK_PATH_KIND);
    path.name = 'Room Wall';
    model.root.add(path);
    model.root.updateMatrixWorld(true);
    modifierStackCompile(model.getBrushes(), model.root);
    const line = path.children.find((child) => child.userData[MODIFIER_STACK_PATH_LINE_KEY] === true);
    if (!line) throw new Error('Expected the path line');
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    expect(ModifierVolume.read(replicaObject(joiner, path.uuid))).toEqual(ModifierVolume.read(path));
    expect(joiner.applier.nodes().get(line.uuid)).toBeUndefined();
    const corner = {
      points: [
        [0, 0, 0],
        [3, 0, 0],
        [3, 0, 2],
      ],
      segments: [{ kind: 'Straight' }, { kind: 'Arc' }],
      closed: false,
    };
    const stack = ModifierVolume.read(path);
    const step = stack.modifiers[0]!;
    const parameters = { ...step.parameters, inputs: { Path: JSON.stringify(corner) } };
    ModifierVolume.write(path, { ...stack, modifiers: [{ ...step, parameters }] });
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    const remote = ModifierVolume.read(replicaObject(joiner, path.uuid)).modifiers[0]!.parameters;
    expect(modifierStackPathObjectAsset(remote).points).toEqual(corner.points);
  });

  it.each([
    'baluster',
    'softened_table_leg',
    'twisted_octagon_column',
    'pentagonal_lamp',
    'block_stack',
    'turning_tower',
  ])('syncs the %s column profile including section fractions, rotations and aspect', (presetId) => {
    const { joiner, tracker, model } = volumePair();
    const column = modifierGeneratorNodeCreate('column');
    model.root.add(column);
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    let stack = ModifierVolume.read(column);
    const step = stack.modifiers[0]?.id ?? '';
    const preset = [...CURVE_PRESETS_ARCHITECTURE, ...CURVE_PRESETS_TURNERY, ...CURVE_PRESETS_EXTENDED].find(
      (entry) => entry.id === presetId,
    );
    if (!preset) throw new Error('Expected the baluster preset');
    const profile = curveEncode(curvePresetBuild(preset));
    stack = modifierStackParameterSet(stack, step, 'profile', profile);
    stack = modifierStackParameterSet(stack, step, 'aspect', 1.5);
    ModifierVolume.write(column, stack);
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    const parameters = ModifierVolume.read(replicaObject(joiner, column.uuid)).modifiers[0]?.parameters;
    expect(parameters?.['profile']).toBe(profile);
    expect(parameters?.['aspect']).toBe(1.5);
  });

  it('syncs and undoes separate column top and bottom textures', () => {
    const { joiner, tracker, model } = volumePair();
    const column = modifierGeneratorNodeCreate('column');
    model.root.add(column);
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    const before = ModifierVolume.read(column);
    const step = before.modifiers[0]?.id ?? '';
    let stack = modifierStackParameterSet(before, step, 'capTextures', true);
    stack = modifierStackParameterSet(stack, step, 'textureTop', 'top-stone');
    ModifierVolume.write(column, stack);
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    const synced = ModifierVolume.read(replicaObject(joiner, column.uuid)).modifiers[0]?.parameters;
    expect(synced).toMatchObject({ capTextures: true, textureTop: 'top-stone' });
    ModifierVolume.write(column, before);
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    const reverted = ModifierVolume.read(replicaObject(joiner, column.uuid)).modifiers[0]?.parameters ?? {};
    expect('capTextures' in reverted || 'textureTop' in reverted).toBe(false);
  });

  it('rebuilds on the joiner when the owner hides or shows a volume', () => {
    const { joiner, tracker, volume } = volumePair();
    const remote = replicaObject(joiner, volume.uuid);
    expect(derivedCount(remote)).toBe(2);
    volume.visible = false;
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    expect(remote.visible).toBe(false);
    expect(derivedCount(remote)).toBe(0);
    volume.visible = true;
    joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    expect(derivedCount(remote)).toBe(2);
  });
});
