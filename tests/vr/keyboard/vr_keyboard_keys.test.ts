import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { playerKeyboardIsWhite, playerKeyboardKeyLocal } from '@/player/keyboard/player_keyboard_model.js';
import { PLAYER_KEYBOARD_KEY_COUNT } from '@/player/keyboard/player_keyboard_constants.js';
import {
  VR_KEYBOARD_BLACK_TOP,
  VR_KEYBOARD_WHITE_TOP,
  VR_KEYBOARD_STRIKE_FULL_SPEED,
  VR_KEYBOARD_STRIKE_SOFT_SPEED,
  vrKeyboardKeyAt,
  vrKeyboardStrikeVelocity,
  vrKeyboardTipPresses,
  type VrKeyboardKeyHit,
} from '@/vr/keyboard/vr_keyboard_keys.js';

describe('vrKeyboardKeyAt', () => {
  it('finds every key at its own model position', () => {
    const hit: VrKeyboardKeyHit = { key: -1, top: 0 };
    for (let index = 0; index < PLAYER_KEYBOARD_KEY_COUNT; index++) {
      const local = playerKeyboardKeyLocal(index, new THREE.Vector3());
      local.z = playerKeyboardIsWhite(index) ? -0.05 : 0.03;
      expect(vrKeyboardKeyAt(local, hit)).toBe(true);
      expect(hit.key).toBe(index);
      expect(hit.top).toBe(playerKeyboardIsWhite(index) ? VR_KEYBOARD_WHITE_TOP : VR_KEYBOARD_BLACK_TOP);
    }
  });

  it('plays the white key in front of a black key and nothing off the keys', () => {
    const hit: VrKeyboardKeyHit = { key: -1, top: 0 };
    const black = playerKeyboardKeyLocal(1, new THREE.Vector3());
    expect(vrKeyboardKeyAt(new THREE.Vector3(black.x, 1, -0.05), hit)).toBe(true);
    expect(playerKeyboardIsWhite(hit.key)).toBe(true);
    expect(vrKeyboardKeyAt(new THREE.Vector3(0, 1, -0.2), hit)).toBe(false);
    expect(vrKeyboardKeyAt(new THREE.Vector3(5, 1, 0), hit)).toBe(false);
  });
});

describe('vrKeyboardTipPresses', () => {
  it('presses after sinking in and lets go only once lifted', () => {
    expect(vrKeyboardTipPresses(1.0, 1.0, false)).toBe(false);
    expect(vrKeyboardTipPresses(0.996, 1.0, false)).toBe(true);
    expect(vrKeyboardTipPresses(0.999, 1.0, true)).toBe(true);
    expect(vrKeyboardTipPresses(1.001, 1.0, true)).toBe(false);
    expect(vrKeyboardTipPresses(0.9, 1.0, true)).toBe(false);
  });
});

describe('vrKeyboardStrikeVelocity', () => {
  it('maps fingertip speed into a key onto strike strength, clamped, and plays full when the speed is unknown', () => {
    expect(vrKeyboardStrikeVelocity(0)).toBe(0);
    expect(vrKeyboardStrikeVelocity(VR_KEYBOARD_STRIKE_SOFT_SPEED)).toBe(0);
    expect(vrKeyboardStrikeVelocity((VR_KEYBOARD_STRIKE_SOFT_SPEED + VR_KEYBOARD_STRIKE_FULL_SPEED) / 2)).toBeCloseTo(
      0.5,
    );
    expect(vrKeyboardStrikeVelocity(5)).toBe(1);
    expect(vrKeyboardStrikeVelocity(Number.NaN)).toBe(1);
  });
});
