import { describe, expect, it } from 'vitest';
import { VrInputHand, vrInputValuesFromGamepad, vrInputValuesIdle } from '@/vr/input/vr_input_hand.js';
import { VR_INPUT_GRIP_FORCE } from '@/vr/input/vr_input_hand.js';

/** One gamepad button. */
interface VrTestButton {
  pressed: boolean;
  touched: boolean;
  value: number;
}

/**
 * Builds Chrome's Valve Index gamepad (trigger, squeeze force, trackpad force,
 * thumbstick, A; axes 0-1 trackpad, 2-3 stick).
 *
 * @returns Gamepad with its buttons and axes to set.
 */
function vrTestIndexGamepad(): { gamepad: Gamepad; buttons: VrTestButton[]; axes: number[] } {
  const buttons = Array.from({ length: 5 }, () => ({ pressed: false, touched: false, value: 0 }));
  const axes = [0, 0, 0, 0];
  return { gamepad: { mapping: 'xr-standard', buttons, axes } as unknown as Gamepad, buttons, axes };
}

/**
 * Feeds one frame of a thumb resting on the trackpad: touched, light and
 * wobbling force, noisy position, and a stick that drifts a little.
 *
 * @param buttons Buttons.
 * @param axes Axes.
 * @param frame Frame number (drives the noise).
 */
function vrTestThumbOnPad(buttons: VrTestButton[], axes: number[], frame: number): void {
  const pad = buttons[2];
  if (pad) Object.assign(pad, { touched: true, pressed: false, value: 0.12 + 0.1 * Math.sin(frame * 1.7) });
  axes[0] = 0.4 * Math.sin(frame * 0.9);
  axes[1] = 0.4 * Math.cos(frame * 1.3);
  axes[2] = 0.06 * Math.sin(frame * 2.1);
  axes[3] = 0.06 * Math.cos(frame * 1.1);
}

/**
 * Samples one frame into a hand.
 *
 * @param hand Hand.
 * @param gamepad Gamepad.
 */
function vrTestSample(hand: VrInputHand, gamepad: Gamepad): void {
  hand.sample(vrInputValuesFromGamepad(gamepad, vrInputValuesIdle()));
}

describe('Index Knuckles as real hands use them', () => {
  it('a resting thumb on the noisy trackpad presses nothing, and the trigger only clicks past half travel', () => {
    const { gamepad, buttons, axes } = vrTestIndexGamepad();
    const hand = new VrInputHand();
    hand.gripThresholdsSet(VR_INPUT_GRIP_FORCE);
    const trigger = buttons[0];
    const held: string[] = [];
    for (let frame = 0; frame < 120; frame++) {
      vrTestThumbOnPad(buttons, axes, frame);
      if (trigger) Object.assign(trigger, { touched: true, value: frame < 60 ? 0.3 : 0.9, pressed: frame >= 60 });
      vrTestSample(hand, gamepad);
      for (const button of ['trigger', 'secondary', 'primary', 'touchpad', 'squeeze'] as const)
        if (hand.isHeld(button)) held.push(`${frame}:${button}`);
    }
    expect(held.filter((entry) => !entry.endsWith(':trigger'))).toEqual([]);
    expect(held.filter((entry) => entry.endsWith(':trigger'))[0]).toBe('60:trigger');
  });

  it('counts a trigger Chrome reports as pressed even when its value lags behind', () => {
    const { gamepad, buttons } = vrTestIndexGamepad();
    const hand = new VrInputHand();
    Object.assign(buttons[0] ?? {}, { pressed: true, touched: true, value: 0.4 });
    vrTestSample(hand, gamepad);
    expect(hand.isHeld('trigger')).toBe(true);
  });

  it('A pressed with the thumb also touching the trackpad is A, not B', () => {
    const { gamepad, buttons, axes } = vrTestIndexGamepad();
    const hand = new VrInputHand();
    vrTestThumbOnPad(buttons, axes, 3);
    Object.assign(buttons[4] ?? {}, { pressed: true, touched: true, value: 1 });
    Object.assign(buttons[2] ?? {}, { value: 0.35 });
    vrTestSample(hand, gamepad);
    expect(hand.isHeld('primary')).toBe(true);
    expect(hand.isHeld('secondary')).toBe(false);
    Object.assign(buttons[4] ?? {}, { pressed: false, touched: false, value: 0 });
    Object.assign(buttons[2] ?? {}, { value: 0.7 });
    vrTestSample(hand, gamepad);
    expect(hand.isHeld('secondary')).toBe(true);
  });
});
