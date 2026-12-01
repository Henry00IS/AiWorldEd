import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { playerGravityFits } from '@/player/gravity/player_gravity_field.js';
import { PLAYER_STANCE_HANG_BELOW_TOP_METERS } from '@/player/stance/player_stance_constants.js';
import type { PlayerGravityTestBox, PlayerGravityTestShape } from '../gravity/player_gravity_test_utils.js';
import {
  PLAYER_GRAVITY_TEST_FLOOR,
  playerGravityTestBrush,
  playerGravityTestRig,
  playerGravityTestRun,
} from '../gravity/player_gravity_test_utils.js';

const LEDGE: readonly PlayerGravityTestBox[] = [
  PLAYER_GRAVITY_TEST_FLOOR,
  [
    [8, 3.4, 4],
    [0, 1.7, 4],
  ],
];
const BRIDGE: readonly PlayerGravityTestBox[] = [
  PLAYER_GRAVITY_TEST_FLOOR,
  [
    [8, 0.25, 4],
    [0, 2.775, 4],
  ],
];
const INSIDE_CORNER: PlayerGravityTestBox = [
  [1, 3.4, 6],
  [-3.5, 1.7, 1],
];
const STEP_BELOW_EDGE: PlayerGravityTestBox = [
  [3, 1.7, 1],
  [-3, 0.85, 1.5],
];
const WALL_ON_BAR: readonly PlayerGravityTestBox[] = [
  PLAYER_GRAVITY_TEST_FLOOR,
  [
    [6, 1, 1],
    [0, 0.5, 3.5],
  ],
  [
    [6, 3, 0.5],
    [0, 1.5, 3.5],
  ],
];
const WALL: readonly PlayerGravityTestBox[] = [
  PLAYER_GRAVITY_TEST_FLOOR,
  [
    [8, 4, 1],
    [0, 2, 3.5],
  ],
];

/**
 * Builds a brush of Henry's archway from its editor corners, scale and
 * position, turned so its climbed wall faces -z at z 0 above a floor at y 0
 * (editor (x, y, z) goes to (20 - z, y - 2, x + 15)).
 *
 * @param corners Unit corners as x, y, z triples (24 numbers).
 * @param scale Brush scale.
 * @param position Brush position.
 * @returns Brush mesh.
 */
function archwayBrush(corners: readonly number[], scale: readonly number[], position: readonly number[]): THREE.Mesh {
  const placed = corners.map((value, index) => value * (scale[index % 3] ?? 1) + (position[index % 3] ?? 0));
  const turned = placed.map((_, index) => {
    const corner = index - (index % 3);
    const [x, y, z] = [placed[corner] ?? 0, placed[corner + 1] ?? 0, placed[corner + 2] ?? 0];
    return [20 - z, y - 2, x + 15][index % 3] ?? 0;
  });
  return playerGravityTestBrush(turned);
}

/** Henry's archway: a slanted rail sticking out of the top of a 90 degree wall. */
const ARCHWAY: readonly PlayerGravityTestShape[] = [
  PLAYER_GRAVITY_TEST_FLOOR,
  archwayBrush(
    [
      -0.5, 7.25, 0.5, -0.5, -0.25, -0.5, 0.5, -0.5, -0.5, 0.5, 7, 0.5, -0.5, 8, 0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5,
      0.5, 8, 0.5,
    ],
    [0.5, 1, 16],
    [-15.25, 5.75, 20],
  ),
  archwayBrush(
    [
      -0.5, -10.5, 0.5, -0.5, -10.5, -1.6, 0.5, -10.5, -1.6, 0.5, -10.5, 0.5, -0.5, 0.5, 0.5, -0.5, -9.5, -1.6, 0.5,
      -9.5, -1.6, 0.5, 0.5, 0.5,
    ],
    [5, 1, 10],
    [-12.5, 12.5, 23],
  ),
];

/** How a body went around a corner: its largest yaw and feet jumps per step. */
interface CornerTurn {
  turn: number;
  jump: number;
  clipped: boolean;
}

/**
 * Shimmies to the right and watches how smoothly the body moves and turns.
 *
 * @param rig Hanging rig.
 * @param steps Step count.
 * @returns Largest yaw change and feet move in one step, and whether it
 *   clipped.
 */
