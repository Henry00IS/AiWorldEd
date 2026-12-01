import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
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
 * @returns Rig hanging from the ledge.
 */
function hangingRig(): ReturnType<typeof playerGravityTestRig> {
  const rig = playerGravityTestRig(LEDGE, new THREE.Vector3(0, 0, 0.8), 'none');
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

  it('shimmies along the edge and stops before its end', () => {
    const rig = hangingRig();
    playerGravityTestRun(rig, ['KeyD'], 30);
    expect(rig.body.getFeetPosition().x).toBeLessThan(-0.6);
    playerGravityTestRun(rig, ['KeyD'], 200);
    expect(rig.stance.getKind()).toBe('hang');
    expect(rig.body.getFeetPosition().x).toBeGreaterThan(-3.75);
    expect(rig.body.getFeetPosition().y).toBeCloseTo(3.4 - PLAYER_STANCE_HANG_BELOW_TOP_METERS, 2);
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

  it('climbs a wall with the climbing kit and pulls up at its top', () => {
    const rig = playerGravityTestRig(WALL, new THREE.Vector3(0, 0, 1.5), 'climb');
    playerGravityTestRun(rig, ['KeyW'], 40);
    expect(rig.stance.getKind()).toBe('climb');
    let previous = 'climb';
    let stoodAt: number | null = null;
    playerGravityTestRun(rig, ['KeyW'], 120, (moving) => {
      const kind = moving.stance.getKind();
      if (previous === 'pull' && kind === 'none') stoodAt = moving.body.getFeetPosition().y;
      previous = kind;
    });
    expect(stoodAt ?? 0).toBeCloseTo(4, 1);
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
