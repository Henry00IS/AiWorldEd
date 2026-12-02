import { describe, expect, it } from 'vitest';
import { VrLocomotionStickControls, vrLocomotionStickScale } from '@/vr/locomotion/vr_locomotion_stick_controls.js';
import {
  VR_LOCOMOTION_RUN_SPEED_METERS_PER_SECOND,
  VR_LOCOMOTION_WALK_SPEED_METERS_PER_SECOND,
} from '@/vr/locomotion/vr_locomotion_constants.js';
import { playerMovementReadAxes, playerMovementResolveSpeed } from '@/player/movement/player_movement_input.js';

describe('vrLocomotionStickScale', () => {
  it('removes the dead zone and rescales the rest', () => {
    expect(vrLocomotionStickScale(0.1)).toBe(0);
    expect(vrLocomotionStickScale(1)).toBe(1);
    expect(vrLocomotionStickScale(1.2)).toBe(1);
    expect(vrLocomotionStickScale(0.575)).toBeCloseTo(0.5 ** 1.6);
    expect(vrLocomotionStickScale(0.4)).toBeLessThan(vrLocomotionStickScale(0.6));
  });
});

describe('VrLocomotionStickControls', () => {
  it('feeds a unit direction and an analog speed to the body', () => {
    const controls = new VrLocomotionStickControls();
    controls.set(0, 1, false, false);
    expect(playerMovementReadAxes(controls)).toEqual({ forward: 1, right: 0 });
    expect(playerMovementResolveSpeed(controls)).toBeCloseTo(VR_LOCOMOTION_WALK_SPEED_METERS_PER_SECOND);
    controls.set(0.3, 0.4, true, true);
    const axes = playerMovementReadAxes(controls);
    expect(Math.hypot(axes.forward, axes.right)).toBeCloseTo(1);
    expect(playerMovementResolveSpeed(controls)).toBeLessThan(VR_LOCOMOTION_RUN_SPEED_METERS_PER_SECOND);
    expect(controls.jumpHeldRead()).toBe(true);
  });

  it('stands still inside the dead zone and after clear', () => {
    const controls = new VrLocomotionStickControls();
    controls.set(0.05, 0.05, true, false);
    expect(playerMovementResolveSpeed(controls)).toBe(0);
    expect(playerMovementReadAxes(controls)).toEqual({ forward: 0, right: 0 });
    controls.set(1, 0, false, true);
    controls.clear();
    expect(playerMovementResolveSpeed(controls)).toBe(0);
    expect(controls.jumpHeldRead()).toBe(false);
  });
});
