import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { playerGravityFits } from '@/player/gravity/player_gravity_field.js';
import { PLAYER_STANCE_HANG_BELOW_TOP_METERS } from '@/player/stance/player_stance_constants.js';
import type { PlayerGravityTestBox } from '../gravity/player_gravity_test_utils.js';
import {
  PLAYER_GRAVITY_TEST_FLOOR,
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

  it('shimmies along the edge and around its outside corner', () => {
    const rig = hangingRig();
    playerGravityTestRun(rig, ['KeyD'], 30);
    expect(rig.body.getFeetPosition().x).toBeLessThan(-0.6);
    playerGravityTestRun(rig, ['KeyD'], 220);
    expect(rig.stance.getKind()).toBe('hang');
    expect(rig.stance.getWallNormal().x).toBeCloseTo(-1, 3);
    expect(rig.body.getFeetPosition().x).toBeCloseTo(-4.39, 2);
    expect(rig.body.getFeetPosition().z).toBeGreaterThan(2.5);
    expect(rig.body.getFeetPosition().y).toBeCloseTo(3.4 - PLAYER_STANCE_HANG_BELOW_TOP_METERS, 2);
  });

  it('turns an inside corner where a wall blocks the edge', () => {
    const rig = hangingRig([INSIDE_CORNER]);
    playerGravityTestRun(rig, ['KeyD'], 200);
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
