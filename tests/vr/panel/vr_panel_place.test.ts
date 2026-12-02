import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { VrPanelPlacer, vrPanelAheadSpot, vrPanelFaceEyes, vrPanelFreeSide } from '@/vr/panel/vr_panel_place.js';

/**
 * Builds a visible bench root at a place.
 *
 * @param x World X.
 * @returns Bench.
 */
function benchAt(x: number) {
  const root = new THREE.Group();
  root.position.set(x, 0, -0.5);
  return { root, isVisible: () => true };
}

describe('vrPanelPlace', () => {
  it('faces the eyes with the display edge up, so a hand from below never covers it', () => {
    const root = new THREE.Object3D();
    root.position.set(0.2, 1.1, -0.5);
    const eyes = new THREE.Vector3(0, 1.6, 0);
    vrPanelFaceEyes(root, eyes);
    const face = new THREE.Vector3(0, 1, 0).applyQuaternion(root.quaternion);
    expect(face.dot(eyes.clone().sub(root.position).normalize())).toBeCloseTo(1);
    const farEdge = new THREE.Vector3(0, 0, -1).applyQuaternion(root.quaternion);
    expect(farEdge.y).toBeGreaterThan(0.5);
  });

  it('opens on the side of the hand that is not typing', () => {
    expect(vrPanelFreeSide('right')).toBe(-1);
    expect(vrPanelFreeSide('left')).toBe(1);
    const spot = vrPanelAheadSpot(new THREE.Vector3(0, 1.6, 0), new THREE.Vector3(0, 0, -1), -1, new THREE.Vector3());
    expect(spot.x).toBeLessThan(0);
    expect(spot.z).toBeLessThan(0);
    expect(spot.y).toBeLessThan(1.6);
  });

  it('rides the carried bench and does not swivel with the head', () => {
    const placer = new VrPanelPlacer();
    const root = new THREE.Object3D();
    const bench = benchAt(0);
    const forward = new THREE.Vector3(0, 0, -1);
    placer.request();
    placer.update(root, new THREE.Vector3(0, 1.6, 0), forward, bench, 'right');
    expect(root.position.x).toBeLessThan(0);
    const turn = root.quaternion.clone();
    placer.update(root, new THREE.Vector3(0.5, 1.6, 0.3), forward, bench, 'right');
    expect(root.quaternion.angleTo(turn)).toBeCloseTo(0);
    const before = root.position.x;
    bench.root.position.x = 1;
    placer.update(root, new THREE.Vector3(0, 1.6, 0), forward, bench, 'right');
    expect(root.position.x).toBeCloseTo(before + 1);
  });
});
