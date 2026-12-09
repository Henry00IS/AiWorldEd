import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PlayerCameraPoseApplier } from '@/player/camera/player_camera_pose.js';
import { PlayerLookState } from '@/player/look/player_look_state.js';
import { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import {
  PLAYER_CAMERA_COLLISION_RADIUS_METERS,
  PLAYER_CAMERA_FLOOR_SKIN_METERS,
  PLAYER_CAMERA_SHOULDER_SIDE_METERS,
  PLAYER_EYE_HEIGHT_METERS,
  PLAYER_PITCH_LIMIT_RADIANS,
  PLAYER_THIRD_PERSON_DISTANCE_MIN,
} from '@/player/player_constants.js';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';

/** Up of a body standing on a floor. */
const UP = THREE.Object3D.DEFAULT_UP;

/**
 * Builds a large floor box whose top surface sits at y = 0.
 *
 * @returns Floor mesh ready for collision.
 */
function createFloorMesh(): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(40, 1, 40));
  mesh.position.set(0, -0.5, 0);
  mesh.updateMatrixWorld(true);
  return mesh;
}

/**
 * Builds a collision world containing only the given root group.
 *
 * @param root Scene root for collision candidates.
 * @returns Configured collision world.
 */
function createWorldWithRoot(root: THREE.Object3D): PlayerCollisionWorld {
  const world = new PlayerCollisionWorld();
  world.activate();
  world.setWorldRoot(root);
  return world;
}

