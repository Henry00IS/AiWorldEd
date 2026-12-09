import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  createPlayerGravityHeading,
  playerGravityHeadingReach,
  playerGravityHeadingScore,
} from '@/player/gravity/player_gravity_heading.js';
import { PLAYER_GRAVITY_FIELD_RANGE_METERS } from '@/player/gravity/player_gravity_constants.js';

const AHEAD = new THREE.Vector3(0, 0, 1);
const BEHIND = new THREE.Vector3(0, 0, -1);

describe('playerGravityHeading', () => {
  it('ranks by distance alone without a heading', () => {
    expect(playerGravityHeadingScore(null, AHEAD, 1.2)).toBe(1.2);
  });

  it('prefers a surface flown toward and looked at over a nearer one left behind', () => {
    const heading = createPlayerGravityHeading();
    heading.velocity.set(0, 0, 6);
    const ahead = playerGravityHeadingScore(heading, AHEAD, 2.5);
    const behind = playerGravityHeadingScore(heading, BEHIND, 0.6);
    expect(ahead).toBeLessThan(behind);
    heading.look.copy(BEHIND);
    expect(playerGravityHeadingScore(heading, AHEAD, 2.5)).toBeGreaterThan(ahead);
  });

  it('reaches farther toward where the body flies, never less than the range', () => {
    const heading = createPlayerGravityHeading();
    heading.velocity.set(0, 0, 6);
    expect(playerGravityHeadingReach(heading, AHEAD)).toBeGreaterThan(PLAYER_GRAVITY_FIELD_RANGE_METERS);
    expect(playerGravityHeadingReach(heading, BEHIND)).toBe(PLAYER_GRAVITY_FIELD_RANGE_METERS);
  });
});
