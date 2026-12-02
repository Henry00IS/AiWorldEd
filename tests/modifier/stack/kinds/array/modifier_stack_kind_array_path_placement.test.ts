import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import { modifierGeneratorNodeCreate } from '@/modifier/stack/modifier_generator_node.js';
import {
  MODIFIER_STACK_PATH_KIND,
  modifierStackPathObjectFrame,
} from '@/modifier/stack/kinds/generator/path/modifier_stack_path_object.js';
import { MODIFIER_STACK_ARRAY_PATH_KIND } from '@/modifier/stack/kinds/array/modifier_stack_kind_array_path.js';
import { modifierStackPaths } from '@/modifier/stack/widgets/modifier_stack_sliders.js';
import type { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';
import { pathAssetEncode, type PathAsset } from '@/path/model/path_asset.js';
import { pathReferenceEncode } from '@/path/model/path_reference.js';
import {
  modifierPortBrushKeys,
  modifierPortCompile,
  modifierPortScene,
  type ModifierPortScene,
} from '../generator/solid_script/solid_script_modifier_port_harness.js';
import { pathArrayPath } from '../generator/solid_script/solid_script_modifier_port_path_array_cases.js';

/** Centre of the test box before any array moves it. */
const CENTRE = new THREE.Vector3(1, 0.5, -2);

/**
 * Straight open path through points.
 *
 * @param points Points.
 * @returns Path.
 */
function straight(...points: [number, number, number][]): PathAsset {
  return pathArrayPath(points, { kind: 'Straight' });
}

/**
 * Builds a Path Array on the test box.
 *
 * @param path Own path, or a stored reference text.
 * @param count Count.
 * @param align Align.
 * @returns Scene.
 */
function sceneOf(path: PathAsset | string, count: number, align = false): ModifierPortScene {
  const text = typeof path === 'string' ? path : pathAssetEncode(path);
  return modifierPortScene(MODIFIER_STACK_ARRAY_PATH_KIND, { count, align, inputs: { Path: text } });
}

/**
 * Box of a built brush in the world.
 *
 * @param brush Brush.
 * @returns Box.
 */
function boxOf(brush: SolidBrushInstance): THREE.Box3 {
  return new THREE.Box3().setFromPoints(brush.getModelSpaceBrush().vertices);
}

/**
 * Centres of the built brushes, in build order.
 *
 * @param scene Scene.
 * @returns Centres.
 */
function centresOf(scene: ModifierPortScene): THREE.Vector3[] {
  const built = modifierPortCompile(scene);
  expect(modifierPortBrushKeys(built.brushes).join()).not.toMatch(/NaN|null|Infinity/);
  return built.brushes.map((brush) => boxOf(brush).getCenter(new THREE.Vector3()));
}

/**
 * Expects points to match, in order.
 *
 * @param found Found points.
 * @param wanted Wanted points.
 */
function expectPoints(found: THREE.Vector3[], wanted: THREE.Vector3[]): void {
  expect(found).toHaveLength(wanted.length);
  found.forEach((point, index) => expect(point.distanceTo(wanted[index]!), `point ${index}`).toBeLessThan(1e-6));
}

describe('Path Array puts every copy on the path', () => {
  it('starts a new path at the centre, so the first copy stays where it is', () => {
    const scene = modifierPortScene(MODIFIER_STACK_ARRAY_PATH_KIND, {});
    expectPoints(
      centresOf(scene),
      [0, 2, 4].map((x) => CENTRE.clone().add(new THREE.Vector3(x, 0, 0))),
    );
  });

  it('moves the first copy onto a path that starts away from the centre', () => {
    const scene = sceneOf(straight([1, 2, 0], [1, 2, -4]), 3);
    expectPoints(
      centresOf(scene),
      [0, -2, -4].map((z) => CENTRE.clone().add(new THREE.Vector3(1, 2, z))),
    );
  });

  it('puts a single copy on the start of the path', () => {
    const scene = sceneOf(straight([1, 0, 0], [5, 0, 0]), 1);
    expectPoints(centresOf(scene), [CENTRE.clone().add(new THREE.Vector3(1, 0, 0))]);
  });

  it('shares a closed path evenly without doubling the start', () => {
    const square = pathArrayPath(
      [
        [0, 0, 0],
        [2, 0, 0],
        [2, 0, -2],
        [0, 0, -2],
      ],
      { kind: 'Straight' },
      true,
    );
    const offsets = [
      [0, 0, 0],
      [2, 0, 0],
      [2, 0, -2],
      [0, 0, -2],
    ].map(([x, y, z]) => CENTRE.clone().add(new THREE.Vector3(x, y, z)));
    expectPoints(centresOf(sceneOf(square, 4, true)), offsets);
  });

  it('keeps the copies on the drawn path of a moved, turned or scaled object', () => {
    const scene = sceneOf(straight([1, 0, 0], [5, 0, 0]), 3);
    scene.source.position.add(new THREE.Vector3(3, 1, -1));
    scene.source.rotation.set(0.3, 1.1, -0.2);
    scene.source.scale.multiplyScalar(1.5);
    const centres = centresOf(scene);
    const [drawn] = modifierStackPaths(scene.source);
    if (!drawn) throw new Error('no drawn path');
    const spots = [1, 3, 5].map((x) => new THREE.Vector3(x, 0, 0).applyMatrix4(drawn.frame));
    expectPoints(centres, spots);
    expect(centres[0]!.distanceTo(centres[1]!)).toBeCloseTo(2, 6);
  });

  it('turns the front of each copy the way the path runs with Align on', () => {
    const scene = sceneOf(straight([0, 0, 0], [4, 0, 0]), 2, true);
    const built = modifierPortCompile(scene);
    for (const brush of built.brushes) {
      const size = boxOf(brush).getSize(new THREE.Vector3());
      expectPoints([size], [new THREE.Vector3(0.5, 1, 2)]);
    }
  });

  it('puts the copies on the drawn line of a followed Path object, also after it moves', () => {
    const rail = straight([0, 0, 0], [6, 0, 0]);
    const scene = sceneOf(pathReferenceEncode('Rail', rail), 4, true);
    const node = modifierGeneratorNodeCreate(MODIFIER_STACK_PATH_KIND);
    node.name = 'Rail';
    const settings = ModifierVolume.read(node);
    const step = settings.modifiers[0];
    if (!step) throw new Error('the Path object has no step');
    step.parameters = { ...step.parameters, inputs: { Path: pathAssetEncode(rail) } };
    ModifierVolume.write(node, settings);
    scene.model.root.add(node);
    for (const [position, turn] of [
      [new THREE.Vector3(-3, 1, 4), 0.7],
      [new THREE.Vector3(5, -2, 1), -1.2],
    ] as const) {
      node.position.copy(position);
      node.rotation.set(0, turn, 0.2);
      scene.model.root.updateMatrixWorld(true);
      const spots = [0, 2, 4, 6].map((x) =>
        new THREE.Vector3(x, 0, 0).applyMatrix4(modifierStackPathObjectFrame(node)),
      );
      expectPoints(centresOf(scene), spots);
    }
  });
});
