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

/**
 * A shape of a test level: a box, or a mesh such as a deformed brush (or a
 * group of them, such as a CSG model).
 */
export type PlayerGravityTestShape = PlayerGravityTestBox | THREE.Object3D;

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
 * Builds a collision world from boxes and meshes.
 *
 * @param boxes Shapes of the level.
 * @returns Active collision world.
 */
export function playerGravityTestWorld(boxes: readonly PlayerGravityTestShape[]): PlayerCollisionWorld {
  const root = new THREE.Group();
  for (const shape of boxes) {
    if (shape instanceof THREE.Object3D) {
      root.add(shape);
      continue;
    }
    const [size, center, turnX] = shape;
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
  boxes: readonly PlayerGravityTestShape[],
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
 * Steps a rig with keys held.
 *
 * @param rig Rig.
 * @param keys Held keys.
 * @param steps Step count.
 * @param watch Called after every step.
 * @param stepSeconds Step length (a sixtieth of a second unless a faster
 *   display is played).
 */
export function playerGravityTestRun(
  rig: PlayerGravityTestRig,
  keys: readonly string[],
  steps: number,
  watch?: (rig: PlayerGravityTestRig) => void,
  stepSeconds = 1 / 60,
): void {
  const input = playerGravityTestInput(keys);
  for (let step = 0; step < steps; step++) {
    rig.body.update(input, rig.look, rig.world, stepSeconds);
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

/**
 * Builds a deformed box brush from its eight corners, in the editor's corner
 * order: bottom (-x +z), (-x -z), (+x -z), (+x +z), then top in the same
 * order.
 *
 * @param corners Corners as x, y, z triples (24 numbers), in level space.
 * @returns Brush mesh.
 */
export function playerGravityTestBrush(corners: readonly number[]): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const position = geometry.getAttribute('position');
  for (let index = 0; index < position.count; index++) {
    const top = position.getY(index) > 0 ? 4 : 0;
    const right = position.getX(index) > 0;
    const front = position.getZ(index) > 0;
    const corner = top + (right ? (front ? 3 : 2) : front ? 0 : 1);
    position.setXYZ(index, corners[corner * 3] ?? 0, corners[corner * 3 + 1] ?? 0, corners[corner * 3 + 2] ?? 0);
  }
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry);
  mesh.updateMatrixWorld(true);
  return mesh;
}

/**
 * Builds an upright prism standing on y 0 from a level outline.
 *
 * @param outline Outline corners as x, z pairs (a simple polygon).
 * @param height Height of the prism.
 * @returns Prism mesh.
 */
export function playerGravityTestPrism(outline: readonly (readonly [number, number])[], height: number): THREE.Mesh {
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry);
  mesh.updateMatrixWorld(true);
  return mesh;
}
