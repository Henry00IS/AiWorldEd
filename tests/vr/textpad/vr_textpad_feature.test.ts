import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { VrTextpadFeature } from '@/vr/textpad/vr_textpad_feature.js';
import { VR_TEXTPAD_KEY_HEIGHT, vrTextpadButtons, vrTextpadKeyLabel } from '@/vr/textpad/vr_textpad_layout.js';
import { VrFeatureFixture } from '../vr_feature_fixture.js';
import { vrIndexAt } from '../workbench/vr_workbench_test_tools.js';

/**
 * Builds a name field.
 *
 * @param name Start name.
 * @returns Field with a spied commit.
 */
function nameField(name: string | null) {
  const field = { key: 'object.name', title: 'Name', read: () => name, commit: vi.fn((next: string) => (name = next)) };
  return { field, drop: () => (name = null) };
}

/**
 * Builds a keyboard floating on its own.
 *
 * @param fixture Fixture.
 * @returns Keyboard.
 */
function textpadBuild(fixture: VrFeatureFixture): VrTextpadFeature {
  return new VrTextpadFeature({ layer: fixture.layer, bench: () => null, defer: (run) => run() });
}

/**
 * Presses keys by caption with the laser hand.
 *
 * @param fixture Fixture.
 * @param pad Keyboard.
 * @param captions Captions.
 */
function press(fixture: VrFeatureFixture, pad: VrTextpadFeature, ...captions: string[]): void {
  const buttons = vrTextpadButtons();
  for (const caption of captions) {
    const index = buttons.findIndex((button) => vrTextpadKeyLabel(button.key, false) === caption);
    pad.keyPressedAt(index, fixture.hands.right);
  }
}

describe('VrTextpadFeature', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('opens on the name, types and writes it once on Enter, then closes', () => {
    const fixture = new VrFeatureFixture();
    const pad = textpadBuild(fixture);
    const { field } = nameField('Brush');
    pad.open(field);
    fixture.frame([pad]);
    expect(fixture.helpers.getObjectByName('VR Text Keyboard')?.visible).toBe(true);
    press(fixture, pad, '_', '⇧', 'd', 'o', 'o', 'r', 'Enter');
    expect(field.commit.mock.calls).toEqual([['Brush_Door']]);
    expect(pad.getFieldKey()).toBeNull();
    pad.dispose();
  });

  it('cancels without writing, and writes the old name back when cleared to nothing', () => {
    const fixture = new VrFeatureFixture();
    const pad = textpadBuild(fixture);
    const { field } = nameField('Brush');
    pad.open(field);
    press(fixture, pad, 'x', 'Cancel');
    expect(field.commit).not.toHaveBeenCalled();
    pad.open(field);
    press(fixture, pad, 'Clear', 'Space', 'Enter');
    expect(field.commit.mock.calls).toEqual([['Brush']]);
    pad.dispose();
  });

  it('takes a fingertip poke and a laser press on its keys', () => {
    const fixture = new VrFeatureFixture();
    const pad = textpadBuild(fixture);
    const { field } = nameField('');
    pad.open(field);
    fixture.frame([pad]);
    const root = fixture.helpers.getObjectByName('VR Text Keyboard');
    if (!root) throw new Error('keyboard');
    root.updateMatrixWorld(true);
    const key = vrTextpadButtons().find((button) => vrTextpadKeyLabel(button.key, false) === 'q');
    const tip = root.localToWorld(new THREE.Vector3(key?.x, VR_TEXTPAD_KEY_HEIGHT - 0.002, key?.z));
    fixture.frame([pad], 1 / 90, () => vrIndexAt(fixture.hands.right, tip));
    const away = tip.clone().add(new THREE.Vector3(0, 0.3, 0.3));
    fixture.frame([pad], 1 / 90, () => vrIndexAt(fixture.hands.right, away));
    const up = new THREE.Vector3(0, 1, 0).transformDirection(root.matrixWorld);
    const enter = vrTextpadButtons().find((button) => button.key.kind === 'enter');
    const point = root.localToWorld(new THREE.Vector3(enter?.x, VR_TEXTPAD_KEY_HEIGHT, enter?.z));
    expect(pad.rayHit(point.clone().addScaledVector(up, 0.5), up.clone().negate())).not.toBeNull();
    pad.rayPress(point.clone().addScaledVector(up, 0.5), up.clone().negate(), fixture.hands.right);
    expect(field.commit.mock.calls).toEqual([['q']]);
    pad.dispose();
  });

  it('closes by itself once the selection is gone, and opens on nothing without a name', () => {
    const fixture = new VrFeatureFixture();
    const pad = textpadBuild(fixture);
    const { field, drop } = nameField('Brush');
    pad.open(field);
    fixture.frame([pad]);
    drop();
    fixture.frame([pad]);
    expect(pad.getFieldKey()).toBeNull();
    pad.open(field);
    expect(pad.getFieldKey()).toBeNull();
    pad.dispose();
  });

  it('closes without writing when the selection moves to another object', () => {
    const fixture = new VrFeatureFixture();
    const pad = textpadBuild(fixture);
    let name = 'Brush.1';
    const field = { key: 'object.name', title: 'Name', read: () => name, commit: vi.fn() };
    pad.open(field);
    fixture.frame([pad]);
    name = 'Brush.2';
    fixture.frame([pad]);
    expect(pad.getFieldKey()).toBeNull();
    expect(field.commit).not.toHaveBeenCalled();
    pad.dispose();
  });
});
