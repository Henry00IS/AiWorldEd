import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { PlayerGravityField, playerGravityFits } from '@/player/gravity/player_gravity_field.js';
import {
  PLAYER_GRAVITY_TEST_FLOOR,
  PLAYER_GRAVITY_TEST_ROOM,
  playerGravityTestStairs,
  playerGravityTestWorld,
} from './player_gravity_test_utils.js';

const UP = new THREE.Vector3(0, 1, 0);

describe('PlayerGravityField', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('pulls toward the nearest surface', () => {
    const world = playerGravityTestWorld(PLAYER_GRAVITY_TEST_ROOM);
    const field = new PlayerGravityField();
    const nearFloor = field.sample(world, new THREE.Vector3(0, 0.5, 0), UP);
    expect(nearFloor?.up.y).toBeCloseTo(1, 5);
    field.forget();
    const nearWall = field.sample(world, new THREE.Vector3(0, 2, 2.4), UP);
    expect(nearWall?.up.z).toBeCloseTo(-1, 5);
    expect(nearWall?.distance).toBeCloseTo(0.6, 5);
  });

  it('keeps the surface pulling until another is clearly nearer', () => {
    const world = playerGravityTestWorld(PLAYER_GRAVITY_TEST_ROOM);
    const field = new PlayerGravityField();
    field.sample(world, new THREE.Vector3(0, 1, 1.6), UP);
    expect(field.sample(world, new THREE.Vector3(0, 1, 1.9), UP)?.up.y).toBeCloseTo(1, 5);
    expect(field.sample(world, new THREE.Vector3(0, 1, 2.4), UP)?.up.z).toBeCloseTo(-1, 5);
  });

  it('finds nothing beyond its short range, but keeps a surface it holds a little farther', () => {
    const world = playerGravityTestWorld([PLAYER_GRAVITY_TEST_FLOOR]);
    const field = new PlayerGravityField();
    expect(field.sample(world, new THREE.Vector3(0, 1.5, 0), UP)).toBeNull();
    expect(field.sample(world, new THREE.Vector3(0, 1.3, 0), UP)?.up.y).toBeCloseTo(1, 5);
    expect(field.sample(world, new THREE.Vector3(0, 2.3, 0), UP)?.up.y).toBeCloseTo(1, 5);
    expect(field.sample(world, new THREE.Vector3(0, 2.5, 0), UP)).toBeNull();
    expect(field.sample(world, new THREE.Vector3(0, 2.3, 0), UP)).toBeNull();
  });

  it('pulls nothing toward a stair riser, and a stair nose never tips the body', () => {
    const world = playerGravityTestWorld(playerGravityTestStairs(0.3));
    const field = new PlayerGravityField();
    expect(field.sample(world, new THREE.Vector3(0, 0.36, 1.22), UP)).toBeNull();
    for (const z of [1.3, 1.35, 1.4, 1.45]) {
      field.forget();
      expect(field.sample(world, new THREE.Vector3(0, 1.15, z), UP)?.up.y ?? 1).toBeCloseTo(1, 5);
    }
  });

  it('tells whether the player fits standing on a surface', () => {
    const world = playerGravityTestWorld(PLAYER_GRAVITY_TEST_ROOM);
    expect(playerGravityFits(world, new THREE.Vector3(0, 0, 0), UP)).toBe(true);
    expect(playerGravityFits(world, new THREE.Vector3(0, 0, 2.8), UP)).toBe(false);
    expect(playerGravityFits(world, new THREE.Vector3(0, 0.2, 3), new THREE.Vector3(0, 0, -1))).toBe(false);
    expect(playerGravityFits(world, new THREE.Vector3(0, 2, 3), new THREE.Vector3(0, 0, -1))).toBe(true);
  });
});
