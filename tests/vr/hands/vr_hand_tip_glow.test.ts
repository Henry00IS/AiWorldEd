import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { VrHandPose } from '@/vr/hands/vr_hand_pose.js';
import { VrHandTipGlow } from '@/vr/hands/vr_hand_tip_glow.js';
import { VR_HAND_TIPS } from '@/vr/hands/vr_hand_joints.js';

/**
 * Returns a halo's scale.
 *
 * @param glow Halos.
 * @param tip Fingertip.
 * @returns Scale.
 */
function haloSize(glow: VrHandTipGlow, tip: number): number {
  const matrix = new THREE.Matrix4();
  glow.mesh.getMatrixAt(tip, matrix);
  return new THREE.Vector3().setFromMatrixScale(matrix).x;
}

describe('VrHandTipGlow', () => {
  it('puts a halo only around lit fingertips, bigger than the tip', () => {
    const pose = new VrHandPose();
    VR_HAND_TIPS.forEach((joint, tip) => pose.jointSet(joint, new THREE.Vector3(tip, 0, 0), 0.008));
    const glow = new VrHandTipGlow(0xff8000);
    glow.set(1, true);
    glow.update(pose);
    expect(glow.isLit(1)).toBe(true);
    expect(haloSize(glow, 1)).toBeGreaterThan(0.012);
    expect(haloSize(glow, 0)).toBe(0);
    glow.set(1, false);
    glow.update(pose);
    expect(haloSize(glow, 1)).toBe(0);
    glow.dispose();
  });
});
