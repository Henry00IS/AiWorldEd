import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import { VrHand } from '@/vr/hands/vr_hand.js';
import { VR_HAND_INDEX_TIP, VR_HAND_WRIST } from '@/vr/hands/vr_hand_joints.js';
import { vrTestTrackedSlot } from '../vr_tracked_hand_fixture.js';

/**
 * Builds a hand on a switchable slot.
 *
 * @returns Hand and switches.
 */
function trackedHand(): { hand: VrHand } & ReturnType<typeof vrTestTrackedSlot> {
  const parts = vrTestTrackedSlot('right');
  const layer = { helperAdd: vi.fn(), helperRemove: vi.fn() } as unknown as PlayerHelperLayer;
  return { hand: new VrHand(parts.slot, layer), ...parts };
}

describe('VR tracked hand', () => {
  it('places smoothed tracked joints in the world through the hand space', () => {
    const { hand, space, useHands } = trackedHand();
    useHands();
    space.position.set(5, 0, 0);
    space.updateMatrixWorld(true);
    hand.update(1 / 72);
    expect(hand.isTracked()).toBe(true);
    expect(hand.displayPose.source).toBe('tracked');
    const wrist = hand.pose.copyJointTo(VR_HAND_WRIST, new THREE.Vector3());
    expect(wrist.x).toBeCloseTo(5 + (space.joints.wrist?.position.x ?? 0), 5);
    hand.dispose();
  });

  it('moves with the rig without lag, but smooths finger motion for the drawn hand', () => {
    const { hand, space, useHands } = trackedHand();
    useHands();
    space.updateMatrixWorld(true);
    hand.update(1 / 72);
    space.position.set(0, 0, -1);
    space.updateMatrixWorld(true);
    space.joints['index-finger-tip']?.position.add(new THREE.Vector3(0, 0.02, 0));
    hand.update(1 / 72);
    const input = hand.pose.copyJointTo(VR_HAND_WRIST, new THREE.Vector3());
    expect(input.z).toBeCloseTo(-1 + (space.joints.wrist?.position.z ?? 0), 5);
    const tip = space.joints['index-finger-tip']?.position.y ?? 0;
    const drawn = hand.displayPose.copyJointTo(VR_HAND_INDEX_TIP, new THREE.Vector3()).y;
    const read = hand.pose.copyJointTo(VR_HAND_INDEX_TIP, new THREE.Vector3()).y;
    expect(drawn).toBeLessThan(read);
    expect(read).toBeLessThanOrEqual(tip + 1e-6);
    hand.dispose();
  });

  it('clears and restarts smoothing when tracking is lost and comes back', () => {
    const { hand, space, useHands, lose } = trackedHand();
    useHands();
    hand.update(1 / 72);
    lose();
    hand.update(1 / 72);
    expect(hand.pose.isValid()).toBe(false);
    expect(hand.displayPose.isValid()).toBe(false);
    space.joints.wrist?.position.add(new THREE.Vector3(0.3, 0, 0));
    useHands();
    hand.update(1 / 72);
    const wrist = hand.displayPose.copyJointTo(VR_HAND_WRIST, new THREE.Vector3());
    expect(wrist.x).toBeCloseTo(space.joints.wrist?.position.x ?? 0, 5);
    hand.dispose();
  });

  it('switches between controller and fingers mid-session', () => {
    const { hand, useHands, useController } = trackedHand();
    useController();
    hand.update(1 / 72);
    expect(hand.pose.source).toBe('procedural');
    expect(hand.displayPose.source).toBe('procedural');
    useHands();
    hand.update(1 / 72);
    expect(hand.pose.source).toBe('tracked');
    useController();
    hand.update(1 / 72);
    expect(hand.isTracked()).toBe(false);
    expect(hand.displayPose.positions).toEqual(hand.pose.positions);
    hand.dispose();
  });
});
