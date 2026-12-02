import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { VrHand } from '@/vr/hands/vr_hand.js';
import { VR_HAND_JOINT_NAMES } from '@/vr/hands/vr_hand_joints.js';
import { VrHandPose } from '@/vr/hands/vr_hand_pose.js';
import { VrHandPoseProcedural } from '@/vr/hands/vr_hand_pose_procedural.js';
import { VrHandSlot } from '@/vr/input/vr_hand_slot.js';
import { vrHandSlotsDescribe } from '@/vr/input/vr_hand_slots.js';
import {
  VR_INPUT_GRIP_FORCE,
  VrInputHand,
  vrInputValuesFromGamepad,
  vrInputValuesIdle,
} from '@/vr/input/vr_input_hand.js';
import { VrInputSettings } from '@/vr/input/vr_input_settings.js';

/** Index Knuckles profiles as Chrome reports them. */
const VR_TEST_INDEX_PROFILES = ['valve-index', 'generic-trigger-squeeze-touchpad-thumbstick'];

/** One gamepad button. */
interface VrTestButton {
  pressed: boolean;
  touched: boolean;
  value: number;
}

/**
 * Builds Chrome's Valve Index gamepad: trigger, squeeze (value = grip force,
 * pressed = fingers curled), trackpad (value = force), thumbstick and A; no B.
 *
 * @returns Gamepad and its buttons and axes to set.
 */
function vrTestIndexGamepad(): { gamepad: Gamepad; buttons: VrTestButton[]; axes: number[] } {
  const buttons = Array.from({ length: 5 }, () => ({ pressed: false, touched: false, value: 0 }));
  const axes = [0, 0, 0, 0];
  const gamepad = { mapping: 'xr-standard', buttons, axes } as unknown as Gamepad;
  return { gamepad, buttons, axes };
}

/**
 * Builds a hand space with every finger curled into a fist (tracking space).
 *
 * @returns Hand space.
 */
function vrTestFistSpace(): THREE.Group {
  const builder = new VrHandPoseProcedural();
  const pose = new VrHandPose();
  const values = { ...vrInputValuesIdle(), trigger: 1, squeeze: 1, thumbTouching: true };
  const grip = new THREE.Matrix4().makeTranslation(0.2, 1.1, -0.35);
  for (let frame = 0; frame < 60; frame++) builder.build('right', values, grip, 1 / 72, pose);
  const space = Object.assign(new THREE.Group(), { joints: {} as Record<string, THREE.Group> });
  VR_HAND_JOINT_NAMES.forEach((name, index) => {
    const joint = new THREE.Group();
    joint.position.fromArray(pose.positions, index * 3);
    space.joints[name] = joint;
    space.add(joint);
  });
  space.updateMatrixWorld(true);
  return space;
}

/**
 * Builds a right hand curled into a fist on an input source.
 *
 * @param source Input source.
 * @param settings Input choices.
 * @returns Hand.
 */
function vrTestFistHand(source: XRInputSource, settings: VrInputSettings): VrHand {
  const spaces = { ray: new THREE.Group(), grip: new THREE.Group(), hand: vrTestFistSpace() };
  const slot = new VrHandSlot('right', spaces);
  slot.bind(source, spaces);
  const layer = { helperAdd: () => undefined, helperRemove: () => undefined };
  return new VrHand(slot, layer, settings);
}

/**
 * Runs a few frames of a hand.
 *
 * @param hand Hand.
 */
function vrTestFrames(hand: VrHand): void {
  for (let frame = 0; frame < 6; frame++) {
    hand.slot.sampleFromSource();
    hand.update(1 / 72);
  }
}

describe('Valve Index Knuckles input', () => {
  it('reads the xr-standard Index layout: trackpad press stands in for the missing B', () => {
    const { gamepad, buttons, axes } = vrTestIndexGamepad();
    axes.splice(0, 4, 0.1, -0.2, 0.5, -1);
    buttons[2] = { pressed: false, touched: true, value: 0.8 };
    buttons[4] = { pressed: true, touched: true, value: 1 };
    const values = vrInputValuesFromGamepad(gamepad, vrInputValuesIdle());
    expect(values).toMatchObject({ touchpadX: 0.1, touchpadY: 0.2, stickX: 0.5, stickY: 1, primaryPressed: true });
    expect(values.isSecondaryOnTouchpad).toBe(true);
    const input = new VrInputHand();
    input.sample(values);
    expect(input.isHeld('secondary')).toBe(true);
    expect(input.isHeld('touchpad')).toBe(true);
  });

  it('grips by force with hysteresis, ignoring curled fingers without a squeeze', () => {
    const { gamepad, buttons } = vrTestIndexGamepad();
    const source = { handedness: 'right', profiles: VR_TEST_INDEX_PROFILES, gamepad } as unknown as XRInputSource;
    const spaces = { ray: new THREE.Group(), grip: new THREE.Group(), hand: new THREE.Group() };
    const slot = new VrHandSlot('right', spaces);
    slot.bind(source, spaces);
    expect(slot.input.getGripThresholds()).toBe(VR_INPUT_GRIP_FORCE);
    const held = (force: number): boolean => {
      buttons[1] = { pressed: true, touched: true, value: force };
      slot.sampleFromSource();
      return slot.input.isHeld('squeeze');
    };
    expect([held(0.2), held(0.35), held(0.2), held(0.1), held(0.25)]).toEqual([false, true, true, false, false]);
  });

  it('makes A while gripping the toy button, and A alone stays A', () => {
    const input = new VrInputHand();
    const values = vrInputValuesIdle();
    input.sample({ ...values, primaryPressed: true });
    expect([input.isHeld('primary'), input.isHeld('gripPrimary')]).toEqual([true, false]);
    input.sample({ ...values, squeeze: 1, primaryPressed: true });
    expect(input.isHeld('primary')).toBe(true);
    input.sample({ ...values, squeeze: 1 });
    input.sample({ ...values, squeeze: 1, primaryPressed: true });
    expect([input.isHeld('primary'), input.wasPressed('gripPrimary')]).toEqual([false, true]);
  });

  it('lets a fist act only for bare hands, or on controllers when switched on', () => {
    const settings = new VrInputSettings(null);
    const { gamepad } = vrTestIndexGamepad();
    const index = {
      handedness: 'right',
      profiles: VR_TEST_INDEX_PROFILES,
      gamepad,
      hand: {},
    } as unknown as XRInputSource;
    const bare = { handedness: 'right', profiles: ['generic-hand'], hand: {} } as unknown as XRInputSource;
    const knuckles = vrTestFistHand(index, settings);
    vrTestFrames(knuckles);
    expect(knuckles.isTracked()).toBe(true);
    expect(knuckles.grab.isHeld()).toBe(false);
    const hand = vrTestFistHand(bare, settings);
    vrTestFrames(hand);
    expect(hand.grab.isHeld()).toBe(true);
    settings.controllerGesturesSet(true);
    vrTestFrames(knuckles);
    expect(knuckles.grab.isHeld()).toBe(true);
  });

  it('describes an input source for the breadcrumbs', () => {
    const { gamepad } = vrTestIndexGamepad();
    const source = {
      handedness: 'left',
      profiles: VR_TEST_INDEX_PROFILES,
      gamepad,
      hand: {},
    } as unknown as XRInputSource;
    expect(vrHandSlotsDescribe(source)).toBe(
      'left, profiles valve-index generic-trigger-squeeze-touchpad-thumbstick, finger joints yes, gamepad xr-standard 5 buttons 4 axes',
    );
  });
});
