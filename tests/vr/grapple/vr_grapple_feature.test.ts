import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { VrGrappleFeature, VR_GRAPPLE_OWNER } from '@/vr/grapple/vr_grapple_feature.js';
import { VrLocomotion } from '@/vr/locomotion/vr_locomotion.js';
import { VrFeatureFixture } from '../vr_feature_fixture.js';

describe('VrGrappleFeature', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('hooks the wall the left hand aims at while the trigger is held and lets go on release', () => {
    const fixture = new VrFeatureFixture();
    const locomotion = new VrLocomotion(fixture.layer);
    const grapple = new VrGrappleFeature(fixture.world, locomotion.body, fixture.layer, fixture.balls);
    const announce = vi.spyOn(fixture.balls, 'setGrapple');
    const towardWall = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, -1),
      new THREE.Vector3(1, 0, 0),
    );
    fixture.handPlace('left', new THREE.Vector3(0, 1.4, 0), towardWall);
    fixture.buttons('left', { trigger: 1 });
    fixture.frame([grapple]);
    expect(fixture.hands.left.owner).toBe(VR_GRAPPLE_OWNER);
    const anchor = announce.mock.calls.at(-1)?.[0];
    expect(anchor?.x).toBeCloseTo(8.5, 1);
    fixture.buttons('left', { trigger: 0 });
    fixture.frame([grapple]);
    expect(fixture.hands.left.owner).toBeNull();
    expect(announce).toHaveBeenLastCalledWith(null);
    grapple.dispose();
    locomotion.dispose();
  });

  it('does not fire from a hand another feature holds', () => {
    const fixture = new VrFeatureFixture();
    const locomotion = new VrLocomotion(fixture.layer);
    const grapple = new VrGrappleFeature(fixture.world, locomotion.body, fixture.layer, fixture.balls);
    const announce = vi.spyOn(fixture.balls, 'setGrapple');
    fixture.hands.left.owner = 'toy';
    fixture.buttons('left', { trigger: 1 });
    fixture.frame([grapple]);
    expect(announce).not.toHaveBeenCalled();
    grapple.dispose();
    locomotion.dispose();
  });
});
