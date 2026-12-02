import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PLAYER_KEYBOARD_KEY_COUNT } from '@/player/keyboard/player_keyboard_constants.js';
import { PLAYER_KEYBOARD_KEY_TRAVEL, PlayerKeyboardModel } from '@/player/keyboard/player_keyboard_model.js';

const AXES = ['x', 'y', 'z'] as const;

/**
 * Returns the world boxes of the model's unrotated meshes.
 *
 * @param model Keyboard model.
 * @returns Boxes in traversal order.
 */
function unrotatedBoxes(model: PlayerKeyboardModel): THREE.Box3[] {
  model.root.updateMatrixWorld(true);
  const boxes: THREE.Box3[] = [];
  model.root.traverse((child) => {
    if (child instanceof THREE.Mesh && child.rotation.equals(new THREE.Euler()))
      boxes.push(new THREE.Box3().setFromObject(child));
  });
  return boxes;
}

/**
 * Returns the faces where two boxes share a same-facing plane over an area
 * (those z-fight).
 *
 * @param a First box.
 * @param b Second box.
 * @returns Clashing faces as side and axis.
 */
function sharedFaces(a: THREE.Box3, b: THREE.Box3): string[] {
  return AXES.flatMap((axis) =>
    (['min', 'max'] as const)
      .filter((side) => Math.abs(a[side][axis] - b[side][axis]) <= 1e-7)
      .filter(() =>
        AXES.filter((other) => other !== axis).every(
          (other) => Math.min(a.max[other], b.max[other]) - Math.max(a.min[other], b.min[other]) > 1e-7,
        ),
      )
      .map((side) => `${side} ${axis}`),
  );
}

/**
 * Lists the overlapping same-facing coplanar faces of the model's unrotated
 * boxes, as mesh index pairs with the side and axis.
 *
 * @param model Keyboard model.
 * @returns Clashing face descriptions.
 */
function coplanarFaces(model: PlayerKeyboardModel): string[] {
  const boxes = unrotatedBoxes(model);
  return boxes.flatMap((a, i) =>
    boxes.slice(i + 1).flatMap((b, offset) => sharedFaces(a, b).map((face) => `${i}/${i + offset + 1} ${face}`)),
  );
}

describe('PlayerKeyboardModel', () => {
  it('has no overlapping coplanar faces at rest or with every key held, and crossed legs never share a face plane', () => {
    const model = new PlayerKeyboardModel(0xff0000);
    model.place(new THREE.Vector3(), 0);
    expect(coplanarFaces(model)).toEqual([]);
    model.setHeld(new Set(Array.from({ length: PLAYER_KEYBOARD_KEY_COUNT }, (_, index) => index)));
    expect(coplanarFaces(model)).toEqual([]);
    const legs = model.root.children.filter((child) => child.rotation.z !== 0).map((leg) => leg.position.z);
    expect(new Set(legs).size).toBe(legs.length);
    model.dispose();
  });

  it('sinks a key with the fingertip resting on it, up to its travel, and keeps a held key all the way down', () => {
    const model = new PlayerKeyboardModel(0xff0000);
    model.pressDepthSet(3, 0.002);
    expect(model.keyDownDepth(3)).toBeCloseTo(0.002, 6);
    model.pressDepthSet(3, 0.05);
    expect(model.keyDownDepth(3)).toBeCloseTo(PLAYER_KEYBOARD_KEY_TRAVEL, 6);
    model.pressDepthSet(3, -1);
    expect(model.keyDownDepth(3)).toBe(0);
    model.setHeld(new Set([3]));
    model.pressDepthSet(3, 0.001);
    expect(model.keyDownDepth(3)).toBeCloseTo(PLAYER_KEYBOARD_KEY_TRAVEL, 6);
    model.setHeld(new Set());
    expect(model.keyDownDepth(3)).toBeCloseTo(0.001, 6);
    expect(model.keyDownDepth(4)).toBe(0);
    model.dispose();
  });
});
