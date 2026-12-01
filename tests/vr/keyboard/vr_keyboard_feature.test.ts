import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { PLAYER_KEYBOARD_LOWEST_PITCH } from '@/player/keyboard/player_keyboard_constants.js';
import { VrKeyboardFeature } from '@/vr/keyboard/vr_keyboard_feature.js';
import { VrLocomotion } from '@/vr/locomotion/vr_locomotion.js';
import { VR_HAND_INDEX_TIP, VR_HAND_JOINT_COUNT } from '@/vr/hands/vr_hand_joints.js';
import type { VrHand } from '@/vr/hands/vr_hand.js';
import { VrFeatureFixture } from '../vr_feature_fixture.js';

/**
 * Moves a whole hand far away except the index tip, which goes to a point.
 *
 * @param hand Hand.
 * @param tip Index tip position.
 */
function indexAt(hand: VrHand, tip: THREE.Vector3): void {
  for (let joint = 0; joint < VR_HAND_JOINT_COUNT; joint++)
    hand.pose.jointSet(joint, new THREE.Vector3(0, 5, 0), 0.008);
  hand.pose.jointSet(VR_HAND_INDEX_TIP, tip, 0.008);
  hand.pose.source = 'tracked';
}

describe('VrKeyboardFeature', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('sets the keyboard up with Y and plays a key under a sinking fingertip', () => {
    const fixture = new VrFeatureFixture();
    const locomotion = new VrLocomotion(fixture.layer);
    const preload = vi.fn();
    const keyboard = new VrKeyboardFeature(fixture.balls, locomotion, preload);
    expect(preload).toHaveBeenCalledOnce();
    const play = vi.spyOn(fixture.balls, 'keyboardKey');
    fixture.buttons('left', { secondaryPressed: true });
    fixture.frame([keyboard]);
    fixture.buttons('left', { secondaryPressed: false });
    const placed = fixture.balls.getKeyboards().getLocal();
    expect(placed).not.toBeNull();
    const key = placed?.model.keyWorld(2, new THREE.Vector3()) ?? new THREE.Vector3();
    const hover = key.clone().setY(key.y + 0.03);
    fixture.frame([keyboard], 1 / 90, () => indexAt(fixture.hands.right, hover));
    expect(play).not.toHaveBeenCalled();
    const pressed = key.clone().setY(key.y - 0.004);
    fixture.frame([keyboard], 1 / 90, () => indexAt(fixture.hands.right, pressed));
    expect(play).toHaveBeenCalledWith(PLAYER_KEYBOARD_LOWEST_PITCH + 2, true, expect.any(Number));
    fixture.frame([keyboard], 1 / 90, () => indexAt(fixture.hands.right, hover));
    expect(play).toHaveBeenLastCalledWith(PLAYER_KEYBOARD_LOWEST_PITCH + 2, false, expect.any(Number));
    keyboard.dispose();
    expect(fixture.balls.getKeyboards().getLocal()).toBeNull();
    locomotion.dispose();
  });
});