function shimmyWatched(rig: ReturnType<typeof playerGravityTestRig>, steps: number): CornerTurn {
  const seen: CornerTurn = { turn: 0, jump: 0, clipped: false };
  let yaw = rig.body.getFacingYawRadians();
  const feet = rig.body.getFeetPosition().clone();
  playerGravityTestRun(rig, ['KeyD'], steps, (moving) => {
    const now = moving.body.getFacingYawRadians();
    seen.turn = Math.max(seen.turn, Math.abs(Math.atan2(Math.sin(now - yaw), Math.cos(now - yaw))));
    seen.jump = Math.max(seen.jump, feet.distanceTo(moving.body.getFeetPosition()));
    seen.clipped ||= !playerGravityFits(moving.world, moving.body.getFeetPosition(), THREE.Object3D.DEFAULT_UP);
    yaw = now;
    feet.copy(moving.body.getFeetPosition());
  });
  return seen;
}

/**
 * Builds a body that jumped at the ledge and hangs from it.
 *
 * @param extra More boxes around the ledge.
 * @returns Rig hanging from the ledge.
 */
function hangingRig(extra: readonly PlayerGravityTestBox[] = []): ReturnType<typeof playerGravityTestRig> {
  const rig = playerGravityTestRig([...LEDGE, ...extra], new THREE.Vector3(0, 0, 0.8), 'none');
  playerGravityTestRun(rig, ['Space', 'KeyW'], 3);
  playerGravityTestRun(rig, ['KeyW'], 30);
  playerGravityTestRun(rig, [], 20);
  return rig;
}

