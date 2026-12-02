import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { VR_HAND_JOINT_COUNT, VR_HAND_MIDDLE_PROXIMAL } from '@/vr/hands/vr_hand_joints.js';
import type { VrHand } from '@/vr/hands/vr_hand.js';
import { VrLocomotion } from '@/vr/locomotion/vr_locomotion.js';
import { VR_HAND_TELEPORT_OWNER, VrLocomotionHandTeleport } from '@/vr/locomotion/vr_locomotion_hand_teleport.js';
import { VrFeatureFixture } from '../vr_feature_fixture.js';

const VR_TEST_INDEX_PROXIMAL = 6;
const VR_TEST_PINKY_PROXIMAL = 21;

/**
 * Poses a right hand as tracked at waist height, fingers forward (-Z).
 *
 * @param hand Hand.
 * @param isEdgeUp Whether it stands on its edge (thumb up) or lies palm down.
 */
function trackedPose(hand: VrHand, isEdgeUp: boolean): void {
  const wrist = new THREE.Vector3(0.2, 1.0, -0.3);
  for (let joint = 0; joint < VR_HAND_JOINT_COUNT; joint++) hand.pose.jointSet(joint, wrist, 0.01);
  hand.pose.jointSet(VR_HAND_MIDDLE_PROXIMAL, wrist.clone().add(new THREE.Vector3(0, 0, -0.09)), 0.01);
  const index = isEdgeUp ? new THREE.Vector3(0, 0.02, -0.09) : new THREE.Vector3(-0.02, 0, -0.09);
  const pinky = isEdgeUp ? new THREE.Vector3(0, -0.02, -0.08) : new THREE.Vector3(0.02, 0, -0.08);
  hand.pose.jointSet(VR_TEST_INDEX_PROXIMAL, wrist.clone().add(index), 0.01);
  hand.pose.jointSet(VR_TEST_PINKY_PROXIMAL, wrist.clone().add(pinky), 0.01);
  hand.pose.source = 'tracked';
}

describe('VrLocomotionHandTeleport', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('aims with a handshake pinch and lands when the pinch lets go', () => {
    const fixture = new VrFeatureFixture();
    fixture.bareHand('right');
    const locomotion = new VrLocomotion(fixture.layer);
    const feature = new VrLocomotionHandTeleport(locomotion, fixture.layer);
    const before = locomotion.body.getFeetPosition().clone();
    const hand = fixture.hands.right;
    fixture.buttons('right', { trigger: 1 });
    fixture.frame([feature], 1 / 90, () => trackedPose(hand, true));
    expect(hand.owner).toBe(VR_HAND_TELEPORT_OWNER);
    expect(feature.getIsAiming()).toBe(true);
    fixture.buttons('right', { trigger: 0 });
    fixture.frame([feature], 1 / 90, () => trackedPose(hand, true));
    expect(hand.owner).toBeNull();
    expect(feature.getIsAiming()).toBe(false);
    expect(locomotion.body.getFeetPosition().distanceTo(before)).toBeGreaterThan(1);
    feature.dispose();
    locomotion.dispose();
  });

  it('leaves palm-down pinches, controllers and busy hands to the other features', () => {
    const fixture = new VrFeatureFixture();
    fixture.bareHand('right');
    const locomotion = new VrLocomotion(fixture.layer);
    const feature = new VrLocomotionHandTeleport(locomotion, fixture.layer);
    const hand = fixture.hands.right;
    fixture.buttons('right', { trigger: 1 });
    fixture.frame([feature], 1 / 90, () => trackedPose(hand, false));
    expect(hand.owner).toBeNull();
    fixture.buttons('right', { trigger: 0 });
    fixture.frame([feature]);
    fixture.buttons('right', { trigger: 1 });
    fixture.frame([feature]);
    expect(hand.owner).toBeNull();
    fixture.buttons('right', { trigger: 0 });
    fixture.frame([feature]);
    hand.owner = 'toy';
    fixture.buttons('right', { trigger: 1 });
    fixture.frame([feature], 1 / 90, () => trackedPose(hand, true));
    expect(hand.owner).toBe('toy');
    expect(feature.getIsAiming()).toBe(false);
    feature.dispose();
    locomotion.dispose();
  });
});
