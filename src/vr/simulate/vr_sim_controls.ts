import type { VrInputValues } from '@/vr/input/vr_input_hand.js';
import type { VrSimInput } from './vr_sim_input.js';

/** Button values of both simulated controllers, reused every frame. */
export interface VrSimControllerValues {
  left: VrInputValues;
  right: VrInputValues;
}

/**
 * Builds idle controller values.
 *
 * @returns Values.
 */
function vrSimValuesIdle(): VrInputValues {
  return {
    trigger: 0,
    squeeze: 0,
    stickX: 0,
    stickY: 0,
    stickPressed: false,
    primaryPressed: false,
    secondaryPressed: false,
    thumbTouching: false,
  };
}

/**
 * Creates reusable controller values.
 *
 * @returns Values.
 */
export function vrSimControllerValuesCreate(): VrSimControllerValues {
  return { left: vrSimValuesIdle(), right: vrSimValuesIdle() };
}

/**
 * Returns 1, -1 or 0 from a pair of keys.
 *
 * @param input Input.
 * @param positive Key for +1.
 * @param negative Key for -1.
 * @returns Axis.
 */
function vrSimAxis(input: VrSimInput, positive: string, negative: string): number {
  return (input.isHeld(positive) ? 1 : 0) - (input.isHeld(negative) ? 1 : 0);
}

/**
 * Maps keyboard and mouse onto the two controllers: WASD left stick (Shift
 * runs), Space X (jump), Y Y (keyboard), F left trigger (grapple), V left grip;
 * Q / E snap turn, T teleport, Z right stick back (undo), X right stick click
 * (redo), mouse buttons trigger and A, B workbench, G right grip.
 *
 * @param input Input.
 * @param values Destination.
 */
export function vrSimControllerValues(input: VrSimInput, values: VrSimControllerValues): void {
  const left = values.left;
  left.stickX = vrSimAxis(input, 'KeyD', 'KeyA');
  left.stickY = vrSimAxis(input, 'KeyW', 'KeyS');
  left.stickPressed = input.isHeld('ShiftLeft') || input.isHeld('ShiftRight');
  left.primaryPressed = input.isHeld('Space');
  left.secondaryPressed = input.isHeld('KeyY');
  left.trigger = input.isHeld('KeyF') ? 1 : 0;
  left.squeeze = input.isHeld('KeyV') ? 1 : 0;
  const right = values.right;
  right.stickX = vrSimAxis(input, 'KeyE', 'KeyQ');
  right.stickY = vrSimAxis(input, 'KeyT', 'KeyZ');
  right.stickPressed = input.isHeld('KeyX');
  right.primaryPressed = input.isRightDown;
  right.secondaryPressed = input.isHeld('KeyB');
  right.trigger = input.isLeftDown ? 1 : 0;
  right.squeeze = input.isHeld('KeyG') ? 1 : 0;
}
