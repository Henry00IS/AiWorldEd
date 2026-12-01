import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import {
  PLAYER_GRAVITY_TEST_FLOOR,
  PLAYER_GRAVITY_TEST_ROOM,
  playerGravityTestRig,
  playerGravityTestRun,
} from './player_gravity_test_utils.js';

describe('PlayerGravityControl', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('walks from the floor up the wall and onto the ceiling', () => {
    const rig = playerGravityTestRig(PLAYER_GRAVITY_TEST_ROOM, new THREE.Vector3(0, 0, 0), 'boots');
    playerGravityTestRun(rig, ['KeyW'], 55);
    expect(rig.body.getUp().z).toBeLessThan(-0.99);
    expect(rig.body.getFeetPosition().z).toBeCloseTo(3, 1);
    expect(rig.body.getFeetPosition().y).toBeGreaterThan(1);
    playerGravityTestRun(rig, ['KeyW'], 45);
    expect(rig.body.getUp().y).toBeLessThan(-0.99);
    expect(rig.body.getFeetPosition().y).toBeCloseTo(4, 1);
    expect(rig.body.getIsGrounded()).toBe(true);
    expect(rig.look.frame.getUp().y).toBeLessThan(-0.95);
  });

  it('walks up the side of a low block too, then over onto its top', () => {
    const rig = playerGravityTestRig(
      [
        PLAYER_GRAVITY_TEST_FLOOR,
        [
          [4, 0.5, 8],
          [0, 0.25, 6],
        ],
      ],
      new THREE.Vector3(0, 0, 0),
      'boots',
    );
    let side = false;
    playerGravityTestRun(rig, ['KeyW'], 80, (moving) => (side ||= moving.body.getUp().z < -0.99));
    expect(side).toBe(true);
    expect(rig.body.getUp().y).toBeGreaterThan(0.99);
    expect(rig.body.getFeetPosition().y).toBeCloseTo(0.5, 1);
    expect(rig.body.getFeetPosition().z).toBeGreaterThan(2.2);
  });

  it('falls onto the wall it jumps toward', () => {
    const rig = playerGravityTestRig(PLAYER_GRAVITY_TEST_ROOM, new THREE.Vector3(0, 0, 1.2), 'boots');
    playerGravityTestRun(rig, ['Space', 'KeyW'], 3);
    playerGravityTestRun(rig, ['KeyW'], 30);
    expect(rig.body.getUp().z).toBeLessThan(-0.99);
    expect(rig.body.getIsGrounded()).toBe(true);
  });

  it('wraps around the outer edge of a block', () => {
    const rig = playerGravityTestRig(
      [
        [
          [4, 4, 4],
          [0, 2, 0],
        ],
      ],
      new THREE.Vector3(0, 4, 0),
      'boots',
    );
    playerGravityTestRun(rig, ['KeyW'], 60);
    expect(rig.body.getUp().z).toBeGreaterThan(0.99);
    expect(rig.body.getFeetPosition().z).toBeCloseTo(2, 1);
    expect(rig.body.getIsGrounded()).toBe(true);
  });

  it('keeps flying around a floating block (an orbit)', () => {
    const rig = playerGravityTestRig(
      [
        [
          [4, 4, 4],
          [0, 0, 0],
        ],
      ],
      new THREE.Vector3(0, 6.9, 0),
      'boots',
    );
    rig.body.setVelocity(new THREE.Vector3(0, 0, 10.5));
    let landed = false;
    let lowest = Infinity;
    playerGravityTestRun(rig, ['KeyW', 'Shift'], 260, (moving) => {
      landed ||= moving.body.getIsGrounded();
      lowest = Math.min(lowest, moving.body.getFeetPosition().y);
    });
    expect(landed).toBe(false);
    expect(lowest).toBeLessThan(-6);
    expect(rig.body.getFeetPosition().y).toBeGreaterThan(6);
  });

  it('turns upright before landing after the boots come off on the ceiling', () => {
    const rig = playerGravityTestRig(PLAYER_GRAVITY_TEST_ROOM, new THREE.Vector3(0, 0, 0), 'boots');
    playerGravityTestRun(rig, ['KeyW'], 100);
    playerGravityTestRun(rig, [], 20);
    rig.gravity.setGear('none');
    let landingTilt: number | null = null;
    playerGravityTestRun(rig, [], 90, (moving) => {
      if (landingTilt !== null || !moving.body.getIsGrounded()) return;
      landingTilt = moving.look.frame.getUp().angleTo(THREE.Object3D.DEFAULT_UP);
    });
    expect(landingTilt).not.toBeNull();
    expect(landingTilt ?? 1).toBeLessThan(0.02);
    expect(rig.body.getUp().y).toBeCloseTo(1, 5);
    expect(rig.body.getFeetPosition().y).toBeCloseTo(0, 1);
  });

  it('walks into walls like a plain body without the boots', () => {
    const rig = playerGravityTestRig(PLAYER_GRAVITY_TEST_ROOM, new THREE.Vector3(0, 0, 0), 'none');
    playerGravityTestRun(rig, ['KeyW'], 90);
    expect(rig.body.getUp().y).toBe(1);
    expect(rig.body.getFeetPosition().y).toBeCloseTo(0, 1);
    expect(rig.body.getIsWallPushing()).toBe(true);
  });
});