describe('PlayerCameraPoseApplier', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('places the camera at eye height in first-person mode', () => {
    const applier = new PlayerCameraPoseApplier();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    const look = new PlayerLookState(0, 0);
    const world = new PlayerCollisionWorld();
    world.activate();
    const feet = new THREE.Vector3(1, 0, 2);
    applier.apply(camera, feet, UP, look, 'first_person', world);
    expect(camera.position.x).toBeCloseTo(1);
    expect(camera.position.y).toBeCloseTo(PLAYER_EYE_HEIGHT_METERS);
    expect(camera.position.z).toBeCloseTo(2);
  });

  it('keeps the eye out of the level while the view up still eases after the body up', () => {
    const block = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 2));
    block.position.set(0, 2.2, 0);
    block.updateMatrixWorld(true);
    const root = new THREE.Group();
    root.add(block);
    const applier = new PlayerCameraPoseApplier();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    applier.apply(
      camera,
      new THREE.Vector3(),
      new THREE.Vector3(0, 0, -1),
      new PlayerLookState(0, 0),
      'first_person',
      createWorldWithRoot(root),
    );
    expect(camera.position.y).toBeLessThan(1.2 - PLAYER_CAMERA_COLLISION_RADIUS_METERS + 1e-3);
    expect(camera.position.z).toBeLessThan(0);
  });

  it('places the camera behind the player in third-person mode', () => {
    const applier = new PlayerCameraPoseApplier();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    const look = new PlayerLookState(0, 0);
    const world = new PlayerCollisionWorld();
    world.activate();
    const feet = new THREE.Vector3(0, 0, 0);
    applier.apply(camera, feet, UP, look, 'third_person', world);
    expect(camera.position.z).toBeLessThan(0);
    expect(camera.position.distanceTo(new THREE.Vector3(0, PLAYER_EYE_HEIGHT_METERS, 0))).toBeGreaterThan(
      PLAYER_THIRD_PERSON_DISTANCE_MIN * 0.5,
    );
  });

  it('zooms third-person distance with the mouse wheel', () => {
    const applier = new PlayerCameraPoseApplier();
    const before = applier.getThirdPersonDistance();
    applier.applyWheelZoom(100);
    expect(applier.getThirdPersonDistance()).toBeGreaterThan(before);
    applier.applyWheelZoom(-100);
    expect(applier.getThirdPersonDistance()).toBeLessThan(applier.getThirdPersonDistance() + 1);
  });

  it('snaps the third-person camera onto nearby floor when the orbit dips through it', () => {
    const root = new THREE.Group();
    const platform = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 2));
    platform.position.set(0, -0.5, 0);
    platform.updateMatrixWorld(true);
    root.add(platform);
    const world = createWorldWithRoot(root);
    const applier = new PlayerCameraPoseApplier();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    const look = new PlayerLookState(0, PLAYER_PITCH_LIMIT_RADIANS * 0.85);
    const feet = new THREE.Vector3(0, 0, 0);
    applier.apply(camera, feet, UP, look, 'third_person', world);
    expect(camera.position.y).toBeGreaterThanOrEqual(PLAYER_CAMERA_FLOOR_SKIN_METERS - 1e-4);
  });

  it('does not pull a high third-person camera down to a distant floor', () => {
    const root = new THREE.Group();
    root.add(createFloorMesh());
    const world = createWorldWithRoot(root);
    const applier = new PlayerCameraPoseApplier();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    const look = new PlayerLookState(0, PLAYER_PITCH_LIMIT_RADIANS * 0.7);
    const feet = new THREE.Vector3(0, 12, 0);
    applier.apply(camera, feet, UP, look, 'third_person', world);
    expect(camera.position.y).toBeGreaterThan(8);
  });

  it('keeps the third-person camera in front of a wall behind the player', () => {
    const root = new THREE.Group();
    root.add(createFloorMesh());
    const wall = new THREE.Mesh(new THREE.BoxGeometry(10, 6, 0.2));
    wall.position.set(0, 3, -1.1);
    wall.updateMatrixWorld(true);
    root.add(wall);
    const world = createWorldWithRoot(root);
    const applier = new PlayerCameraPoseApplier();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    applier.apply(camera, new THREE.Vector3(0, 0, 0), UP, new PlayerLookState(0, 0), 'third_person', world);
    expect(camera.position.z).toBeGreaterThan(-1 + PLAYER_CAMERA_COLLISION_RADIUS_METERS - 0.01);
    expect(camera.position.z).toBeLessThan(0);
  });

  it('eases the camera back out after the wall disappears', () => {
    const root = new THREE.Group();
    root.add(createFloorMesh());
    const wall = new THREE.Mesh(new THREE.BoxGeometry(10, 6, 0.2));
    wall.position.set(0, 3, -1.1);
    wall.updateMatrixWorld(true);
    root.add(wall);
    const world = createWorldWithRoot(root);
    const applier = new PlayerCameraPoseApplier();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    const look = new PlayerLookState(0, 0);
    const feet = new THREE.Vector3(0, 0, 0);
    applier.apply(camera, feet, UP, look, 'third_person', world);
    const blockedDistance = applier.getSmoothedDistance();
    root.remove(wall);
    world.invalidateMeshCache();
    applier.apply(camera, feet, UP, look, 'third_person', world);
    const firstFrameDistance = applier.getSmoothedDistance();
    expect(firstFrameDistance).toBeGreaterThan(blockedDistance);
    expect(firstFrameDistance).toBeLessThan(applier.getThirdPersonDistance());
    for (let frame = 0; frame < 240; frame++) {
      applier.apply(camera, feet, UP, look, 'third_person', world);
    }
    expect(applier.getSmoothedDistance()).toBeCloseTo(applier.getThirdPersonDistance(), 2);
  });

  it('moves over the right shoulder while asked (still looking along the look) and quickly back', () => {
    const applier = new PlayerCameraPoseApplier();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    const look = new PlayerLookState(0, 0);
    const world = new PlayerCollisionWorld();
    world.activate();
    const feet = new THREE.Vector3();
    applier.apply(camera, feet, UP, look, 'third_person', world, 1 / 60);
    const centered = camera.position.clone();
    for (let frame = 0; frame < 18; frame++) applier.apply(camera, feet, UP, look, 'third_person', world, 1 / 60, true);
    const right = look
      .copyLookForwardTo(new THREE.Vector3())
      .cross(new THREE.Vector3(0, 1, 0))
      .normalize();
    const side = camera.position.clone().sub(centered).dot(right);
    expect(side).toBeGreaterThan(PLAYER_CAMERA_SHOULDER_SIDE_METERS * 0.95);
    expect(
      camera.getWorldDirection(new THREE.Vector3()).angleTo(look.copyLookForwardTo(new THREE.Vector3())),
    ).toBeLessThan(1e-6);
    for (let frame = 0; frame < 18; frame++)
      applier.apply(camera, feet, UP, look, 'third_person', world, 1 / 60, false);
    expect(camera.position.distanceTo(centered)).toBeLessThan(0.05 * PLAYER_CAMERA_SHOULDER_SIDE_METERS + 0.01);
  });

  it('keeps the shoulder offset out of a wall beside the player', () => {
    const root = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(1, 6, 20));
    const look = new PlayerLookState(0, 0);
    const right = look
      .copyLookForwardTo(new THREE.Vector3())
      .cross(new THREE.Vector3(0, 1, 0))
      .normalize();
    wall.position.copy(right).multiplyScalar(0.9);
    root.add(wall);
    root.updateMatrixWorld(true);
    const world = createWorldWithRoot(root);
    const applier = new PlayerCameraPoseApplier();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    for (let frame = 0; frame < 60; frame++)
      applier.apply(camera, new THREE.Vector3(), UP, look, 'third_person', world, 1 / 60, true);
    const wallFace = 0.4;
    expect(camera.position.dot(right) + PLAYER_CAMERA_COLLISION_RADIUS_METERS).toBeLessThan(wallFace);
  });
});
