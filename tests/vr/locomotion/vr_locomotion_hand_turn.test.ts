import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { VR_HAND_JOINT_COUNT, VR_HAND_MIDDLE_PROXIMAL } from '@/vr/hands/vr_hand_joints.js';
import type { VrHand } from '@/vr/hands/vr_hand.js';
import { VrLocomotion } from '@/vr/locomotion/vr_locomotion.js';
import { VrLocomotionHandTurn } from '@/vr/locomotion/vr_locomotion_hand_turn.js';
import { VrFeatureFixture } from '../vr_feature_fixture.js';

const VR_TEST_INDEX_PROXIMAL = 6;
const VR_TEST_PINKY_PROXIMAL = 21;

/**
 * Poses a tracked right hand at waist height, fingers forward (-Z).
 *
 * @param hand Hand.
 * @param x Sideways position.
 * @param isEdgeUp Whether it stands on its edge (thumb up) or lies palm down.
 */
function trackedPose(hand: VrHand, x: number, isEdgeUp: boolean): void {
  const wrist = new THREE.Vector3(x, 1.0, -0.3);
  for (let joint = 0; joint < VR_HAND_JOINT_COUNT; joint++) hand.pose.jointSet(joint, wrist, 0.01);
  hand.pose.jointSet(VR_HAND_MIDDLE_PROXIMAL, wrist.clone().add(new THREE.Vector3(0, 0, -0.09)), 0.01);
  const index = isEdgeUp ? new THREE.Vector3(0, 0.02, -0.09) : new THREE.Vector3(-0.02, 0, -0.09);
  const pinky = isEdgeUp ? new THREE.Vector3(0, -0.02, -0.08) : new THREE.Vector3(0.02, 0, -0.08);
  hand.pose.jointSet(VR_TEST_INDEX_PROXIMAL, wrist.clone().add(index), 0.01);
  hand.pose.jointSet(VR_TEST_PINKY_PROXIMAL, wrist.clone().add(pinky), 0.01);
  hand.pose.source = 'tracked';
}

/**
 * Holds the hand still, then swipes it sideways.
 *
 * @param fixture Fixture.
 * @param feature Feature.
 * @param isEdgeUp Hand pose.
 * @param speed Swipe speed (meters per second, + to the right).
 */
function swipe(fixture: VrFeatureFixture, feature: VrLocomotionHandTurn, isEdgeUp: boolean, speed: number): void {
  const hand = fixture.hands.right;
  let x = 0.2;
  for (let frame = 0; frame < 30; frame++) fixture.frame([feature], 1 / 90, () => trackedPose(hand, x, isEdgeUp));
  for (let frame = 0; frame < 12; frame++) {
    x += speed / 90;
    fixture.frame([feature], 1 / 90, () => trackedPose(hand, x, isEdgeUp));
  }
}

describe('VrLocomotionHandTurn', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('Turns 45 degrees right once on a fast swipe to the right with the hand on its edge', () => {
    const fixture = new VrFeatureFixture();
    fixture.bareHand('right');
    const locomotion = new VrLocomotion(fixture.layer);
    const feature = new VrLocomotionHandTurn(locomotion);
    const before = fixture.rig.getYawRadians();
    swipe(fixture, feature, true, 2);
    expect(fixture.rig.getYawRadians() - before).toBeCloseTo(-Math.PI / 4);
    feature.dispose();
    locomotion.dispose();
  });

  it('Ignores slow moves, palm-down hands and pinching hands', () => {
    const fixture = new VrFeatureFixture();
    fixture.bareHand('right');
    const locomotion = new VrLocomotion(fixture.layer);
    const feature = new VrLocomotionHandTurn(locomotion);
    const before = fixture.rig.getYawRadians();
    swipe(fixture, feature, true, 0.3);
    swipe(fixture, feature, false, 2);
    fixture.buttons('right', { trigger: 1 });
    swipe(fixture, feature, true, -2);
    expect(fixture.rig.getYawRadians()).toBeCloseTo(before);
    feature.dispose();
    locomotion.dispose();
  });
});
