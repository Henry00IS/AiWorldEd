import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PlayerBodyState } from '@/player/movement/player_body_state.js';
import { PlayerLookState } from '@/player/look/player_look_state.js';
import { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { VrLocomotionStickControls } from '@/vr/locomotion/vr_locomotion_stick_controls.js';

/**
 * Builds an active collision world with a floor and a wall at z = 2.
 *
 * @returns World.
 */
function worldWithWall(): PlayerCollisionWorld {
  const root = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.BoxGeometry(20, 1, 20));
  floor.position.set(0, -0.5, 0);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(20, 4, 0.5));
  wall.position.set(0, 2, 2.25);
  root.add(floor, wall);
  root.updateMatrixWorld(true);
  const world = new PlayerCollisionWorld();
  world.activate();
  world.setWorldRoot(root);
  return world;
}

describe('PlayerBodyState with movement controls', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('walks with a thumbstick instead of the keyboard', () => {
    const world = worldWithWall();
    const body = new PlayerBodyState();
    body.resetAt(new THREE.Vector3(0, 0, -3), world);
    const controls = new VrLocomotionStickControls();
    controls.set(0, 1, false, false);
    const look = new PlayerLookState(0, 0);
    for (let step = 0; step < 30; step++) body.update(controls, look, world, 1 / 60);
    expect(body.getFeetPosition().z).toBeGreaterThan(-2.8);
  });

  it('moves with the room-scale displacement and stops at walls', () => {
    const world = worldWithWall();
    const body = new PlayerBodyState();
    body.resetAt(new THREE.Vector3(0, 0, 0), world);
    const controls = new VrLocomotionStickControls();
    const look = new PlayerLookState(0, 0);
    body.update(controls, look, world, 1 / 60);
    const startX = body.getFeetPosition().x;
    body.displaceHorizontally(new THREE.Vector3(0.4, 0, 0));
    body.update(controls, look, world, 1 / 60);
    expect(body.getFeetPosition().x).toBeCloseTo(startX + 0.4, 1);
    for (let step = 0; step < 10; step++) {
      body.displaceHorizontally(new THREE.Vector3(0, 0, 0.5));
      body.update(controls, look, world, 1 / 60);
    }
    expect(body.getFeetPosition().z).toBeLessThan(2);
  });
});
