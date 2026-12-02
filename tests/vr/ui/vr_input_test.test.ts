import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { VrHandSlot } from '@/vr/input/vr_hand_slot.js';
import { vrInputValuesIdle } from '@/vr/input/vr_input_hand.js';
import { VR_INPUT_DOMINANT_KEY, VrInputSettings } from '@/vr/input/vr_input_settings.js';
import { vrInputTestLines } from '@/vr/ui/vr_input_test.js';

/**
 * Builds a memory storage.
 *
 * @returns Storage.
 */
function storageBuild(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  } as unknown as Storage;
}

describe('Input Test readout and input settings', () => {
  it('lists a hand with its source, values and held buttons', () => {
    const settings = new VrInputSettings(null);
    const spaces = { ray: new THREE.Group(), grip: new THREE.Group(), hand: new THREE.Group() };
    const slot = new VrHandSlot('left', spaces);
    expect(vrInputTestLines(slot, null, settings)).toEqual(['Left (off hand): not connected']);
    slot.simulate(true);
    slot.simulateValues({ ...vrInputValuesIdle(), trigger: 0.75, triggerTouched: true, primaryPressed: true });
    slot.sampleFromSource();
    const lines = vrInputTestLines(slot, null, settings);
    expect(lines[0]).toBe('Left (off hand): simulator');
    expect(lines[1]).toMatch(/^ {2}trigger 0\.75 \(touched\) · grip 0\.00 \(press 0\.55, release 0\.35\)$/);
    expect(lines[3]).toBe('  held: Trigger, A');
  });

  it('keeps the dominant hand and the gesture switch across reloads', () => {
    const storage = storageBuild();
    const settings = new VrInputSettings(storage);
    expect(settings.getDominant()).toBe('right');
    expect(settings.isControllerGesturesOn()).toBe(false);
    settings.dominantSet('left');
    settings.controllerGesturesSet(true);
    expect(storage.getItem(VR_INPUT_DOMINANT_KEY)).toBe('left');
    const again = new VrInputSettings(storage);
    expect(again.getDominant()).toBe('left');
    expect(again.isControllerGesturesOn()).toBe(true);
  });
});
