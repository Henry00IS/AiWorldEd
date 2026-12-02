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
    expect(play).toHaveBeenCalledWith(PLAYER_KEYBOARD_LOWEST_PITCH + 2, true, expect.any(Number), expect.any(Number));
    fixture.frame([keyboard], 1 / 90, () => indexAt(fixture.hands.right, hover));
    expect(play).toHaveBeenLastCalledWith(PLAYER_KEYBOARD_LOWEST_PITCH + 2, false, expect.any(Number));
    keyboard.dispose();
    expect(fixture.balls.getKeyboards().getLocal()).toBeNull();
    locomotion.dispose();
  });

  it('sinks keys under a resting finger, plays a fast strike louder than a slow one, and knocks harder on the controller', () => {
    const fixture = new VrFeatureFixture();
    const locomotion = new VrLocomotion(fixture.layer);
    const keyboard = new VrKeyboardFeature(fixture.balls, locomotion, vi.fn());
    const play = vi.spyOn(fixture.balls, 'keyboardKey');
    fixture.buttons('left', { secondaryPressed: true });
    fixture.frame([keyboard]);
    fixture.buttons('left', { secondaryPressed: false });
    const model = fixture.balls.getKeyboards().getLocal()?.model;
    const top = model?.keyWorld(2, new THREE.Vector3()) ?? new THREE.Vector3();
    const tipAt = (above: number) => () => indexAt(fixture.hands.right, top.clone().setY(top.y + 0.008 + above));
    fixture.frame([keyboard], 1 / 90, tipAt(-0.001));
    expect(model?.keyDownDepth(2)).toBeCloseTo(0.001, 4);
    expect(play).not.toHaveBeenCalled();
    const strike = (above: number, step: number) => {
      play.mockClear();
      fixture.frame([keyboard], 1 / 90, tipAt(above));
      for (let depth = above - step; play.mock.calls.length === 0; depth -= step)
        fixture.frame([keyboard], 1 / 90, tipAt(depth));
      const velocity = play.mock.calls[0]?.[3] ?? 0;
      fixture.frame([keyboard], 1 / 90, tipAt(0.03));
      fixture.frame([keyboard], 1 / 90, tipAt(0.03));
      return velocity;
    };
    const soft = strike(0.002, 0.0005);
    const hard = strike(0.03, 0.01);
    expect(soft).toBeLessThan(0.2);
    expect(hard).toBeGreaterThan(0.6);
    const ticks = fixture.hapticPulseList('right');
    expect(ticks.at(-1)?.intensity).toBeGreaterThan(ticks.at(-2)?.intensity ?? 1);
    expect(model?.keyDownDepth(2)).toBe(0);
    keyboard.dispose();
    locomotion.dispose();
  });
});
