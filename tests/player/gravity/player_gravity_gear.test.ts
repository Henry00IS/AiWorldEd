import { describe, expect, it } from 'vitest';
import {
  PLAYER_GRAVITY_GEAR_DEFAULT,
  PLAYER_GRAVITY_GEAR_LABELS,
  playerGravityGearNext,
} from '@/player/gravity/player_gravity_gear.js';

describe('playerGravityGearNext', () => {
  it('starts with the boots and cycles boots, climbing kit, no gear', () => {
    expect(PLAYER_GRAVITY_GEAR_DEFAULT).toBe('boots');
    expect(playerGravityGearNext('boots')).toBe('climb');
    expect(playerGravityGearNext('climb')).toBe('none');
    expect(playerGravityGearNext('none')).toBe('boots');
  });

  it('names every gear in Title Case', () => {
    expect(Object.values(PLAYER_GRAVITY_GEAR_LABELS)).toEqual(['Gravity Boots', 'Wall Climbing Kit', 'No Gear']);
  });
});
