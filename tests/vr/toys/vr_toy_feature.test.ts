import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { VrToyFeature, VR_TOY_OWNER, vrToyNextKind, vrToyThrowHaptic } from '@/vr/toys/vr_toy_feature.js';
import { VR_HAPTIC_PRESS, VR_HAPTIC_TICK } from '@/vr/input/vr_haptics.js';
import { VrFeatureFixture } from '../vr_feature_fixture.js';

/**
 * Takes a fresh toy into the right controller hand: grip, then the toy button
 * (A while gripping).
 *
 * @param fixture Fixture.
 * @param toys Toy feature.
 */
function vrToyTestTake(fixture: VrFeatureFixture, toys: VrToyFeature): void {
  fixture.buttons('right', { squeeze: 1 });
  fixture.frame([toys]);
  fixture.buttons('right', { primaryPressed: true });
  fixture.frame([toys]);
  fixture.buttons('right', { primaryPressed: false });
}

describe('VrToyFeature', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('takes a fresh tennis ball into an empty squeezing hand and throws it with the swing', () => {
    const fixture = new VrFeatureFixture();
    const toys = new VrToyFeature(fixture.balls, fixture.layer);
    const bodies = (): number => fixture.balls.getAuthority().getBodies().length;
    fixture.handPlace('right', new THREE.Vector3(0.3, 1.2, -0.3));
    vrToyTestTake(fixture, toys);
    expect(fixture.hands.right.owner).toBe(VR_TOY_OWNER);
    expect(bodies()).toBe(0);
    for (let frame = 1; frame <= 8; frame++) {
      fixture.handPlace('right', new THREE.Vector3(0.3, 1.2 + frame * 0.01, -0.3 - frame * 0.06));
      fixture.frame([toys]);
    }
    fixture.buttons('right', { squeeze: 0 });
    fixture.frame([toys]);
    expect(fixture.hands.right.owner).toBeNull();
    const thrown = fixture.balls.getAuthority().getBodies().at(-1);
    expect(thrown?.kind).toBe('tennis');
    expect(thrown?.ball.velocity.z ?? 0).toBeLessThan(-4);
    expect(thrown?.ball.velocity.y ?? 0).toBeGreaterThan(0);
    toys.dispose();
  });

  it('forgets the hand speed after the headset was inactive, so a held toy is not flung by the jump in pose', () => {
    const fixture = new VrFeatureFixture();
    const toys = new VrToyFeature(fixture.balls, fixture.layer);
    const release = vi.spyOn(fixture.balls, 'releaseWithVelocity');
    fixture.handPlace('right', new THREE.Vector3(0.3, 1.2, -0.3));
    vrToyTestTake(fixture, toys);
    for (let frame = 0; frame < 4; frame++) fixture.frame([toys]);
    toys.resume();
    fixture.handPlace('right', new THREE.Vector3(1.5, 1.0, -1.5));
    fixture.frame([toys]);
    fixture.buttons('right', { squeeze: 0 });
    fixture.frame([toys]);
    const velocity = release.mock.calls[0]?.[2];
    expect(velocity?.length() ?? Infinity).toBeLessThan(0.5);
    toys.dispose();
  });

  it('picks up an own toy lying within reach instead of a fresh one', () => {
    const fixture = new VrFeatureFixture();
    const toys = new VrToyFeature(fixture.balls, fixture.layer);
    fixture.balls.releaseWithVelocity(
      new THREE.Vector3(0, 1.6, 0),
      new THREE.Vector3(0.5, 1.0, -0.5),
      new THREE.Vector3(),
      'soccer',
    );
    expect(fixture.balls.getAuthority().getBodies()).toHaveLength(1);
    fixture.handPlace('left', new THREE.Vector3(0.5, 1.15, -0.5));
    fixture.buttons('left', { squeeze: 1 });
    fixture.frame([toys]);
    expect(fixture.balls.getAuthority().getBodies()).toHaveLength(0);
    expect(fixture.helpers.getObjectByName('Soccer ball')).toBeDefined();
    toys.dispose();
    expect(fixture.helpers.getObjectByName('Soccer ball')).toBeUndefined();
  });

  it('leaves a hand another feature holds alone', () => {
    const fixture = new VrFeatureFixture();
    const toys = new VrToyFeature(fixture.balls, fixture.layer);
    fixture.hands.right.owner = 'workbench';
    fixture.buttons('right', { squeeze: 1 });
    fixture.frame([toys]);
    expect(fixture.hands.right.owner).toBe('workbench');
    toys.dispose();
  });

  it('throws with the wrist flick as spin, from the held orientation, and kicks the controller by throw speed', () => {
    const fixture = new VrFeatureFixture();
    const toys = new VrToyFeature(fixture.balls, fixture.layer);
    const release = vi.spyOn(fixture.balls, 'releaseWithVelocity');
    const flick = (frame: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -frame * 0.1);
    fixture.handPlace('right', new THREE.Vector3(0.3, 1.2, -0.3), flick(0));
    vrToyTestTake(fixture, toys);
    expect(fixture.hapticPulseList('right').at(-1)).toEqual(VR_HAPTIC_TICK);
    for (let frame = 1; frame <= 8; frame++) {
      fixture.handPlace('right', new THREE.Vector3(0.3, 1.2, -0.3 - frame * 0.06), flick(frame));
      fixture.frame([toys]);
    }
    fixture.buttons('right', { squeeze: 0 });
    fixture.frame([toys]);
    const spin = release.mock.calls[0]?.[4];
    expect(spin?.velocity.x).toBeCloseTo(-9, 0);
    expect(spin?.orientation.angleTo(flick(8))).toBeLessThan(0.11);
    const speed = release.mock.calls[0]?.[2].length() ?? 0;
    expect(fixture.hapticPulseList('right').at(-1)).toEqual(vrToyThrowHaptic(speed));
    expect(vrToyThrowHaptic(2).intensity).toBeLessThan(vrToyThrowHaptic(10).intensity);
    expect(vrToyThrowHaptic(100)).toEqual(vrToyThrowHaptic(12));
    toys.dispose();
  });

  it('thumps the hand that catches a lying toy harder than one taking a fresh toy', () => {
    const fixture = new VrFeatureFixture();
    const toys = new VrToyFeature(fixture.balls, fixture.layer);
    const eye = new THREE.Vector3(0, 1.6, 0);
    fixture.balls.releaseWithVelocity(eye, new THREE.Vector3(0.5, 1.0, -0.5), new THREE.Vector3(), 'tennis');
    fixture.handPlace('left', new THREE.Vector3(0.5, 1.05, -0.5));
    fixture.buttons('left', { squeeze: 1 });
    fixture.frame([toys]);
    expect(fixture.hapticPulseList('left').at(-1)).toEqual(VR_HAPTIC_PRESS);
    toys.dispose();
  });
});

