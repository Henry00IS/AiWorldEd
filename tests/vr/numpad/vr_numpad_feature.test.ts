import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { VrNumpadFeature } from '@/vr/numpad/vr_numpad_feature.js';
import type { VrNumpadField } from '@/vr/numpad/vr_numpad_field.js';
import { VR_NUMPAD_KEY_HEIGHT, vrNumpadButtons, vrNumpadKeyLabel } from '@/vr/numpad/vr_numpad_layout.js';
import { VrFeatureFixture } from '../vr_feature_fixture.js';
import { vrIndexAt } from '../workbench/vr_workbench_test_tools.js';

/**
 * Builds a field holding a value.
 *
 * @param value Start value.
 * @returns Field with a spied commit.
 */
function fieldOf(value: number): VrNumpadField & { commit: ReturnType<typeof vi.fn> } {
  const field = {
    key: 'transform.position.x',
    title: 'Pos X',
    read: () => value,
    commit: vi.fn((next: number) => (value = next)),
    step: () => 0.25,
  };
  return field;
}

/**
 * Finds a key's world center by its caption.
 *
 * @param pad Pad.
 * @param caption Caption.
 * @returns World point just under the key top.
 */
function keyPoint(pad: VrNumpadFeature, caption: string): THREE.Vector3 {
  const key = vrNumpadButtons().find((button) => vrNumpadKeyLabel(button.key, '0.25') === caption);
  const root = (pad as unknown as { model: { root: THREE.Object3D } }).model.root;
  root.updateMatrixWorld(true);
  return root.localToWorld(new THREE.Vector3(key?.x, VR_NUMPAD_KEY_HEIGHT - 0.002, key?.z));
}

/**
 * Pokes keys in order with the right index fingertip.
 *
 * @param fixture Fixture.
 * @param pad Pad.
 * @param captions Key captions.
 */
function poke(fixture: VrFeatureFixture, pad: VrNumpadFeature, ...captions: string[]): void {
  for (const caption of captions) {
    const tip = keyPoint(pad, caption);
    fixture.frame([pad], 1 / 90, () => vrIndexAt(fixture.hands.right, tip));
    const away = tip.clone().add(new THREE.Vector3(0, 0.3, 0.3));
    fixture.frame([pad], 1 / 90, () => vrIndexAt(fixture.hands.right, away));
  }
}

/**
 * Builds a pad floating on its own.
 *
 * @param fixture Fixture.
 * @returns Pad.
 */
function padBuild(fixture: VrFeatureFixture): VrNumpadFeature {
  return new VrNumpadFeature({ layer: fixture.layer, bench: () => null, defer: (run) => run() });
}

describe('VrNumpadFeature', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('types a value and writes it once on Enter, then closes', () => {
    const fixture = new VrFeatureFixture();
    const pad = padBuild(fixture);
    const field = fieldOf(1);
    pad.open(field);
    fixture.frame([pad]);
    expect(fixture.helpers.getObjectByName('VR Number Pad')?.visible).toBe(true);
    poke(fixture, pad, '2', '.', '5', '±', 'Enter');
    expect(field.commit.mock.calls).toEqual([[-2.5]]);
    expect(pad.getFieldKey()).toBeNull();
    expect(fixture.helpers.getObjectByName('VR Number Pad')?.visible).toBe(false);
    pad.dispose();
  });

  it('nudges by the grid step as one write each and stays open; Cancel drops typing', () => {
    const fixture = new VrFeatureFixture();
    const pad = padBuild(fixture);
    const field = fieldOf(1.1);
    pad.open(field);
    fixture.frame([pad]);
    poke(fixture, pad, '+0.25', '+0.25', '−0.25');
    expect(field.commit.mock.calls).toEqual([[1.25], [1.5], [1.25]]);
    poke(fixture, pad, '9', 'Cancel');
    expect(field.commit).toHaveBeenCalledTimes(3);
    expect(pad.getFieldKey()).toBeNull();
    pad.dispose();
  });

  it('presses keys with the laser and closes when opened on the same field again', () => {
    const fixture = new VrFeatureFixture();
    const pad = padBuild(fixture);
    const field = fieldOf(0);
    pad.open(field);
    fixture.frame([pad]);
    const press = (caption: string): void => {
      const point = keyPoint(pad, caption);
      const root = (pad as unknown as { model: { root: THREE.Object3D } }).model.root;
      const up = new THREE.Vector3(0, 1, 0).transformDirection(root.matrixWorld);
      pad.rayPress(point.clone().addScaledVector(up, 0.5), up.clone().negate(), fixture.hands.right);
    };
    expect(
      pad.rayHit(keyPoint(pad, '7').add(new THREE.Vector3(0, 0.5, 0)), new THREE.Vector3(0, -1, 0)),
    ).not.toBeNull();
    press('7');
    press('Enter');
    expect(field.commit.mock.calls).toEqual([[7]]);
    pad.open(field);
    pad.open(field);
    expect(pad.getFieldKey()).toBeNull();
    pad.dispose();
  });

  it('closes by itself once its field has nothing to show', () => {
    const fixture = new VrFeatureFixture();
    const pad = padBuild(fixture);
    let value: number | null = 3;
    pad.open({ key: 'modifier.a.count', title: 'Count', read: () => value, commit: vi.fn(), step: () => 1 });
    fixture.frame([pad]);
    expect(pad.getFieldKey()).toBe('modifier.a.count');
    value = null;
    fixture.frame([pad]);
    expect(pad.getFieldKey()).toBeNull();
    expect(fixture.helpers.getObjectByName('VR Number Pad')?.visible).toBe(false);
    pad.dispose();
  });
});
