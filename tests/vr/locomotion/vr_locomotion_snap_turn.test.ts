import { describe, expect, it } from 'vitest';
import { VrLocomotionSnapTurn } from '@/vr/locomotion/vr_locomotion_snap_turn.js';

describe('VrLocomotionSnapTurn', () => {
  it('turns 45 degrees once per flick, right is negative yaw', () => {
    const turn = new VrLocomotionSnapTurn();
    expect(turn.update(0.9, false)).toBeCloseTo(-Math.PI / 4);
    expect(turn.update(1, false)).toBe(0);
    expect(turn.update(0.5, false)).toBe(0);
    expect(turn.update(0.1, false)).toBe(0);
    expect(turn.update(-0.9, false)).toBeCloseTo(Math.PI / 4);
  });

  it('ignores small pushes and blocked sticks', () => {
    const turn = new VrLocomotionSnapTurn();
    expect(turn.update(0.6, false)).toBe(0);
    expect(turn.update(0.95, true)).toBe(0);
    expect(turn.update(0.95, false)).toBeCloseTo(-Math.PI / 4);
  });

  it('waits for the stick to center after disarm', () => {
    const turn = new VrLocomotionSnapTurn();
    turn.disarm();
    expect(turn.update(1, false)).toBe(0);
    turn.update(0, false);
    expect(turn.update(1, false)).not.toBe(0);
  });
});
