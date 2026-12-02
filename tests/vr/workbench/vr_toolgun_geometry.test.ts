import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { vrToolgunGeometryBuild } from '@/vr/workbench/vr_toolgun_geometry.js';
import { VrToolgunModel } from '@/vr/workbench/vr_toolgun_model.js';

describe('vrToolgunGeometryBuild', () => {
  it('builds a pistol about a hand long around the grip, aiming down -Z', () => {
    const shape = vrToolgunGeometryBuild();
    const box = new THREE.Box3();
    for (const geometry of [shape.body, shape.trim, shape.glow]) {
      expect(geometry.getAttribute('position').count).toBeGreaterThan(30);
      geometry.computeBoundingBox();
      if (geometry.boundingBox) box.union(geometry.boundingBox);
    }
    expect(box.min.z).toBeLessThan(-0.2);
    expect(box.max.z).toBeGreaterThan(0.05);
    expect(box.min.y).toBeLessThan(-0.06);
    expect(box.max.x - box.min.x).toBeLessThan(0.05);
  });

  it('draws the gun in a handful of meshes', () => {
    const model = new VrToolgunModel();
    let meshes = 0;
    model.root.traverse((child) => {
      if (child instanceof THREE.Mesh) meshes += 1;
    });
    expect(meshes).toBeLessThanOrEqual(6);
    model.dispose();
  });
});
