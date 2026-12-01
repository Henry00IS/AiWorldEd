import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import {
  createPlayerStanceLedge,
  playerStanceLedgeFind,
  playerStanceLedgeHangFeet,
  playerStanceLedgeStand,
} from '@/player/stance/player_stance_ledge.js';
import { PLAYER_STANCE_HANG_BELOW_TOP_METERS } from '@/player/stance/player_stance_constants.js';
import { PLAYER_GRAVITY_TEST_FLOOR, playerGravityTestWorld } from '../gravity/player_gravity_test_utils.js';

const TOWARD = new THREE.Vector3(0, 0, 1);

describe('playerStanceLedgeFind', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('finds the edge of a block in front and where to hang and stand', () => {
    const world = playerGravityTestWorld([
      PLAYER_GRAVITY_TEST_FLOOR,
      [
        [8, 3, 4],
        [0, 1.5, 4],
      ],
    ]);
    const ledge = createPlayerStanceLedge();
    expect(playerStanceLedgeFind(world, new THREE.Vector3(0, 1.2, 1.6), TOWARD, 1.2, 2.2, ledge)).toBe(true);
    expect(ledge.top.y).toBeCloseTo(3, 5);
    expect(ledge.normal.z).toBeCloseTo(-1, 5);
    expect(playerStanceLedgeHangFeet(ledge, new THREE.Vector3()).y).toBeCloseTo(
      3 - PLAYER_STANCE_HANG_BELOW_TOP_METERS,
      5,
    );
    expect(playerStanceLedgeStand(ledge, new THREE.Vector3()).z).toBeGreaterThan(2.3);
  });

  it('ignores a wall that goes on above the reach', () => {
    const world = playerGravityTestWorld([
      PLAYER_GRAVITY_TEST_FLOOR,
      [
        [8, 8, 4],
        [0, 4, 4],
      ],
    ]);
    expect(
      playerStanceLedgeFind(world, new THREE.Vector3(0, 1.2, 1.6), TOWARD, 1.2, 2.2, createPlayerStanceLedge()),
    ).toBe(false);
  });

  it('ignores a ledge without room to stand on it', () => {
    const world = playerGravityTestWorld([
      PLAYER_GRAVITY_TEST_FLOOR,
      [
        [8, 3, 4],
        [0, 1.5, 4],
      ],
      [
        [8, 1, 4],
        [0, 4, 4.5],
      ],
    ]);
    expect(
      playerStanceLedgeFind(world, new THREE.Vector3(0, 1.2, 1.6), TOWARD, 1.2, 2.2, createPlayerStanceLedge()),
    ).toBe(false);
  });

  it('ignores a ledge outside the height range', () => {
    const world = playerGravityTestWorld([
      PLAYER_GRAVITY_TEST_FLOOR,
      [
        [8, 3, 4],
        [0, 1.5, 4],
      ],
    ]);
    expect(
      playerStanceLedgeFind(world, new THREE.Vector3(0, 0, 1.6), TOWARD, 1.2, 2.2, createPlayerStanceLedge()),
    ).toBe(false);
  });
  it('finds the edge of a thin lip above the chest (a bridge)', () => {
    const world = playerGravityTestWorld([
      PLAYER_GRAVITY_TEST_FLOOR,
      [
        [8, 0.25, 4],
        [0, 2.775, 4],
      ],
    ]);
    const ledge = createPlayerStanceLedge();
    expect(playerStanceLedgeFind(world, new THREE.Vector3(0, 1.05, 1.6), TOWARD, 1.2, 2.2, ledge)).toBe(true);
    expect(ledge.top.y).toBeCloseTo(2.9, 5);
    expect(ledge.wall.z).toBeCloseTo(2, 5);
  });
});
