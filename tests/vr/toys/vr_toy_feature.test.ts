import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { VrToyFeature, VR_TOY_OWNER } from '@/vr/toys/vr_toy_feature.js';
import { VrFeatureFixture } from '../vr_feature_fixture.js';

describe('VrToyFeature', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('takes a fresh tennis ball into an empty squeezing hand and throws it with the swing', () => {
    const fixture = new VrFeatureFixture();
    const toys = new VrToyFeature(fixture.balls, fixture.layer);
    const bodies = (): number => fixture.balls.getAuthority().getBodies().length;
    fixture.handPlace('right', new THREE.Vector3(0.3, 1.2, -0.3));
    fixture.buttons('right', { squeeze: 1 });
    fixture.frame([toys]);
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
});
