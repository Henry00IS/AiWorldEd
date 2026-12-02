import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import type { VrMoveDirection } from '@/vr/comfort/vr_comfort_settings.js';
import { VrLocomotion } from '@/vr/locomotion/vr_locomotion.js';
import { VrFeatureFixture } from '../vr_feature_fixture.js';

/**
 * Walks one second with the left stick forward while the head looks along -Z
 * and the left controller points along +X.
 *
 * @param direction What the stick follows.
 * @param handQuaternion Left controller turn.
 * @returns How far the feet moved.
 */
function walk(direction: VrMoveDirection, handQuaternion: THREE.Quaternion): THREE.Vector3 {
  const fixture = new VrFeatureFixture();
  const locomotion = new VrLocomotion(fixture.layer);
  locomotion.moveDirectionSet(direction);
  locomotion.body.placeAt(new THREE.Vector3(), 0, fixture.world);
  const start = locomotion.body.getFeetPosition().clone();
  fixture.handPlace('left', new THREE.Vector3(-0.2, 1.1, -0.3), handQuaternion);
  fixture.buttons('left', { stickY: 1 });
  for (let frame = 0; frame < 90; frame++) {
    fixture.frame([]);
    locomotion.update(fixture.rig, fixture.slots, fixture.world, 1 / 90);
  }
  return locomotion.body.getFeetPosition().clone().sub(start);
}

describe('VrLocomotion move direction', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  const pointRight = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2);

  it('walks where the head looks by default', () => {
    const moved = walk('head', pointRight);
    expect(moved.z).toBeLessThan(-0.5);
    expect(Math.abs(moved.x)).toBeLessThan(0.1);
  });

  it('walks where the left controller points when the stick follows the hand', () => {
    const moved = walk('hand', pointRight);
    expect(moved.x).toBeGreaterThan(0.5);
    expect(Math.abs(moved.z)).toBeLessThan(0.1);
  });

  it('falls back to the head while the controller points at the floor', () => {
    const down = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
    const moved = walk('hand', down);
    expect(moved.z).toBeLessThan(-0.5);
  });
});
