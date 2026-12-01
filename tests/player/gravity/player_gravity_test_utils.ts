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

/**
 * Steps a rig at 60 steps per second with keys held until a condition holds.
 *
 * @param rig Rig.
 * @param keys Held keys.
 * @param steps Most steps.
 * @param done Checked after every step.
 */
export function playerGravityTestRunUntil(
  rig: PlayerGravityTestRig,
  keys: readonly string[],
  steps: number,
  done: (rig: PlayerGravityTestRig) => boolean,
): void {
  const input = playerGravityTestInput(keys);
  for (let step = 0; step < steps && !done(rig); step++) rig.body.update(input, rig.look, rig.world, 1 / 60);
}

/**
 * Builds a ring of slabs around the x axis, a round little planet seen from the
 * side.
 *
 * @param sides Slab count.
 * @param radius Distance from the axis to the middle of each slab's face.
 * @returns Boxes of the ring.
 */
export function playerGravityTestRing(sides: number, radius: number): PlayerGravityTestBox[] {
  const thickness = 0.5;
  const width = 2 * radius * Math.tan(Math.PI / sides) + 0.02;
  return Array.from({ length: sides }, (_, side) => {
    const turn = (side * 2 * Math.PI) / sides;
    const middle = radius - thickness / 2;
    return [[8, thickness, width], [0, middle * Math.cos(turn), middle * Math.sin(turn)], turn] as const;
  });
}

/**
 * Builds a flight of stairs rising along +z from z 1, standing on the floor.
 *
 * @param rise Height of each step.
 * @returns Boxes of the floor and the steps.
 */
export function playerGravityTestStairs(rise: number): PlayerGravityTestBox[] {
  const depth = 0.3;
  const steps = Array.from({ length: 10 }, (_, step): PlayerGravityTestBox => {
    const height = (step + 1) * rise;
    return [
      [4, height, depth],
      [0, height / 2, 1 + depth * (step + 0.5)],
    ];
  });
  return [PLAYER_GRAVITY_TEST_FLOOR, ...steps];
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
