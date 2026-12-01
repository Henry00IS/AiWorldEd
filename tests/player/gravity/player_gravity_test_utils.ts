import * as THREE from 'three';
import type { ManagerInput } from '@/input/manager_input.js';
import { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import { PlayerGravityControl } from '@/player/gravity/player_gravity_control.js';
import type { PlayerGravityGear } from '@/player/gravity/player_gravity_gear.js';
import { PlayerLookState } from '@/player/look/player_look_state.js';
import { PlayerBodyState } from '@/player/movement/player_body_state.js';
import { PlayerStanceControl } from '@/player/stance/player_stance_control.js';

/** A box of a test level: size, center and a turn about the x axis in radians. */
export type PlayerGravityTestBox = readonly [size: readonly number[], center: readonly number[], turnX?: number];

/** Body with gear and stance in a test level. */
export interface PlayerGravityTestRig {
  body: PlayerBodyState;
  look: PlayerLookState;
  world: PlayerCollisionWorld;
  gravity: PlayerGravityControl;
  stance: PlayerStanceControl;
}

/**
 * Builds a stub input manager.
 *
 * @param downKeys Held key codes ('Shift' holds run).
 * @returns Stub manager.
 */
export function playerGravityTestInput(downKeys: readonly string[]): ManagerInput {
  const keySet = new Set(downKeys);
  return {
    isKeyDown: (code: string) => keySet.has(code),
    isPhysicalKeyDown: (code: string) => keySet.has(code),
    isShiftDown: () => keySet.has('Shift'),
  } as unknown as ManagerInput;
}

/**
 * Builds a collision world from boxes.
 *
 * @param boxes Boxes of the level.
 * @returns Active collision world.
 */
export function playerGravityTestWorld(boxes: readonly PlayerGravityTestBox[]): PlayerCollisionWorld {
  const root = new THREE.Group();
  for (const [size, center, turnX] of boxes) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]));
    mesh.position.set(center[0] ?? 0, center[1] ?? 0, center[2] ?? 0);
    mesh.rotation.x = turnX ?? 0;
    mesh.updateMatrixWorld(true);
    root.add(mesh);
  }
  const world = new PlayerCollisionWorld();
  world.activate();
  world.setWorldRoot(root);
  return world;
}

/**
 * Creates a body wearing gear, with ledge grabbing, standing in a level.
 *
 * @param boxes Boxes of the level.
 * @param feet Feet position.
 * @param gear Gear worn.
 * @returns Rig.
 */
export function playerGravityTestRig(
  boxes: readonly PlayerGravityTestBox[],
  feet: THREE.Vector3,
  gear: PlayerGravityGear,
): PlayerGravityTestRig {
  const world = playerGravityTestWorld(boxes);
  const body = new PlayerBodyState();
  const gravity = new PlayerGravityControl();
  const stance = new PlayerStanceControl();
  gravity.setGear(gear);
  stance.setCanClimb(gear === 'climb');
  body.setGravity(gravity);
  body.setStance(stance);
  body.resetAt(feet, world);
  return { body, look: new PlayerLookState(0, 0), world, gravity, stance };
}

/**
 * Steps a rig at 60 steps per second with keys held.
 *
 * @param rig Rig.
 * @param keys Held keys.
 * @param steps Step count.
 * @param watch Called after every step.
 */
export function playerGravityTestRun(
  rig: PlayerGravityTestRig,
  keys: readonly string[],
  steps: number,
  watch?: (rig: PlayerGravityTestRig) => void,
): void {
  const input = playerGravityTestInput(keys);
  for (let step = 0; step < steps; step++) {
    rig.body.update(input, rig.look, rig.world, 1 / 60);
    watch?.(rig);
  }
}

/** A floor at y 0. */
export const PLAYER_GRAVITY_TEST_FLOOR: PlayerGravityTestBox = [
  [30, 1, 30],
  [0, -0.5, 0],
];

/** A room: floor at y 0, a wall facing -z at z 3 and a ceiling at y 4. */
export const PLAYER_GRAVITY_TEST_ROOM: readonly PlayerGravityTestBox[] = [
  PLAYER_GRAVITY_TEST_FLOOR,
  [
    [20, 10, 1],
    [0, 4, 3.5],
  ],
  [
    [20, 1, 20],
    [0, 4.5, 0],
  ],
];
