import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import { modifierGeneratorNodeCreate } from '@/modifier/stack/modifier_generator_node.js';
import { MODIFIER_STACK_PATH_KIND } from '@/modifier/stack/kinds/generator/path/modifier_stack_path_object.js';
import { MODIFIER_STACK_SOLID_SCRIPT_MODIFIER_KIND } from '@/modifier/stack/kinds/generator/solid_script/modifier_stack_solid_script_keys.js';
import { MODIFIER_STACK_ARRAY_PATH_KIND } from '@/modifier/stack/kinds/array/modifier_stack_kind_array_path.js';
import { pathAssetEncode, type PathAsset } from '@/path/model/path_asset.js';
import { pathReferenceEncode } from '@/path/model/path_reference.js';
import {
  modifierPortBoth,
  modifierPortBrushKeys,
  modifierPortCompile,
  modifierPortScene,
  modifierPortScriptParameters,
  type ModifierPortCompiled,
  type ModifierPortScene,
} from './solid_script_modifier_port_harness.js';
import {
  PATH_ARRAY_DEGENERATE_CASES,
  PATH_ARRAY_OWN_CASES,
  pathArrayCase,
  pathArrayPath,
  type PathArrayCase,
} from './solid_script_modifier_port_path_array_cases.js';

/** A bent, tilted path a Path object holds. */
const RAIL: PathAsset = pathArrayPath(
  [
    [0, 0, 0],
    [3, 0, 0],
    [3, 2, -3],
  ],
  { kind: 'Bezier', out: [1, 0, 0], in: [0, 0, 1] },
  false,
  [0, 45, 120],
);

/**
 * Expects the built-in and its port to build the same solids, none with a
 * number that is not finite.
 *
 * @param port Port output.
 * @param builtIn Built-in output.
 * @param name What is checked.
 */
function expectSame(port: ModifierPortCompiled, builtIn: ModifierPortCompiled, name: string): void {
  expect(port.brushes.length, name).toBe(builtIn.brushes.length);
  expect(modifierPortBrushKeys(port.brushes), name).toEqual(modifierPortBrushKeys(builtIn.brushes));
  expect(modifierPortBrushKeys(builtIn.brushes).join(), name).not.toMatch(/NaN|null|Infinity/);
}

/**
 * Adds a Path object holding a path to a scene, turned and moved.
 *
 * @param scene Scene.
 * @param name Name of the Path object.
 * @param path Path it holds.
 * @returns Path object.
 */
function railAdd(scene: ModifierPortScene, name: string, path: PathAsset): THREE.Object3D {
  const node = modifierGeneratorNodeCreate(MODIFIER_STACK_PATH_KIND);
  node.name = name;
  node.position.set(-3, 1, 4);
  node.rotation.set(0, 0.7, 0.2);
  scene.model.root.add(node);
  railWrite(node, path);
  return node;
}

/**
 * Stores a path on a Path object.
 *
 * @param node Path object.
 * @param path Path.
 */
function railWrite(node: THREE.Object3D, path: PathAsset): void {
  const settings = ModifierVolume.read(node);
  const step = settings.modifiers[0];
  if (!step) throw new Error('the Path object has no step');
  step.parameters = { ...step.parameters, inputs: { Path: pathAssetEncode(path) } };
  ModifierVolume.write(node, settings);
}

/**
 * Builds a built-in and a port scene that follow the Path object Rail.
 *
 * @param count Copies including the original.
 * @param align Whether copies turn with the path.
 * @returns Both scenes and their Path objects.
 */
function followingScenes(count: number, align: boolean) {
  const test = pathArrayCase('follows', pathReferenceEncode('Rail', RAIL), count, align);
  const port = modifierPortScene(
    MODIFIER_STACK_SOLID_SCRIPT_MODIFIER_KIND,
    modifierPortScriptParameters(MODIFIER_STACK_ARRAY_PATH_KIND, test.inputs),
  );
  const builtIn = modifierPortScene(MODIFIER_STACK_ARRAY_PATH_KIND, test.parameters);
  return { port, builtIn, rails: [railAdd(port, 'Rail', RAIL), railAdd(builtIn, 'Rail', RAIL)] };
}

/**
 * Compiles both scenes and expects them to match.
 *
 * @param scenes Port and built-in scenes.
 * @param scenes.port Port scene.
 * @param scenes.builtIn Built-in scene.
 * @param name What is checked.
 * @returns Built-in output.
 */
function expectScenesSame(
  scenes: { port: ModifierPortScene; builtIn: ModifierPortScene },
  name: string,
): ModifierPortCompiled {
  const port = modifierPortCompile(scenes.port);
  const builtIn = modifierPortCompile(scenes.builtIn);
  expectSame(port, builtIn, name);
  return builtIn;
}

/**
 * Runs one case in both and expects the same solids.
 *
 * @param test Case.
 * @returns Built-in output.
 */
function expectCase(test: PathArrayCase): ModifierPortCompiled {
  const { port, builtIn } = modifierPortBoth(MODIFIER_STACK_ARRAY_PATH_KIND, test);
  expectSame(port, builtIn, test.name);
  return builtIn;
}

describe('Path Array matches its Solid Script port', () => {
  it('builds the same solids for a path of its own, over every kind of stretch, tilt, count and Align', () => {
    for (const test of PATH_ARRAY_OWN_CASES) {
      const builtIn = expectCase(test);
      expect(builtIn.error, test.name).toBe('');
      expect(builtIn.brushes.length, test.name).toBe(Number(test.parameters['count'] ?? 3));
    }
  });

  it('keeps only the original for a path of no length, and stays finite for degenerate paths', () => {
    for (const test of PATH_ARRAY_DEGENERATE_CASES) expectCase(test);
    const still = expectCase(PATH_ARRAY_DEGENERATE_CASES[0]!);
    expect(still.brushes).toHaveLength(1);
    expect(still.error).toBe('The path has no length, so only the original stays.');
  });

  it('follows a turned, moved Path object of the scene, aligned or not', () => {
    for (const align of [true, false]) {
      const scenes = followingScenes(6, align);
      expect(expectScenesSame(scenes, `align ${align}`).brushes).toHaveLength(6);
    }
  });

  it('follows the Path object while it is edited, moved and turned with the modifier live', () => {
    const scenes = followingScenes(5, true);
    const first = modifierPortBrushKeys(expectScenesSame(scenes, 'before').brushes);
    for (const rail of scenes.rails)
      railWrite(rail, { ...RAIL, closed: true, segments: [...RAIL.segments, { kind: 'Straight' }] });
    const closed = modifierPortBrushKeys(expectScenesSame(scenes, 'closed').brushes);
    expect(closed).not.toEqual(first);
    for (const rail of scenes.rails) rail.rotation.y += 0.5;
    expect(modifierPortBrushKeys(expectScenesSame(scenes, 'turned').brushes)).not.toEqual(closed);
    for (const scene of [scenes.port, scenes.builtIn]) scene.source.position.x += 2;
    expectScenesSame(scenes, 'owner moved');
  });

  it('uses its own stored path, and says so, while the Path object is missing or deleted', () => {
    const scenes = followingScenes(4, true);
    expectScenesSame(scenes, 'present');
    for (const rail of scenes.rails) rail.removeFromParent();
    const builtIn = expectScenesSame(scenes, 'deleted');
    expect(builtIn.error).toBe('No Path object is named Rail; its own path is used.');
    expect(builtIn.brushes).toHaveLength(4);
  });
});
