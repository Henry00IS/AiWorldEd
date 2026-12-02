import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { VrHandSlot } from '@/vr/input/vr_hand_slot.js';
import { VrHandSlots } from '@/vr/input/vr_hand_slots.js';

/**
 * Builds a slot bound to a fake input source.
 *
 * @param handedness Hand.
 * @returns Slot.
 */
function slotBound(handedness: 'left' | 'right'): VrHandSlot {
  const spaces = { ray: new THREE.Group(), grip: new THREE.Group(), hand: new THREE.Group() };
  const slot = new VrHandSlot(handedness, spaces);
  slot.bind({ handedness } as XRInputSource, spaces);
  return slot;
}

describe('VrHandSlots.sourcesPrune', () => {
  it('unbinds hands whose input source the session dropped while the headset was inactive', () => {
    const slots = new VrHandSlots(slotBound('left'), slotBound('right'));
    const right = slots.get('right').source;
    expect(slots.sourcesPrune(right ? [right] : [])).toBe(1);
    expect(slots.get('left').source).toBeNull();
    expect(slots.get('right').source).toBe(right);
    expect(slots.sourcesPrune(right ? [right] : [])).toBe(0);
  });
});
