import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { PlayerGrapple } from '@/player/grapple/player_grapple.js';
import { PlayerGrappleSound } from '@/player/grapple/player_grapple_sound.js';
import type { PlayerBodyPull } from '@/player/movement/player_body_state.js';
import { playerGravityFits } from '@/player/gravity/player_gravity_field.js';
import { PLAYER_EYE_HEIGHT_METERS } from '@/player/player_constants.js';
import { SolidModel } from '@/solid/model/solid_model.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import {
  PLAYER_GRAVITY_TEST_FLOOR,
  PLAYER_GRAVITY_TEST_ROOM,
  playerGravityTestRig,
  playerGravityTestRing,
  playerGravityTestRun,
  playerGravityTestRunUntil,
  playerGravityTestStairs,
  type PlayerGravityTestBox,
  type PlayerGravityTestRig,
} from './player_gravity_test_utils.js';

/**
 * A pull that holds the body still in the air, like a grapple beam at its
 * anchor.
 */
const HOVER: PlayerBodyPull = {
  pull: (_feet, velocity) => {
    velocity.set(0, 0, 0);
    return true;
  },
  arrival: () => null,
  latch: () => undefined,
  letGo: () => undefined,
};

/**
 * Hooks a grapple beam from the rig's eye onto a spot and holds it.
 *
 * @param rig Rig.
 * @param spot Spot aimed at.
 * @returns The grapple, hooked.
 */
function grappleTo(rig: PlayerGravityTestRig, spot: THREE.Vector3): PlayerGrapple {
  const layer = { helperAdd: () => undefined, helperRemove: () => undefined };
  const grapple = new PlayerGrapple(rig.world, rig.look, layer, () => undefined, new PlayerGrappleSound(() => null));
  rig.body.setPull(grapple);
  const eye = rig.body.getFeetPosition().clone().addScaledVector(rig.body.getUp(), 1.6);
  grapple.press(eye, spot.clone().sub(eye).normalize(), 10);
  return grapple;
}

/**
 * Builds Henry's hole with a bridge as the CSG model makes it: a block
 * (Brush.5B2), a hole carved into its top (Brush.1D3) and a 0.5 m thick bridge
 * added in the hole against its wall at z 31 (Brush.E37).
 *
 * @returns Model root.
 */
function holeWithBridge(): THREE.Object3D {
  const model = new SolidModel('Hole');
  const brushes: [SolidOperation, number[], number[]][] = [
    [SolidOperation.Additive, [-107.375, -7.5, 21], [49.25, 15, 42]],
    [SolidOperation.Subtractive, [-108.375, -5, 19.5], [47.25, 10, 23]],
    [SolidOperation.Additive, [-96, -0.25, 29], [4, 0.5, 4]],
  ];
  for (const [operation, position, scale] of brushes) {
    const mesh = model.addBoxBrush(1, operation, null, false).mesh;
    mesh?.position.fromArray(position);
    mesh?.scale.fromArray(scale);
  }
  model.rebuild();
  model.root.updateMatrixWorld(true);
  return model.root;
}

/** What a body did going around the bridge. */
interface BridgeWatch {
  clipped: boolean;
  turn: number;
  ups: THREE.Vector3[];
}

/**
 * Records one step around the bridge: whether the body or the camera eye (along
 * the smoothed look up) went into the level, and the body's largest turn.
 *
 * @param rig Rig.
 * @param seen Record updated.
 */
