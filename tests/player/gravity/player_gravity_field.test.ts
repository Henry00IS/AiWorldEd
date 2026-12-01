import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { PlayerGravityField } from '@/player/gravity/player_gravity_field.js';
import { PLAYER_GRAVITY_TEST_ROOM, playerGravityTestWorld } from './player_gravity_test_utils.js';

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
    field.sample(world, new THREE.Vector3(0, 1.3, 1.5), UP);
    expect(field.sample(world, new THREE.Vector3(0, 1.5, 1.6), UP)?.up.y).toBeCloseTo(1, 5);
    expect(field.sample(world, new THREE.Vector3(0, 2, 2.2), UP)?.up.z).toBeCloseTo(-1, 5);
  });

  it('finds nothing beyond its range', () => {
    const world = playerGravityTestWorld([]);
    expect(new PlayerGravityField().sample(world, new THREE.Vector3(0, 30, 0), UP)).toBeNull();
  });
});