describe('PlayerStanceControl', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('grabs a ledge while jumping into its wall and hangs below the edge', () => {
    const rig = hangingRig();
    expect(rig.stance.getKind()).toBe('hang');
    expect(rig.body.getFeetPosition().y).toBeCloseTo(3.4 - PLAYER_STANCE_HANG_BELOW_TOP_METERS, 2);
    expect(rig.body.getFeetPosition().z).toBeCloseTo(2 - 0.39, 2);
    expect(rig.body.getIsHolding()).toBe(true);
  });

  it('grabs a ledge only while falling onto it', () => {
    const rig = playerGravityTestRig(LEDGE, new THREE.Vector3(0, 0, 0.8), 'none');
    let apex = 0;
    let grabbedAt: number | null = null;
    playerGravityTestRun(rig, ['Space', 'KeyW'], 3);
    playerGravityTestRun(rig, ['KeyW'], 40, (moving) => {
      const height = moving.body.getFeetPosition().y;
      if (grabbedAt === null && moving.stance.getKind() !== 'none') grabbedAt = height;
      if (grabbedAt === null) apex = Math.max(apex, height);
    });
    expect(grabbedAt ?? apex).toBeLessThan(apex);
  });

  it('lands on a ledge jumped above instead of grabbing it on the way up', () => {
    const low: PlayerGravityTestBox = [
      [8, 1.45, 4],
      [0, 0.725, 4],
    ];
    const rig = playerGravityTestRig([PLAYER_GRAVITY_TEST_FLOOR, low], new THREE.Vector3(0, 0, 0.8), 'none');
    let hung = false;
    playerGravityTestRun(rig, ['Space', 'KeyW'], 3);
    playerGravityTestRun(rig, ['KeyW'], 60, (moving) => {
      hung ||= moving.stance.getKind() === 'hang';
    });
    expect(hung).toBe(false);
    expect(rig.body.getFeetPosition().y).toBeCloseTo(1.45, 1);
  });

  it('shimmies along the edge and swings smoothly around its outside corner', () => {
    const rig = hangingRig();
    playerGravityTestRun(rig, ['KeyD'], 30);
    expect(rig.body.getFeetPosition().x).toBeLessThan(-0.6);
    const seen = shimmyWatched(rig, 220);
    expect(seen.clipped).toBe(false);
    expect(seen.turn).toBeLessThan(0.15);
    expect(seen.jump).toBeLessThan(0.07);
    expect(rig.stance.getKind()).toBe('hang');
    expect(rig.stance.getWallNormal().x).toBeCloseTo(-1, 3);
    expect(rig.body.getFeetPosition().x).toBeCloseTo(-4.39, 2);
    expect(rig.body.getFeetPosition().z).toBeGreaterThan(2.5);
    expect(rig.body.getFeetPosition().y).toBeCloseTo(3.4 - PLAYER_STANCE_HANG_BELOW_TOP_METERS, 2);
  });

  it('turns smoothly into an inside corner where a wall blocks the edge', () => {
    const rig = hangingRig([INSIDE_CORNER]);
    const seen = shimmyWatched(rig, 200);
    expect(seen.clipped).toBe(false);
    expect(seen.turn).toBeLessThan(0.15);
    expect(seen.jump).toBeLessThan(0.07);
    expect(rig.stance.getKind()).toBe('hang');
    expect(rig.stance.getWallNormal().x).toBeCloseTo(1, 3);
    expect(rig.body.getFeetPosition().x).toBeCloseTo(-2.61, 2);
    expect(playerGravityFits(rig.world, rig.body.getFeetPosition(), THREE.Object3D.DEFAULT_UP)).toBe(true);
  });

  it('lets go when the hanging feet touch the ground below the edge', () => {
    const rig = hangingRig([STEP_BELOW_EDGE]);
    let sank = false;
    playerGravityTestRun(rig, ['KeyD'], 120, (moving) => {
      sank ||= moving.stance.getKind() === 'hang' && moving.body.getFeetPosition().x < -1.6;
    });
    expect(sank).toBe(false);
    expect(rig.stance.getKind()).toBe('none');
  });

  it('pulls up onto the top when moving toward the wall again', () => {
    const rig = hangingRig();
    playerGravityTestRun(rig, ['KeyW'], 5);
    expect(rig.stance.getKind()).toBe('pull');
    playerGravityTestRun(rig, ['KeyW'], 40);
    expect(rig.stance.getKind()).toBe('none');
    expect(rig.body.getFeetPosition().y).toBeCloseTo(3.4, 1);
    expect(rig.body.getIsGrounded()).toBe(true);
  });

  it('lets go when moving away from the wall', () => {
    const rig = hangingRig();
    playerGravityTestRun(rig, ['KeyS'], 2);
    expect(rig.stance.getKind()).toBe('none');
    playerGravityTestRun(rig, [], 60);
    expect(rig.body.getFeetPosition().y).toBeCloseTo(0, 1);
    expect(rig.stance.getKind()).toBe('none');
  });

  it('climbs over a low ledge at once', () => {
    const rig = playerGravityTestRig(
      [
        PLAYER_GRAVITY_TEST_FLOOR,
        [
          [8, 1, 4],
          [0, 0.5, 4],
        ],
      ],
      new THREE.Vector3(0, 0, 0.8),
      'none',
    );
    let pulled = false;
    playerGravityTestRun(rig, ['Space', 'KeyW'], 3);
    playerGravityTestRun(rig, ['KeyW'], 60, (moving) => {
      pulled ||= moving.stance.getKind() === 'pull';
    });
    expect(pulled || rig.body.getFeetPosition().y > 0.9).toBe(true);
    expect(rig.body.getFeetPosition().y).toBeCloseTo(1, 1);
  });

  it('climbs a wall with the climbing kit and pulls up at its top from the ledge hanging height', () => {
    const rig = playerGravityTestRig(WALL, new THREE.Vector3(0, 0, 1.5), 'climb');
    playerGravityTestRun(rig, ['KeyW'], 40);
    expect(rig.stance.getKind()).toBe('climb');
    let previous = 'climb';
    let pulledFrom: number | null = null;
    let stoodAt: number | null = null;
    playerGravityTestRun(rig, ['KeyW'], 120, (moving) => {
      const kind = moving.stance.getKind();
      if (previous === 'climb' && kind === 'pull') pulledFrom = moving.body.getFeetPosition().y;
      if (previous === 'pull' && kind === 'none') stoodAt = moving.body.getFeetPosition().y;
      previous = kind;
    });
    expect(Math.abs((pulledFrom ?? 0) - (4 - PLAYER_STANCE_HANG_BELOW_TOP_METERS))).toBeLessThan(0.04);
    expect(stoodAt ?? 0).toBeCloseTo(4, 1);
  });

  it('never climbs where the body does not fit (a wall standing on a wider bar)', () => {
    const rig = playerGravityTestRig(WALL_ON_BAR, new THREE.Vector3(0, 0, 1.5), 'climb');
    let stuck = false;
    playerGravityTestRun(rig, ['KeyW'], 150, (moving) => {
      const inside = !playerGravityFits(moving.world, moving.body.getFeetPosition(), moving.body.getUp());
      stuck ||= moving.stance.getKind() === 'climb' && inside;
    });
    expect(stuck).toBe(false);
    expect(rig.stance.getKind()).not.toBe('climb');
  });

  it('climbs under an overhang without the head going into it, reaches out for its edge and climbs over', () => {
    const rig = playerGravityTestRig(ARCHWAY, new THREE.Vector3(0, 0, -0.8), 'climb');
    const kinds = new Set<string>();
    let clipped = false;
    let over = false;
    /**
     * Notes the stance and whether the body is inside the level.
     *
     * @param moving Rig after a step.
     */
    const watch = (moving: typeof rig): void => {
      kinds.add(moving.stance.getKind());
      const feet = moving.body.getFeetPosition();
      clipped ||= !playerGravityFits(moving.world, feet, moving.body.getUp());
      over ||= moving.body.getIsGrounded() && feet.y > 7 && feet.z > 2;
    };
    playerGravityTestRun(rig, ['KeyW'], 220, watch);
    expect(rig.stance.getKind()).toBe('hang');
    playerGravityTestRun(rig, [], 20, watch);
    playerGravityTestRun(rig, ['KeyW'], 120, watch);
    expect([...kinds]).toEqual(expect.arrayContaining(['climb', 'hang', 'pull']));
    expect(clipped).toBe(false);
    expect(over).toBe(true);
  });

  it('leans with a wall that is not upright', () => {
    const slanted: PlayerGravityTestBox = [[8, 8, 1], [0, 3, 3.6], THREE.MathUtils.degToRad(15)];
    const rig = playerGravityTestRig([PLAYER_GRAVITY_TEST_FLOOR, slanted], new THREE.Vector3(0, 0, 1.5), 'climb');
    playerGravityTestRun(rig, ['KeyW'], 90);
    expect(rig.stance.getKind()).toBe('climb');
    expect(rig.body.getUp().z).toBeCloseTo(Math.sin(THREE.MathUtils.degToRad(15)), 2);
    expect(rig.look.frame.getUp().z).toBeGreaterThan(0.2);
  });

  it('climbs down onto the floor and stands upright', () => {
    const rig = playerGravityTestRig(WALL, new THREE.Vector3(0, 0, 1.5), 'climb');
    playerGravityTestRun(rig, ['KeyW'], 60);
    expect(rig.stance.getKind()).toBe('climb');
    playerGravityTestRun(rig, ['KeyS'], 90);
    expect(rig.stance.getKind()).toBe('none');
    expect(rig.body.getIsGrounded()).toBe(true);
    expect(rig.body.getUp().y).toBeCloseTo(1, 5);
  });

  it('jumps off a climbed wall', () => {
    const rig = playerGravityTestRig(WALL, new THREE.Vector3(0, 0, 1.5), 'climb');
    playerGravityTestRun(rig, ['KeyW'], 60);
    playerGravityTestRun(rig, ['Space'], 1);
    expect(rig.stance.getKind()).toBe('none');
    playerGravityTestRun(rig, [], 10);
    expect(rig.body.getFeetPosition().z).toBeLessThan(2.5);
  });

  it('does not climb without the climbing kit', () => {
    const rig = playerGravityTestRig(WALL, new THREE.Vector3(0, 0, 1.5), 'none');
    playerGravityTestRun(rig, ['KeyW'], 60);
    expect(rig.stance.getKind()).toBe('none');
    expect(rig.body.getFeetPosition().y).toBeCloseTo(0, 1);
  });
  it('hangs from a thin bridge edge even with the climbing kit, arms straight below it', () => {
    const rig = playerGravityTestRig(BRIDGE, new THREE.Vector3(0, 0, 0.8), 'climb');
    playerGravityTestRun(rig, ['Space', 'KeyW'], 3);
    playerGravityTestRun(rig, ['KeyW'], 30);
    playerGravityTestRun(rig, [], 20);
    expect(rig.stance.getKind()).toBe('hang');
    expect(rig.body.getFeetPosition().y).toBeCloseTo(2.9 - PLAYER_STANCE_HANG_BELOW_TOP_METERS, 2);
  });
  it('does not cling to a thin lip it cannot climb onto with the climbing kit (it is no wall to climb)', () => {
    const lip: PlayerGravityTestBox[] = [
      PLAYER_GRAVITY_TEST_FLOOR,
      [
        [8, 0.25, 4],
        [0, 2.475, 4],
      ],
      [
        [8, 3, 4],
        [0, 5.1, 4],
      ],
    ];
    const rig = playerGravityTestRig(lip, new THREE.Vector3(0, 0, 0.8), 'climb');
    playerGravityTestRun(rig, ['Space', 'KeyW'], 3);
    let clung = false;
    playerGravityTestRun(rig, ['KeyW'], 90, (moving) => {
      clung ||= moving.stance.getKind() === 'climb';
    });
    expect(clung).toBe(false);
    expect(rig.body.getFeetPosition().y).toBeCloseTo(0, 1);
  });
});
