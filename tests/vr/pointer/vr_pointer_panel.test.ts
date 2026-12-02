import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { vrPointerPanelKeyAt, vrPointerPanelNearest, type VrPointerPanel } from '@/vr/pointer/vr_pointer_panel.js';

const keys = [
  { x: 0, z: 0, width: 0.1, depth: 0.1 },
  { x: 0.2, z: 0, width: 0.1, depth: 0.1 },
];

/**
 * Builds a panel root.
 *
 * @param y Height.
 * @param tilt Tilt about X.
 * @returns Root with a current world matrix.
 */
function rootAt(y: number, tilt = 0): THREE.Object3D {
  const root = new THREE.Group();
  root.position.y = y;
  root.rotation.x = tilt;
  root.updateMatrixWorld(true);
  return root;
}

describe('vrPointerPanelKeyAt', () => {
  it('finds the key a downward laser meets, with its distance', () => {
    const down = new THREE.Vector3(0, -1, 0);
    expect(vrPointerPanelKeyAt(rootAt(1), new THREE.Vector3(0.2, 2, 0), down, 0.01, keys)).toEqual({
      index: 1,
      distance: expect.closeTo(0.99, 6) as number,
    });
    expect(vrPointerPanelKeyAt(rootAt(1), new THREE.Vector3(0.1, 2, 0), down, 0.01, keys)).toBeNull();
  });

  it('ignores lasers from under the panel or running away from it', () => {
    expect(
      vrPointerPanelKeyAt(rootAt(1), new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), 0.01, keys),
    ).toBeNull();
    expect(
      vrPointerPanelKeyAt(rootAt(1), new THREE.Vector3(0, 2, 0), new THREE.Vector3(0, 1, 0), 0.01, keys),
    ).toBeNull();
  });

  it('follows a tilted panel', () => {
    const root = rootAt(1, Math.PI / 2);
    const hit = vrPointerPanelKeyAt(root, new THREE.Vector3(0.2, 1, 2), new THREE.Vector3(0, 0, -1), 0.01, keys);
    expect(hit?.index).toBe(1);
  });
});

describe('vrPointerPanelNearest', () => {
  it('picks the nearest panel in front of the scene', () => {
    const near: VrPointerPanel = { rayHit: () => 1, rayPress: () => undefined };
    const far: VrPointerPanel = { rayHit: () => 2, rayPress: () => undefined };
    const origin = new THREE.Vector3();
    const direction = new THREE.Vector3(0, 0, -1);
    expect(vrPointerPanelNearest([far, near], origin, direction, null)?.panel).toBe(near);
    expect(vrPointerPanelNearest([far, near], origin, direction, 0.5)).toBeNull();
    expect(vrPointerPanelNearest([far], origin, direction, 3)?.distance).toBe(2);
  });
});
