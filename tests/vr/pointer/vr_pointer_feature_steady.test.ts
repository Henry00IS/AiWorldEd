import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { VR_POINTER_STEADY_SECONDS, VrPointerFeature } from '@/vr/pointer/vr_pointer_feature.js';
import type { VrPointerPanel } from '@/vr/pointer/vr_pointer_panel.js';
import { VrFeatureFixture } from '../vr_feature_fixture.js';

/**
 * Builds a laser on a sized viewport element with a spied camera placement.
 *
 * @param fixture Fixture.
 * @returns Laser and the placement spy.
 */
function vrTestLaserOnViewport(fixture: VrFeatureFixture) {
  const element = document.createElement('div');
  element.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0 }) as DOMRect;
  const place = vi.fn();
  const surface = { element: () => element, shield: () => null, camera: () => new THREE.PerspectiveCamera(), place };
  const laser = new VrPointerFeature(
    { surface, claimCamera: () => undefined, isTeleportAiming: () => false },
    fixture.layer,
  );
  return { laser, place };
}

describe('VrPointerFeature trigger pull and aimed clicks', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('holds the aim while a controller trigger is on its way down, for a short while', () => {
    const fixture = new VrFeatureFixture();
    const { laser, place } = vrTestLaserOnViewport(fixture);
    const at = new THREE.Vector3(0.2, 1.3, 0);
    fixture.handPlace('right', at);
    fixture.frame([laser]);
    const placed = place.mock.calls.length;
    const tipped = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.05);
    fixture.handPlace('right', at, tipped);
    fixture.buttons('right', { trigger: 0.3 });
    fixture.frame([laser]);
    fixture.frame([laser]);
    expect(place.mock.calls.length).toBe(placed);
    fixture.frame([laser], VR_POINTER_STEADY_SECONDS);
    fixture.frame([laser]);
    expect(place.mock.calls.length).toBeGreaterThan(placed);
    laser.dispose();
  });

  it('answers an aimed click request at nothing or at a panel without clicking the scene', () => {
    const fixture = new VrFeatureFixture();
    const { laser } = vrTestLaserOnViewport(fixture);
    const heard = vi.fn();
    fixture.handPlace('right', new THREE.Vector3(0.2, 1.3, 0));
    fixture.frame([laser]);
    laser.aimClickRequest(heard);
    fixture.frame([laser]);
    expect(heard).toHaveBeenCalledWith(null, false);
    const panel: VrPointerPanel = { rayHit: () => 0.5, rayPress: vi.fn() };
    laser.panels = [panel];
    laser.aimClickRequest(heard);
    fixture.frame([laser]);
    expect(heard).toHaveBeenLastCalledWith(null, true);
    expect(panel.rayPress).not.toHaveBeenCalled();
    laser.dispose();
  });
});
