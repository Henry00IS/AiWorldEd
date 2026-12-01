import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { VrRig, vrRigRootForFeet } from '@/vr/rig/vr_rig.js';

describe('vrRigRootForFeet', () => {
  it('puts the head right above the feet for any yaw', () => {
    const feet = new THREE.Vector3(3, 2, -4);
    const headLocal = new THREE.Vector3(0.4, 1.7, -0.3);
    [0, Math.PI / 4, 2, -1.3].forEach((yaw) => {
      const root = vrRigRootForFeet(feet, headLocal, yaw, new THREE.Vector3());
      const group = new THREE.Group();
      group.position.copy(root);
      group.rotation.y = yaw;
      group.updateMatrixWorld(true);
      const head = headLocal.clone().applyMatrix4(group.matrixWorld);
      expect(head.x).toBeCloseTo(feet.x);
      expect(head.z).toBeCloseTo(feet.z);
      expect(root.y).toBe(feet.y);
    });
  });
});

describe('VrRig', () => {
  it('stands the head over the feet after a yaw change', () => {
    const rig = new VrRig();
    rig.camera.position.set(0.5, 1.6, 0.2);
    rig.setYawRadians(1);
    const feet = new THREE.Vector3(10, 0, 5);
    rig.placeUnderHead(feet);
    const head = rig.copyHeadWorldTo(new THREE.Vector3());
    expect(head.x).toBeCloseTo(10);
    expect(head.z).toBeCloseTo(5);
    expect(head.y).toBeCloseTo(1.6);
    expect(rig.getYawRadians()).toBe(1);
  });

  it('faces the world direction yaw plus half a turn', () => {
    const rig = new VrRig();
    const yaw = 0.7;
    rig.setYawRadians(yaw + Math.PI);
    rig.root.updateMatrixWorld(true);
    const forward = rig.camera.getWorldDirection(new THREE.Vector3());
    expect(forward.x).toBeCloseTo(Math.sin(yaw));
    expect(forward.z).toBeCloseTo(Math.cos(yaw));
  });
});