function bridgeWatch(rig: PlayerGravityTestRig, seen: BridgeWatch): void {
  const [feet, up] = [rig.body.getFeetPosition(), rig.body.getUp()];
  const eye = feet.clone().addScaledVector(up, PLAYER_EYE_HEIGHT_METERS);
  const camera = feet.clone().addScaledVector(rig.look.frame.getUp(), PLAYER_EYE_HEIGHT_METERS).sub(eye);
  const gap = camera.length();
  const hidden = gap > 1e-4 && rig.world.castSphere(eye, camera.normalize(), 0.05, gap) !== null;
  seen.clipped ||= hidden || !playerGravityFits(rig.world, feet, up);
  seen.turn = Math.max(seen.turn, seen.ups.at(-1)?.angleTo(up) ?? 0);
  seen.ups.push(up.clone());
}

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
    let onWall = false;
    playerGravityTestRun(rig, ['Space', 'KeyW'], 3);
    playerGravityTestRun(rig, ['KeyW'], 30, (moving) => {
      onWall ||= moving.body.getIsGrounded() && moving.body.getUp().z < -0.99;
    });
    expect(onWall).toBe(true);
  });

  it('jumps off a ledge toward a higher platform without tipping onto the wall below', () => {
    const ledge: PlayerGravityTestBox = [
      [6, 2, 6],
      [0, 1, -3],
    ];
    const higher: PlayerGravityTestBox = [
      [6, 3.5, 6],
      [0, 1.75, 6],
    ];
    const rig = playerGravityTestRig(
      [PLAYER_GRAVITY_TEST_FLOOR, ledge, higher],
      new THREE.Vector3(0, 2, -1.5),
      'boots',
    );
    playerGravityTestRunUntil(rig, ['KeyW', 'Shift'], 200, (moving) => moving.body.getFeetPosition().z > -0.3);
    let toward = 0;
    playerGravityTestRun(rig, ['KeyW', 'Shift', 'Space'], 2);
    playerGravityTestRun(rig, ['KeyW', 'Shift'], 60, (moving) => {
      if (moving.body.getFeetPosition().z < 3) toward = Math.max(toward, moving.look.frame.getUp().z);
    });
    expect(toward).toBeLessThan(0.02);
  });

  it('lands on the wall it jumps at while looking at it, not back on the floor', () => {
    const rig = playerGravityTestRig(PLAYER_GRAVITY_TEST_ROOM, new THREE.Vector3(0, 0, 0.2), 'boots');
    let onWall = false;
    let upsideDown = false;
    playerGravityTestRun(rig, ['Space', 'KeyW'], 3);
    playerGravityTestRun(rig, ['KeyW'], 40, (moving) => {
      onWall ||= moving.body.getIsGrounded() && moving.body.getUp().z < -0.99;
      upsideDown ||= moving.body.getUp().y < -0.1 && !onWall;
    });
    expect(onWall).toBe(true);
    expect(upsideDown).toBe(false);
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

  it('keeps flying low around a round little planet (an orbit)', () => {
    const rig = playerGravityTestRig(playerGravityTestRing(16, 5.8), new THREE.Vector3(0, 6.8, 0), 'boots');
    rig.body.setVelocity(new THREE.Vector3(0, 0, 10.5));
    let landed = false;
    let farthest = 0;
    let lowest = Infinity;
    playerGravityTestRun(rig, ['KeyW', 'Shift'], 600, (moving) => {
      const feet = moving.body.getFeetPosition();
      landed ||= moving.body.getIsGrounded();
      farthest = Math.max(farthest, Math.hypot(feet.y, feet.z));
      lowest = Math.min(lowest, feet.y);
    });
    expect(landed).toBe(false);
    expect(lowest).toBeLessThan(-6);
    expect(farthest).toBeLessThan(8);
  });

  it('lets the grapple beam alone pull the body while it pulls', () => {
    const rig = playerGravityTestRig(PLAYER_GRAVITY_TEST_ROOM, new THREE.Vector3(0, 1.5, 2.4), 'boots');
    rig.body.setPull(HOVER);
    playerGravityTestRun(rig, [], 1);
    const [held, up] = [rig.body.getFeetPosition().clone(), rig.body.getUp().clone()];
    playerGravityTestRun(rig, [], 29);
    expect(rig.body.getUp().angleTo(up)).toBeLessThan(1e-6);
    expect(rig.body.getFeetPosition().distanceTo(held)).toBeLessThan(1e-5);
    rig.body.setPull(null);
    playerGravityTestRun(rig, [], 30);
    expect(rig.body.getUp().z).toBeLessThan(-0.99);
  });

  it.each([
    ['ceiling', new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 4, 1), new THREE.Vector3(0, -1, 0)],
    ['wall', new THREE.Vector3(0, 0, -4), new THREE.Vector3(0, 2.5, 3), new THREE.Vector3(0, 0, -1)],
  ] as const)('latches onto the %s the grapple beam pulled it to', (_name, feet, spot, normal) => {
    const rig = playerGravityTestRig(PLAYER_GRAVITY_TEST_ROOM, feet, 'boots');
    const grapple = grappleTo(rig, spot);
    expect(grapple.getAnchor()).not.toBeNull();
    let tilt = 0;
    let previous = rig.body.getUp().clone();
    playerGravityTestRunUntil(rig, [], 240, (moving) => {
      tilt = Math.max(tilt, moving.body.getUp().angleTo(previous));
      previous = moving.body.getUp().clone();
      return grapple.getAnchor() === null;
    });
    expect(grapple.getAnchor()).toBeNull();
    expect(tilt).toBeLessThan(0.15);
    expect(rig.body.getUp().angleTo(normal)).toBeLessThan(0.01);
    expect(rig.body.getFeetPosition().distanceTo(spot)).toBeLessThan(1);
    playerGravityTestRun(rig, [], 60);
    expect(rig.body.getIsGrounded()).toBe(true);
    expect(rig.body.getUp().angleTo(normal)).toBeLessThan(0.01);
    expect(rig.body.getFeetPosition().distanceTo(spot)).toBeLessThan(1);
  });

  it('keeps its frame upside down all through a grapple flight from the ceiling, turning only on arrival', () => {
    const rig = playerGravityTestRig(PLAYER_GRAVITY_TEST_ROOM, new THREE.Vector3(0, 0, 0), 'boots');
    playerGravityTestRun(rig, ['KeyW'], 100);
    expect(rig.body.getUp().y).toBeLessThan(-0.99);
    const start = rig.body.getUp().clone();
    const spot = new THREE.Vector3(0, 0, -12);
    const grapple = grappleTo(rig, spot);
    let [flying, drift] = [0, 0];
    playerGravityTestRunUntil(rig, [], 400, (moving) => {
      if (moving.body.getIsPulled() && moving.body.getPullArrival() === null)
        [flying, drift] = [flying + 1, Math.max(drift, moving.body.getUp().angleTo(start))];
      return grapple.getAnchor() === null;
    });
    expect(flying).toBeGreaterThan(20);
    expect(drift).toBeLessThan(1e-3);
    expect(rig.body.getUp().y).toBeGreaterThan(0.99);
    expect(rig.body.getFeetPosition().distanceTo(spot)).toBeLessThan(1);
  });

  it('rights itself after the boots come off on the ceiling still heading the same way', () => {
    const rig = playerGravityTestRig(PLAYER_GRAVITY_TEST_ROOM, new THREE.Vector3(0, 0, 0), 'boots');
    playerGravityTestRun(rig, ['KeyW'], 100);
    expect(rig.body.getUp().y).toBeLessThan(-0.99);
    const heading = rig.look.copyHorizontalForwardTo(new THREE.Vector3());
    rig.gravity.setGear('none');
    playerGravityTestRun(rig, [], 150);
    expect(rig.body.getUp().y).toBeGreaterThan(0.999);
    expect(rig.look.copyHorizontalForwardTo(new THREE.Vector3()).angleTo(heading)).toBeLessThan(0.05);
  });

  it('hangs on the grapple beam at a ceiling without the boots', () => {
    const rig = playerGravityTestRig(PLAYER_GRAVITY_TEST_ROOM, new THREE.Vector3(0, 0, 0), 'none');
    const grapple = grappleTo(rig, new THREE.Vector3(0, 4, 1));
    playerGravityTestRun(rig, [], 240);
    expect(grapple.getAnchor()).not.toBeNull();
    expect(rig.body.getUp().y).toBe(1);
  });

  it('stays upright jumping up stairs (risers and noses do not tip the body)', () => {
    const rig = playerGravityTestRig(playerGravityTestStairs(0.3), new THREE.Vector3(0, 0, -0.5), 'boots');
    playerGravityTestRun(rig, [], 5);
    rig.body.setVelocity(new THREE.Vector3(0, 5, 3));
    let tilt = 0;
    playerGravityTestRun(rig, ['KeyW'], 40, (moving) => {
      tilt = Math.max(tilt, moving.body.getUp().angleTo(THREE.Object3D.DEFAULT_UP));
    });
    expect(tilt).toBeLessThan(0.1);
    expect(rig.body.getFeetPosition().y).toBeGreaterThan(1);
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

  it.each([
    ['floor', [PLAYER_GRAVITY_TEST_FLOOR], new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0)],
    ['wall', PLAYER_GRAVITY_TEST_ROOM, new THREE.Vector3(0, 2, 3), new THREE.Vector3(0, 0, -1)],
  ] as const)('stands back up on the %s after tipping far over, without sliding', (_name, level, feet, normal) => {
    const rig = playerGravityTestRig(level, feet, 'boots');
    rig.body.turnUp(new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, normal), false);
    rig.body.placeFeet(feet);
    rig.body.turnUp(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 1.48), false);
    const start = rig.body.getFeetPosition().clone();
    playerGravityTestRun(rig, [], 120);
    expect(rig.body.getUp().angleTo(normal)).toBeLessThan(0.05);
    expect(rig.body.getFeetPosition().distanceTo(start)).toBeLessThan(0.6);
    expect(rig.body.getIsGrounded()).toBe(true);
  });

  it.each([60, 144])(
    'wraps around a thin bridge in a carved hole at %i steps per second, never through it or past a face',
    (rate) => {
      const rig = playerGravityTestRig([holeWithBridge()], new THREE.Vector3(-96, 0, 29.5), 'boots');
      const seen = { clipped: false, turn: 0, ups: [] as THREE.Vector3[] };
      playerGravityTestRun(rig, ['KeyA'], rate * 6, (moving) => bridgeWatch(moving, seen), 1 / rate);
      expect(seen.clipped).toBe(false);
      expect(seen.turn).toBeLessThan(Math.PI / 2 + 0.05);
      for (const face of [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(-1, 0, 0)])
        expect(seen.ups.some((up) => up.dot(face) > 0.99)).toBe(true);
    },
  );

  it('walks into walls like a plain body without the boots', () => {
    const rig = playerGravityTestRig(PLAYER_GRAVITY_TEST_ROOM, new THREE.Vector3(0, 0, 0), 'none');
    playerGravityTestRun(rig, ['KeyW'], 90);
    expect(rig.body.getUp().y).toBe(1);
    expect(rig.body.getFeetPosition().y).toBeCloseTo(0, 1);
    expect(rig.body.getIsWallPushing()).toBe(true);
  });
});
