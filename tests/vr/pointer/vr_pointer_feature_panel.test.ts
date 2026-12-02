import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { VrPointerFeature } from '@/vr/pointer/vr_pointer_feature.js';
import type { VrPointerPanel } from '@/vr/pointer/vr_pointer_panel.js';
import { VrFeatureFixture } from '../vr_feature_fixture.js';

describe('VrPointerFeature panels', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('presses a panel key once per trigger pull and keeps the press off the scene', () => {
    const fixture = new VrFeatureFixture();
    const place = vi.fn();
    const laser = new VrPointerFeature(
      {
        surface: { element: () => null, shield: () => null, camera: () => new THREE.PerspectiveCamera(), place },
        claimCamera: () => undefined,
        isTeleportAiming: () => false,
      },
      fixture.layer,
    );
    const panel: VrPointerPanel = { rayHit: (_o, d) => (d.z < -0.9 ? 0.5 : null), rayPress: vi.fn() };
    laser.panels = [panel];
    fixture.handPlace('right', new THREE.Vector3(0.2, 1.3, 0));
    fixture.frame([laser]);
    fixture.buttons('right', { trigger: 1 });
    fixture.frame([laser]);
    fixture.frame([laser]);
    expect(panel.rayPress).toHaveBeenCalledOnce();
    const away = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    fixture.handPlace('right', new THREE.Vector3(0.2, 1.3, 0), away);
    fixture.frame([laser]);
    expect(fixture.hands.right.owner).toBeNull();
    fixture.buttons('right', { trigger: 0 });
    fixture.frame([laser]);
    expect(panel.rayPress).toHaveBeenCalledOnce();
    laser.dispose();
  });
});
