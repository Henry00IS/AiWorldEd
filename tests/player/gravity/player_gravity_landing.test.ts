import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { playerGravityLandingSeconds, playerGravityRightingRate } from '@/player/gravity/player_gravity_landing.js';
import {
  PLAYER_GRAVITY_RIGHTING_LEAD,
  PLAYER_GRAVITY_RIGHTING_MAX_RADIANS_PER_SECOND,
  PLAYER_GRAVITY_RIGHTING_MIN_RADIANS_PER_SECOND,
} from '@/player/gravity/player_gravity_constants.js';
import { PLAYER_GRAVITY_TEST_FLOOR, playerGravityTestWorld } from './player_gravity_test_utils.js';

describe('playerGravityLandingSeconds', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('predicts the time a fall from rest takes', () => {
    const world = playerGravityTestWorld([PLAYER_GRAVITY_TEST_FLOOR]);
    const seconds = playerGravityLandingSeconds(
      world,
      new THREE.Vector3(0, 4, 0),
      new THREE.Vector3(),
      new THREE.Vector3(0, -16, 0),
    );
    expect(seconds ?? 0).toBeCloseTo(Math.sqrt((2 * 4) / 16), 1);
  });

  it('reports no landing when nothing is below within the look-ahead', () => {
    const world = playerGravityTestWorld([PLAYER_GRAVITY_TEST_FLOOR]);
    const seconds = playerGravityLandingSeconds(
      world,
      new THREE.Vector3(0, 4, 0),
      new THREE.Vector3(0, 30, 0),
      new THREE.Vector3(0, -16, 0),
    );
    expect(seconds).toBeNull();
  });
});

describe('playerGravityRightingRate', () => {
  it('finishes the turn early in the fall, within calm and quick limits', () => {
    expect(playerGravityRightingRate(Math.PI / 2, 1)).toBeCloseTo(Math.PI / 2 / PLAYER_GRAVITY_RIGHTING_LEAD, 5);
    expect(playerGravityRightingRate(Math.PI, 0.01)).toBe(PLAYER_GRAVITY_RIGHTING_MAX_RADIANS_PER_SECOND);
    expect(playerGravityRightingRate(0.01, 1)).toBe(PLAYER_GRAVITY_RIGHTING_MIN_RADIANS_PER_SECOND);
    expect(playerGravityRightingRate(1, null)).toBe(PLAYER_GRAVITY_RIGHTING_MIN_RADIANS_PER_SECOND);
  });
});
