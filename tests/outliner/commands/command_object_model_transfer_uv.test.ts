import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CommandStack } from '@/commands/command_stack.js';
import { SceneDeserializer } from '@/io/scene/scene_deserializer.js';
import { SceneSerializer } from '@/io/scene/scene_serializer.js';
import { CommandModifierVolumeBake } from '@/modifier/stack/bake/command_modifier_volume_bake.js';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import { CommandObjectModelTransfer } from '@/outliner/commands/command_object_model_transfer.js';
import { SolidModel } from '@/solid/model/solid_model.js';
import {
  FIXTURE_UV_CONTENTS,
  fixtureUvCompare,
  fixtureUvCompile,
  fixtureUvEditorSync,
  fixtureUvModels,
  fixtureUvScene,
  fixtureUvTriangles,
  type FixtureUvContent,
  type FixtureUvScene,
  type FixtureUvTriangle,
} from './fixture_model_transfer_uv.js';

/**
 * Largest texture coordinate difference that counts as the same, past float32
 * result storage.
 */
const UV_TOLERANCE = 1e-5;

/** Every combination of the source and target texture stick settings. */
const STICK_SETTINGS = [
  { source: true, target: true },
  { source: true, target: false },
  { source: false, target: true },
  { source: false, target: false },
];

/**
 * Expects two compiles to render the same surface with the same texture
 * coordinates everywhere.
 *
 * @param before Triangles of the first compile.
 * @param after Triangles of the second compile.
 */
function expectSameRendering(before: readonly FixtureUvTriangle[], after: readonly FixtureUvTriangle[]): void {
  const comparison = fixtureUvCompare(before, after);
  expect(comparison.samples).toBeGreaterThan(0);
  expect(comparison.unmatched).toBe(0);
  expect(comparison.worst).toBeLessThan(UV_TOLERANCE);
}

/**
 * Applies a history step like the editor: the stack, the history refresh, then
 * the brush pose sync with each solid's texture lock flags.
 *
 * @param stack Undo stack.
 * @param scene UV fixture.
 * @param direction Undo or redo.
 */
function history(stack: CommandStack, scene: FixtureUvScene, direction: 'undo' | 'redo'): void {
  if (direction === 'undo') stack.undo();
  else stack.redo();
  SolidModel.refreshAfterHistoryChange(scene.world);
  fixtureUvEditorSync(scene);
}

/**
 * Moves the fixture content into the target solid on an undo stack and syncs
 * like the editor.
 *
 * @param scene UV fixture.
 * @returns Undo stack holding the move.
 */
function moveIntoTarget(scene: FixtureUvScene): CommandStack {
  const stack = new CommandStack(8);
  stack.push(
    new CommandObjectModelTransfer([{ object: scene.mover, newParent: scene.target.root, insertBefore: null }]),
  );
  fixtureUvEditorSync(scene);
  return stack;
}

/**
 * Returns the texture frame stored on a generator node.
 *
 * @param node Generator node.
 * @returns Frame elements, or undefined.
 */
function uvFrameOf(node: THREE.Object3D): number[] | undefined {
  return ModifierVolume.read(node).uvFrame;
}

describe.each(STICK_SETTINGS)('moving content between solids (source stick $source, target stick $target)', (stick) => {
  it.each(FIXTURE_UV_CONTENTS)(
    'keeps every rendered texture coordinate of a %s through move, undo and redo',
    (content: FixtureUvContent) => {
      const scene = fixtureUvScene(content, stick);
      const before = fixtureUvTriangles(scene.world);
      const stack = moveIntoTarget(scene);
      expect(SolidModel.fromObject(scene.mover)).toBe(scene.target);
      const moved = fixtureUvTriangles(scene.world);
      expectSameRendering(before, moved);
      history(stack, scene, 'undo');
      expect(SolidModel.fromObject(scene.mover)).toBe(scene.source);
      expectSameRendering(before, fixtureUvTriangles(scene.world));
      history(stack, scene, 'redo');
      expectSameRendering(moved, fixtureUvTriangles(scene.world));
    },
    30000,
  );
});

describe('moving content into an unevenly stretched solid', () => {
  it.each(['brush', 'nested group'] as const)(
    'keeps the geometry and texture coordinates of a %s exactly',
    (content) => {
      const scene = fixtureUvScene(content, { source: true, target: false }, true);
      const before = fixtureUvTriangles(scene.world);
      const stack = moveIntoTarget(scene);
      expectSameRendering(before, fixtureUvTriangles(scene.world));
      history(stack, scene, 'undo');
      expectSameRendering(before, fixtureUvTriangles(scene.world));
    },
  );

  it('restores the exact local pose and geometry on undo, which a world-space round trip cannot express', () => {
    const scene = fixtureUvScene('brush', { source: true, target: true }, true);
    const poseOf = (object: THREE.Object3D) =>
      [object.position, object.quaternion, object.scale].map((part) => part.toArray());
    const pose = poseOf(scene.mover);
    const brush = scene.source.findBrushByMesh(scene.mover);
    const vertices = brush?.brush.vertices.map((vertex) => vertex.clone());
    const stack = moveIntoTarget(scene);
    expect(brush?.brush.vertices.some((vertex, index) => vertex.distanceTo(vertices?.[index] ?? vertex) > 1e-6)).toBe(
      true,
    );
    history(stack, scene, 'undo');
    expect(poseOf(scene.mover)).toEqual(pose);
    expect(brush?.brush.vertices).toEqual(vertices);
  });
});

describe('texture frame of a generator node moved between solids', () => {
  it('stores the frame on the move, clears it on undo, and drops it when the node returns home', () => {
    const scene = fixtureUvScene('stairs generator', { source: true, target: true });
    expect(uvFrameOf(scene.mover)).toBeUndefined();
    const stack = moveIntoTarget(scene);
    const frame = uvFrameOf(scene.mover);
    expect(frame).toHaveLength(16);
    history(stack, scene, 'undo');
    expect(uvFrameOf(scene.mover)).toBeUndefined();
    history(stack, scene, 'redo');
    expect(uvFrameOf(scene.mover)).toEqual(frame);
    stack.push(
      new CommandObjectModelTransfer([{ object: scene.mover, newParent: scene.source.root, insertBefore: null }]),
    );
    expect(uvFrameOf(scene.mover)).toBeUndefined();
  });

  it('keeps the moved generator rendering the same after a save and load', () => {
    const scene = fixtureUvScene('stairs generator', { source: true, target: true });
    const before = fixtureUvTriangles(scene.world);
    moveIntoTarget(scene);
    const loaded = new THREE.Group();
    new SceneDeserializer().deserialize(new SceneSerializer().serialize(scene.world), loaded);
    fixtureUvCompile(loaded);
    expect(fixtureUvModels(loaded)).toHaveLength(2);
    expectSameRendering(before, fixtureUvTriangles(loaded));
  });

  it('bakes a moved generator into brushes that render the same', () => {
    const scene = fixtureUvScene('stairs generator', { source: true, target: true });
    const before = fixtureUvTriangles(scene.world);
    moveIntoTarget(scene);
    new CommandModifierVolumeBake(scene.mover).execute();
    expect(scene.mover.parent).toBeNull();
    fixtureUvCompile(scene.world);
    expectSameRendering(before, fixtureUvTriangles(scene.world));
  });
});
