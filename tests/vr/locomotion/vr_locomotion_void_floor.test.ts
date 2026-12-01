import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import { VrLocomotionBody } from '@/vr/locomotion/vr_locomotion_body.js';
import { VR_LOCOMOTION_VOID_FLOOR_Y } from '@/vr/locomotion/vr_locomotion_constants.js';
import { VrRig } from '@/vr/rig/vr_rig.js';

describe('VrLocomotionBody void floor', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('stands on the grid plane in an empty level instead of falling forever', () => {
    const world = new PlayerCollisionWorld();
    world.activate();
    world.setWorldRoot(new THREE.Group());
    const body = new VrLocomotionBody();
    const rig = new VrRig();
    body.placeAt(new THREE.Vector3(0, 3, 0), 0, world);
    for (let frame = 0; frame < 180; frame++) body.update(rig, world, 1 / 90);
    expect(body.getFeetPosition().y).toBeCloseTo(VR_LOCOMOTION_VOID_FLOOR_Y);
    body.controls.set(0, 1, false, false);
    for (let frame = 0; frame < 90; frame++) body.update(rig, world, 1 / 90);
    expect(body.getFeetPosition().y).toBeCloseTo(VR_LOCOMOTION_VOID_FLOOR_Y);
    expect(body.getFeetPosition().distanceTo(new THREE.Vector3(0, 0, 0))).toBeGreaterThan(1);
  });
});
