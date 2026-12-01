import { describe, expect, it } from 'vitest';
import { VrInputHand, vrInputValuesFromGamepad, vrInputValuesIdle } from '@/vr/input/vr_input_hand.js';

/**
 * Builds an xr-standard gamepad stand-in.
 *
 * @param values Button values by slot.
 * @param axes Axes.
 * @param touched Touched slots.
 * @returns Gamepad.
 */
function gamepadFake(values: number[], axes: number[], touched: number[] = []): Gamepad {
  const buttons = values.map((value, slot) => ({ value, pressed: value >= 0.5, touched: touched.includes(slot) }));
  return { buttons, axes } as unknown as Gamepad;
}

describe('vrInputValuesFromGamepad', () => {
  it('maps the xr-standard slots and makes stick forward positive', () => {
    const values = vrInputValuesFromGamepad(
      gamepadFake([0.8, 0.3, 0, 1, 1, 0], [0, 0, 0.5, -0.9]),
      vrInputValuesIdle(),
    );
    expect(values.trigger).toBe(0.8);
    expect(values.squeeze).toBe(0.3);
    expect(values.stickX).toBe(0.5);
    expect(values.stickY).toBeCloseTo(0.9);
    expect(values.stickPressed).toBe(true);
    expect(values.primaryPressed).toBe(true);
    expect(values.secondaryPressed).toBe(false);
    expect(values.thumbTouching).toBe(true);
  });

  it('reads missing slots as idle and counts a touched button as a resting thumb', () => {
    const values = vrInputValuesFromGamepad(gamepadFake([0.1], [], [5]), vrInputValuesIdle());
    expect(values.squeeze).toBe(0);
    expect(values.stickX).toBe(0);
    expect(values.thumbTouching).toBe(false);
    const touched = vrInputValuesFromGamepad(gamepadFake([0, 0, 0, 0, 0, 0], [], [5]), vrInputValuesIdle());
    expect(touched.thumbTouching).toBe(true);
  });
});

describe('VrInputHand', () => {
  it('reports press and release edges once', () => {
    const hand = new VrInputHand();
    hand.sample({ ...vrInputValuesIdle(), primaryPressed: true });
    expect(hand.wasPressed('primary')).toBe(true);
    hand.sample({ ...vrInputValuesIdle(), primaryPressed: true });
    expect(hand.wasPressed('primary')).toBe(false);
    expect(hand.isHeld('primary')).toBe(true);
    hand.sample(vrInputValuesIdle());
    expect(hand.wasReleased('primary')).toBe(true);
  });

  it('holds an analog trigger between the release and press thresholds', () => {
    const hand = new VrInputHand();
    hand.sample({ ...vrInputValuesIdle(), trigger: 0.45 });
    expect(hand.isHeld('trigger')).toBe(false);
    hand.sample({ ...vrInputValuesIdle(), trigger: 0.6 });
    expect(hand.isHeld('trigger')).toBe(true);
    hand.sample({ ...vrInputValuesIdle(), trigger: 0.45 });
    expect(hand.isHeld('trigger')).toBe(true);
    hand.sample({ ...vrInputValuesIdle(), trigger: 0.3 });
    expect(hand.isHeld('trigger')).toBe(false);
  });

  it('lets go of everything on reset', () => {
    const hand = new VrInputHand();
    hand.sample({ ...vrInputValuesIdle(), squeeze: 1 });
    hand.reset();
    expect(hand.isHeld('squeeze')).toBe(false);
    expect(hand.wasReleased('squeeze')).toBe(true);
  });
});
