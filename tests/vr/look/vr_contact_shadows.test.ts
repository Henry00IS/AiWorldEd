import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { VR_CONTACT_HAND, VR_CONTACT_TIP, vrContactLook } from '@/vr/look/vr_contact_blob.js';
import { VR_CONTACT_FALL, VrContactShadowFeature, type VrContactPlate } from '@/vr/look/vr_contact_shadows.js';
import { VrFeatureFixture } from '../vr_feature_fixture.js';
import { vrIndexAt } from '../workbench/vr_workbench_test_tools.js';

/**
 * Runs a frame with both hands far up out of the way.
 *
 * @param fixture Fixture.
 * @param feature Shadows.
 */
function frameHandsUp(fixture: VrFeatureFixture, feature: VrContactShadowFeature): void {
  fixture.frame([feature], 1 / 90, () => {
    vrIndexAt(fixture.hands.left, new THREE.Vector3(0, 5, 0));
    vrIndexAt(fixture.hands.right, new THREE.Vector3(0, 5, 0));
  });
}

/**
 * Lists the shadows shown in the fixture's helpers.
 *
 * @param fixture Fixture.
 * @returns Shown shadow meshes.
 */
function shown(fixture: VrFeatureFixture): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] {
  const out: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  fixture.helpers.traverse((object) => {
    if (object.name === 'VR Contact Shadow' && object.visible && object instanceof THREE.Mesh) out.push(object);
  });
  return out;
}

describe('VR contact shadows', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('is dark and tight at contact, wider and fainter higher up, and gone past its reach', () => {
    const touching = vrContactLook(0, VR_CONTACT_HAND);
    const above = vrContactLook(0.2, VR_CONTACT_HAND);
    expect(touching?.opacity).toBeCloseTo(VR_CONTACT_HAND.strength, 5);
    expect(above?.size).toBeGreaterThan(touching?.size ?? Infinity);
    expect(above?.opacity).toBeLessThan(touching?.opacity ?? 0);
    expect(vrContactLook(VR_CONTACT_HAND.reach + 0.01, VR_CONTACT_HAND)).toBeNull();
    expect(vrContactLook(-0.05, VR_CONTACT_TIP)).toBeNull();
  });

  it('glows straight under the fingertip on a plate, brighter as it comes down, with the palm shadow beside it along the light', () => {
    const fixture = new VrFeatureFixture();
    const plate: VrContactPlate = { root: new THREE.Group(), width: 0.4, depth: 0.3, top: 0.9 };
    const toy = new THREE.Mesh(new THREE.SphereGeometry(0.067));
    toy.visible = false;
    const feature = new VrContactShadowFeature({
      layer: fixture.layer,
      plates: () => [plate],
      toolgun: () => null,
      toys: () => [toy],
    });
    const glow = (): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | undefined =>
      shown(fixture).find((mesh) => mesh.material.blending === THREE.AdditiveBlending);
    const opacity = (height: number): number => {
      fixture.frame([feature], 1 / 90, () => {
        vrIndexAt(fixture.hands.left, new THREE.Vector3(0, 5, 0));
        vrIndexAt(fixture.hands.right, new THREE.Vector3(0.05, 0.9 + height, 0));
      });
      return glow()?.material.opacity ?? 0;
    };
    expect(opacity(0.06)).toBeLessThan(opacity(0.01));
    expect(glow()?.position.y).toBeCloseTo(0.9, 2);
    expect(glow()?.position.x).toBeCloseTo(0.05, 3);
    expect(glow()?.position.z).toBeCloseTo(0, 3);
    const palm = shown(fixture).find((mesh) => mesh.material.blending !== THREE.AdditiveBlending);
    const palmX = palm?.position.x ?? 0;
    expect(Math.sign(palmX - (glow()?.position.x ?? 0))).toBe(Math.sign(VR_CONTACT_FALL.x));
    expect(opacity(0.3)).toBe(0);
    feature.dispose();
  });

  it('shadows a toy straight below it on the floor you stand on, and nothing once it is high up', () => {
    const fixture = new VrFeatureFixture();
    const toy = new THREE.Mesh(new THREE.SphereGeometry(0.067));
    const feature = new VrContactShadowFeature({
      layer: fixture.layer,
      plates: () => [],
      toolgun: () => null,
      toys: () => [toy],
    });
    toy.position.set(0, 0.3, 4);
    frameHandsUp(fixture, feature);
    expect(shown(fixture)).toHaveLength(1);
    expect(shown(fixture)[0]?.position.y).toBeCloseTo(0, 2);
    expect(shown(fixture)[0]?.position.x).toBeCloseTo(0, 5);
    expect(shown(fixture)[0]?.position.z).toBeCloseTo(4, 5);
    toy.position.y = 3;
    frameHandsUp(fixture, feature);
    expect(shown(fixture)).toHaveLength(0);
    expect(feature.getShownCount()).toBe(0);
    feature.dispose();
  });
});
