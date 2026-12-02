import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { VR_HAPTIC_COMMIT, VR_HAPTIC_HOVER, VR_HAPTIC_PRESS, VR_HAPTIC_SNAP } from '@/vr/input/vr_haptics.js';
import { VrPointerFeature } from '@/vr/pointer/vr_pointer_feature.js';
import type { VrPointerWidgetPick } from '@/vr/pointer/vr_pointer_widgets.js';
import { VrFeatureFixture } from '../vr_feature_fixture.js';

/** A fake widget straight ahead of the player, recording its highlight. */
class FakeWidget implements VrPointerWidgetPick {
  readonly key = 'handle';
  lit = false;
  highlights: boolean[] = [];

  /**
   * Records a highlight change.
   *
   * @param isOn New state.
   */
  highlight(isOn: boolean): void {
    this.lit = isOn;
    this.highlights.push(isOn);
  }

  /**
   * Tells whether lit.
   *
   * @returns True while lit.
   */
  isHighlighted(): boolean {
    return this.lit;
  }
}

/**
 * Builds a laser whose only widget sits straight ahead (-Z).
 *
 * @param fixture Feature fixture.
 * @returns Laser, widget and a snap step trigger.
 */
function laserBuild(fixture: VrFeatureFixture): { laser: VrPointerFeature; widget: FakeWidget; snap: () => void } {
  const widget = new FakeWidget();
  let listener = (): void => undefined;
  const laser = new VrPointerFeature(
    {
      surface: {
        element: () => null,
        shield: () => null,
        camera: () => new THREE.PerspectiveCamera(),
        place: () => undefined,
      },
      claimCamera: () => undefined,
      isTeleportAiming: () => false,
      widgetAt: (_origin, direction) => (direction.z < -0.9 ? widget : null),
      snapStepListen: (each) => ((listener = each), () => (listener = () => undefined)),
    },
    fixture.layer,
  );
  return { laser, widget, snap: () => listener() };
}

describe('VrPointerFeature widgets', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('lights a widget the laser comes onto with a faint tick, and puts it back when the laser leaves', () => {
    const fixture = new VrFeatureFixture();
    const { laser, widget } = laserBuild(fixture);
    const away = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    fixture.handPlace('right', new THREE.Vector3(0.2, 1.3, 0), away);
    fixture.frame([laser]);
    expect(fixture.hapticPulses('right')).toBe(0);
    fixture.handPlace('right', new THREE.Vector3(0.2, 1.3, 0));
    fixture.frame([laser]);
    fixture.frame([laser]);
    expect(widget.highlights).toEqual([true]);
    expect(fixture.hapticPulseList('right')).toEqual([VR_HAPTIC_HOVER]);
    expect(fixture.helpers.getObjectByName('VR Laser')?.visible).toBe(true);
    fixture.handPlace('right', new THREE.Vector3(0.2, 1.3, 0), away);
    fixture.frame([laser]);
    expect(widget.highlights).toEqual([true, false]);
    laser.dispose();
  });

  it('grabs a widget with a firm pulse, clicks at each snap step and knocks once on commit', () => {
    const fixture = new VrFeatureFixture();
    const { laser, widget, snap } = laserBuild(fixture);
    fixture.handPlace('right', new THREE.Vector3(0.2, 1.3, 0));
    fixture.frame([laser]);
    fixture.buttons('right', { trigger: 1 });
    fixture.frame([laser]);
    expect(fixture.hapticPulseList('right').at(-1)).toEqual(VR_HAPTIC_PRESS);
    widget.lit = false;
    snap();
    snap();
    fixture.frame([laser]);
    fixture.frame([laser]);
    const pulses = fixture.hapticPulseList('right');
    expect(pulses.filter((pulse) => pulse.intensity === VR_HAPTIC_SNAP.intensity)).toHaveLength(1);
    fixture.buttons('right', { trigger: 0 });
    fixture.frame([laser]);
    expect(fixture.hapticPulseList('right').at(-1)).toEqual(VR_HAPTIC_COMMIT);
    fixture.frame([laser]);
    expect(widget.lit).toBe(true);
    expect(
      fixture.hapticPulseList('right').filter((pulse) => pulse.intensity === VR_HAPTIC_COMMIT.intensity),
    ).toHaveLength(1);
    laser.dispose();
    expect(widget.lit).toBe(false);
  });
});
