import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { VrGrappleFeature, VR_GRAPPLE_OWNER } from '@/vr/grapple/vr_grapple_feature.js';
import { vrInputSettings } from '@/vr/input/vr_input_settings.js';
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

describe('VrGrappleFeature aiming and hands', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  /** Aim toward the test room's wall at x = 8.5. */
  const towardWall = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0));

  /**
   * Builds the beam over a fixture.
   *
   * @returns Fixture, beam and body.
   */
  function grappleBuild(): { fixture: VrFeatureFixture; grapple: VrGrappleFeature; locomotion: VrLocomotion } {
    const fixture = new VrFeatureFixture();
    const locomotion = new VrLocomotion(fixture.layer);
    const grapple = new VrGrappleFeature(fixture.world, locomotion.body, fixture.layer, fixture.balls);
    return { fixture, grapple, locomotion };
  }

  it('shows an aim line and a landing ring while a finger rests on the trigger, and hides them when firing', () => {
    const { fixture, grapple, locomotion } = grappleBuild();
    const line = (): THREE.Object3D | undefined => fixture.helpers.getObjectByName('VR Grapple Aim');
    const ring = (): THREE.Object3D | undefined => fixture.helpers.getObjectByName('VR Grapple Reticle');
    fixture.handPlace('left', new THREE.Vector3(0, 1.4, 0), towardWall);
    fixture.frame([grapple]);
    expect(line()?.visible).toBe(false);
    fixture.buttons('left', { triggerTouched: true });
    fixture.frame([grapple]);
    expect(line()?.visible).toBe(true);
    expect(ring()?.visible).toBe(true);
    expect(ring()?.position.x).toBeCloseTo(8.5, 1);
    fixture.buttons('left', { trigger: 1 });
    fixture.frame([grapple]);
    expect(fixture.hands.left.owner).toBe(VR_GRAPPLE_OWNER);
    expect(line()?.visible).toBe(false);
    grapple.dispose();
    locomotion.dispose();
  });

  it('fires whether or not the other trigger was pressed first', () => {
    const { fixture, grapple, locomotion } = grappleBuild();
    fixture.handPlace('left', new THREE.Vector3(0, 1.4, 0), towardWall);
    fixture.buttons('right', { trigger: 1 });
    fixture.frame([grapple]);
    fixture.buttons('left', { trigger: 1 });
    fixture.frame([grapple]);
    expect(fixture.hands.left.owner).toBe(VR_GRAPPLE_OWNER);
    fixture.buttons('left', { trigger: 0 });
    fixture.buttons('right', { trigger: 0 });
    fixture.frame([grapple], 1);
    fixture.buttons('left', { trigger: 1 });
    fixture.frame([grapple]);
    fixture.buttons('right', { trigger: 1 });
    fixture.frame([grapple]);
    expect(fixture.hands.left.owner).toBe(VR_GRAPPLE_OWNER);
    grapple.dispose();
    locomotion.dispose();
  });

  it('moves to the right hand for left-handed players', () => {
    vrInputSettings.dominantSet('left');
    try {
      const { fixture, grapple, locomotion } = grappleBuild();
      fixture.handPlace('right', new THREE.Vector3(0, 1.4, 0), towardWall);
      fixture.buttons('left', { trigger: 1 });
      fixture.frame([grapple]);
      expect(fixture.hands.left.owner).toBeNull();
      fixture.buttons('right', { trigger: 1 });
      fixture.frame([grapple]);
      expect(fixture.hands.right.owner).toBe(VR_GRAPPLE_OWNER);
      grapple.dispose();
      locomotion.dispose();
    } finally {
      vrInputSettings.dominantSet('right');
    }
  });
});