describe('VrToyFeature focus loss', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('lets a held toy fly on at the swing speed when the session loses focus mid-swing (even after a stalled frame)', () => {
    const fixture = new VrFeatureFixture();
    const toys = new VrToyFeature(fixture.balls, fixture.layer);
    fixture.handPlace('right', new THREE.Vector3(0.3, 1.2, -0.3));
    vrToyTestTake(fixture, toys);
    for (let frame = 1; frame <= 8; frame++) {
      fixture.handPlace('right', new THREE.Vector3(0.3, 1.2, -0.3 - frame * 0.06));
      fixture.frame([toys]);
    }
    fixture.slots.right.blurSet(true);
    fixture.frame([toys], 0.5);
    fixture.frame([toys]);
    expect(fixture.hands.right.owner).toBeNull();
    const thrown = fixture.balls.getAuthority().getBodies().at(-1);
    expect(thrown?.ball.velocity.z ?? 0).toBeLessThan(-4);
    toys.dispose();
  });
});

describe('VrToyFeature on controllers', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('takes no fresh toy on a grip in empty air, but on the toy button, and swaps kinds with it', () => {
    const fixture = new VrFeatureFixture();
    const toys = new VrToyFeature(fixture.balls, fixture.layer);
    fixture.handPlace('right', new THREE.Vector3(0.3, 1.2, -0.3));
    fixture.buttons('right', { squeeze: 1 });
    fixture.frame([toys]);
    fixture.frame([toys]);
    expect(fixture.hands.right.owner).toBeNull();
    fixture.buttons('right', { primaryPressed: true });
    fixture.frame([toys]);
    expect(fixture.hands.right.owner).toBe(VR_TOY_OWNER);
    expect(fixture.helpers.getObjectByName('Tennis ball')).toBeDefined();
    fixture.buttons('right', { primaryPressed: false });
    fixture.frame([toys]);
    fixture.buttons('right', { primaryPressed: true });
    fixture.frame([toys]);
    expect(fixture.balls.getHeld()).toBe(vrToyNextKind('tennis'));
    expect(fixture.helpers.getObjectByName('Tennis ball')).toBeUndefined();
    toys.dispose();
  });

  it('lets a bare tracked hand take a fresh toy with a fist in empty air', () => {
    const fixture = new VrFeatureFixture();
    fixture.bareHand('right');
    const toys = new VrToyFeature(fixture.balls, fixture.layer);
    fixture.handPlace('right', new THREE.Vector3(0.3, 1.2, -0.3));
    fixture.buttons('right', { squeeze: 1 });
    fixture.frame([toys]);
    expect(fixture.hands.right.owner).toBe(VR_TOY_OWNER);
    toys.dispose();
  });

  it('cycles through every toy kind', () => {
    expect(vrToyNextKind('tennis')).toBe('soccer');
    expect(vrToyNextKind('plane')).toBe('tennis');
  });
});
