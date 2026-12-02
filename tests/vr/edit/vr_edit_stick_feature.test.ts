import { beforeAll, describe, expect, it, vi } from 'vitest';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { VrEditStickFeature } from '@/vr/edit/vr_edit_stick_feature.js';
import { VR_HAPTIC_PRESS, VR_HAPTIC_TICK } from '@/vr/input/vr_haptics.js';
import { VrFeatureFixture } from '../vr_feature_fixture.js';

describe('VrEditStickFeature', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('undoes once per right stick pull back and redoes on a stick click', () => {
    const fixture = new VrFeatureFixture();
    const shortcutRun = vi.fn(() => true);
    const edit = new VrEditStickFeature({ shortcutRun });
    fixture.buttons('right', { stickY: -1 });
    fixture.frame([edit]);
    fixture.frame([edit]);
    expect(shortcutRun.mock.calls).toEqual([['undo']]);
    fixture.buttons('right', { stickY: 0 });
    fixture.frame([edit]);
    fixture.buttons('right', { stickY: -0.9 });
    fixture.frame([edit]);
    fixture.buttons('right', { stickY: 0, stickPressed: true });
    fixture.frame([edit]);
    expect(shortcutRun.mock.calls).toEqual([['undo'], ['undo'], ['redo']]);
    expect(fixture.hapticPulseList('right').at(-1)).toEqual(VR_HAPTIC_PRESS);
  });

  it('leaves a sideways pull to the snap turn and a forward push to the teleport', () => {
    const fixture = new VrFeatureFixture();
    const shortcutRun = vi.fn(() => true);
    const edit = new VrEditStickFeature({ shortcutRun });
    fixture.buttons('right', { stickX: 0.8, stickY: -0.75 });
    fixture.frame([edit]);
    fixture.buttons('right', { stickX: 0, stickY: 1 });
    fixture.frame([edit]);
    expect(shortcutRun).not.toHaveBeenCalled();
  });

  it('ticks lightly when there is nothing to undo', () => {
    const fixture = new VrFeatureFixture();
    const edit = new VrEditStickFeature({ shortcutRun: () => false });
    fixture.buttons('right', { stickY: -1 });
    fixture.frame([edit]);
    expect(fixture.hapticPulseList('right').at(-1)).toEqual(VR_HAPTIC_TICK);
  });
});
