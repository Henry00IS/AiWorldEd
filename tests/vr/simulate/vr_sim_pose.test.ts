import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { VrHandSlot } from '@/vr/input/vr_hand_slot.js';
import { VrRig } from '@/vr/rig/vr_rig.js';
import { VR_SIM_EYE_HEIGHT, VrSimPose, type VrSimPoseInput } from '@/vr/simulate/vr_sim_pose.js';

/**
 * Builds a simulated slot inside a rig.
 *
 * @param rig Rig.
 * @param handedness Hand.
 * @returns Slot.
 */
function slotIn(rig: VrRig, handedness: 'left' | 'right'): VrHandSlot {
  const spaces = { ray: new THREE.Group(), grip: new THREE.Group(), hand: new THREE.Group() };
  rig.root.add(spaces.ray, spaces.grip, spaces.hand);
  const slot = new VrHandSlot(handedness, spaces);
  slot.simulate(true);
  return slot;
}

/**
 * Builds pose input.
 *
 * @param edit Changes.
 * @returns Input.
 */
function poseInput(edit: Partial<VrSimPoseInput> = {}): VrSimPoseInput {
  return { lookX: 0, lookY: 0, mouseX: 0, mouseY: 0, isReaching: false, reachDelta: 0, ...edit };
}

describe('VrSimPose', () => {
  it('keeps the hands low and aims the right laser through the mouse', () => {
    const rig = new VrRig();
    const left = slotIn(rig, 'left');
    const right = slotIn(rig, 'right');
    const pose = new VrSimPose();
    pose.apply(rig, left, right, poseInput(), 1 / 60);
    expect(rig.camera.position.y).toBe(VR_SIM_EYE_HEIGHT);
    expect(right.grip.position.y).toBeLessThan(VR_SIM_EYE_HEIGHT - 0.25);
    const origin = right.copyRayOriginTo(new THREE.Vector3());
    const direction = right.copyRayDirectionTo(new THREE.Vector3());
    const aimed = origin.addScaledVector(direction, origin.distanceTo(new THREE.Vector3(0, VR_SIM_EYE_HEIGHT, -4)));
    expect(aimed.x).toBeCloseTo(0, 1);
    expect(aimed.y).toBeCloseTo(VR_SIM_EYE_HEIGHT, 1);
    pose.apply(rig, left, right, poseInput({ mouseX: 1 }), 1 / 60);
    expect(right.copyRayDirectionTo(new THREE.Vector3()).x).toBeGreaterThan(0.3);
  });

  it('reaches the right hand out along the mouse ray and turns the head with the look keys', () => {
    const rig = new VrRig();
    const left = slotIn(rig, 'left');
    const right = slotIn(rig, 'right');
    const pose = new VrSimPose();
    pose.apply(rig, left, right, poseInput({ isReaching: true, reachDelta: 0.15 }), 1 / 60);
    expect(right.grip.position.z).toBeCloseTo(-0.7);
    expect(right.grip.position.y).toBeCloseTo(VR_SIM_EYE_HEIGHT);
    pose.apply(rig, left, right, poseInput({ lookX: 1 }), 0.5);
    expect(rig.camera.getWorldDirection(new THREE.Vector3()).x).toBeGreaterThan(0.5);
  });
});
