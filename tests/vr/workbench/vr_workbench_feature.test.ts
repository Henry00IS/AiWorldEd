import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { EditorWindow } from '@/editor/window/editor_window.js';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { VR_POINTER_NO_MODIFIERS } from '@/vr/pointer/vr_pointer_events.js';
import { VR_TOOLGUN_OWNER, VrToolgunFeature } from '@/vr/workbench/vr_toolgun_feature.js';
import { VrToolgunLoad } from '@/vr/workbench/vr_toolgun_load.js';
import { VR_WORKBENCH_LASER, vrWorkbenchCatalog, vrWorkbenchCategories } from '@/vr/workbench/vr_workbench_catalog.js';
import {
  VR_WORKBENCH_ARROWS,
  VrWorkbenchFeature,
  vrWorkbenchDrawWithin,
  vrWorkbenchPrewarmList,
  vrWorkbenchToolLook,
} from '@/vr/workbench/vr_workbench_feature.js';
import { VR_WORKBENCH_OWNER } from '@/vr/workbench/vr_workbench_grab.js';
import {
  VR_WORKBENCH_BUTTON_HEIGHT,
  VR_WORKBENCH_TABS,
  VR_WORKBENCH_TOP_HEIGHT,
  VR_WORKBENCH_WIDTH,
  vrWorkbenchButtons,
} from '@/vr/workbench/vr_workbench_layout.js';
import {
  VR_WORKBENCH_HANDLE_OFFSET,
  VR_WORKBENCH_LIFT_MAX,
  VR_WORKBENCH_LIFT_MIN,
  vrWorkbenchSummonLift,
} from '@/vr/workbench/vr_workbench_model.js';
import { VrFeatureFixture } from '../vr_feature_fixture.js';
import { vrHandAt, vrIndexAt, vrTestLaser, vrTestTool } from './vr_workbench_test_tools.js';
import { VrInputSettings } from '@/vr/input/vr_input_settings.js';
import { vrBreadcrumbs } from '@/vr/session/vr_breadcrumbs.js';

/**
 * Builds a bench on a fixture with a spying editor.
 *
 * @param fixture Fixture.
 * @returns Bench, load, editor spies and status spy.
 */
function benchBuild(fixture: VrFeatureFixture) {
  const editor = { userSwitchToBoundsTool: vi.fn() };
  const load = new VrToolgunLoad();
  const status = vi.fn();
  const modifiers = { ...VR_POINTER_NO_MODIFIERS };
  const host = {
    editor: () => editor as unknown as EditorWindow,
    toolbarClick: () => true,
    modifiers,
    keyboardToggle: vi.fn(),
    toySelect: vi.fn(),
    layer: fixture.layer,
    load,
    showStatusMessage: status,
    defer: (run: () => void) => run(),
  };
  const bench = new VrWorkbenchFeature(host);
  return { bench, load, editor, status, modifiers, host };
}

/**
 * Pokes a bench button with the right index fingertip, then pulls the finger
 * away.
 *
 * @param fixture Fixture.
 * @param bench Bench.
 * @param match Picks the button by its role.
 */
function poke(
  fixture: VrFeatureFixture,
  bench: VrWorkbenchFeature,
  match: (role: ReturnType<typeof vrWorkbenchButtons>[number]['role']) => boolean,
): void {
  const tile = vrWorkbenchButtons().find((button) => match(button.role));
  const tip = bench.model.root.localToWorld(
    new THREE.Vector3(tile?.x, VR_WORKBENCH_TOP_HEIGHT + VR_WORKBENCH_BUTTON_HEIGHT + 0.002, tile?.z),
  );
  fixture.frame([bench], 1 / 90, () => vrIndexAt(fixture.hands.right, tip));
  fixture.frame([bench], 1 / 90, () => vrIndexAt(fixture.hands.right, tip));
  const away = tip.clone().setY(tip.y + 0.2);
  fixture.frame([bench], 1 / 90, () => vrIndexAt(fixture.hands.right, away));
  fixture.frame([bench], 1 / 90, () => vrIndexAt(fixture.hands.right, away));
}

/**
 * Presses right B for one frame and lets go for the next.
 *
 * @param fixture Fixture.
 * @param features Features.
 */
function pressB(fixture: VrFeatureFixture, features: (VrWorkbenchFeature | VrToolgunFeature)[]): void {
  fixture.buttons('right', { secondaryPressed: true });
  fixture.frame(features);
  fixture.buttons('right', { secondaryPressed: false });
  fixture.frame(features);
}

describe('VrWorkbenchFeature', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('comes out in front of the player at waist height and goes away with B', () => {
    const fixture = new VrFeatureFixture();
    const { bench } = benchBuild(fixture);
    pressB(fixture, [bench]);
    expect(bench.isVisible()).toBe(true);
    expect(bench.model.root.position.z).toBeCloseTo(-0.45);
    expect(bench.model.root.position.y).toBeCloseTo(vrWorkbenchSummonLift(1.6));
    expect(VR_WORKBENCH_TOP_HEIGHT + bench.model.root.position.y).toBeCloseTo(0.9);
    expect(bench.model.root.rotation.y).toBeCloseTo(0);
    pressB(fixture, [bench]);
    expect(bench.isVisible()).toBe(false);
    bench.dispose();
    expect(fixture.helpers.children).not.toContain(bench.model.root);
  });

  it('runs the poked tool through the editor and loads it into the toolgun', () => {
    const fixture = new VrFeatureFixture();
    const { bench, load, editor, status } = benchBuild(fixture);
    pressB(fixture, [bench]);
    const tile = vrWorkbenchButtons()[0];
    const tip = bench.model.root.localToWorld(
      new THREE.Vector3(tile?.x, VR_WORKBENCH_TOP_HEIGHT + VR_WORKBENCH_BUTTON_HEIGHT + 0.002, tile?.z),
    );
    fixture.frame([bench], 1 / 90, () => vrIndexAt(fixture.hands.right, tip));
    fixture.frame([bench], 1 / 90, () => vrIndexAt(fixture.hands.right, tip));
    expect(editor.userSwitchToBoundsTool).toHaveBeenCalledOnce();
    expect(load.get()?.label).toBe('Bounds');
    expect(status).toHaveBeenCalledWith('VR: Bounds');
  });

  it('flips a poked toggle without loading it into the toolgun', () => {
    const fixture = new VrFeatureFixture();
    const { bench, load, modifiers, host } = benchBuild(fixture);
    pressB(fixture, [bench]);
    poke(fixture, bench, (role) => role.kind === 'tool' && role.slot === 0);
    expect(load.get()?.label).toBe('Bounds');
    const categories = vrWorkbenchCategories(vrWorkbenchCatalog(host));
    const laser = categories.indexOf(VR_WORKBENCH_LASER);
    const offset = Math.max(0, laser - VR_WORKBENCH_TABS + 1);
    for (let step = 0; step < offset; step++) poke(fixture, bench, (role) => role.kind === 'tabs' && role.step === 1);
    poke(fixture, bench, (role) => role.kind === 'tab' && role.slot === laser - offset);
    poke(fixture, bench, (role) => role.kind === 'tool' && role.slot === 0);
    expect(modifiers.shiftKey).toBe(true);
    expect(load.get()?.label).toBe('Bounds');
  });

  it('reads the catalog again on the frame after a deferred tool ran, so its tiles follow at once', () => {
    const fixture = new VrFeatureFixture();
    const queue: (() => void)[] = [];
    const read = vi.fn(() => null);
    const bench = new VrWorkbenchFeature({
      ...benchBuild(fixture).host,
      defer: (run: () => void) => queue.push(run),
      modifierEdit: vi.fn(),
      modifierStack: read,
    });
    pressB(fixture, [bench]);
    poke(fixture, bench, (role) => role.kind === 'tool' && role.slot === 0);
    fixture.frame([bench]);
    read.mockClear();
    queue.splice(0).forEach((run) => run());
    fixture.frame([bench]);
    expect(read).toHaveBeenCalledOnce();
  });

  it('is carried by a side handle', () => {
    const fixture = new VrFeatureFixture();
    const { bench } = benchBuild(fixture);
    pressB(fixture, [bench]);
    const handle = bench.model.root.localToWorld(
      new THREE.Vector3(VR_WORKBENCH_WIDTH / 2 + VR_WORKBENCH_HANDLE_OFFSET, VR_WORKBENCH_TOP_HEIGHT - 0.02, 0),
    );
    fixture.buttons('left', { squeeze: 1 });
    fixture.frame([bench], 1 / 90, () => vrHandAt(fixture.hands.left, handle));
    expect(fixture.hands.left.owner).toBe(VR_WORKBENCH_OWNER);
    const moved = handle.clone().add(new THREE.Vector3(0.2, 0.3, -0.1));
    fixture.frame([bench], 1 / 90, () => vrHandAt(fixture.hands.left, moved));
    expect(bench.model.root.position.x).toBeCloseTo(0.2);
    expect(bench.model.root.position.y).toBeCloseTo(VR_WORKBENCH_LIFT_MAX);
    expect(bench.model.legs.position.y).toBeCloseTo(-VR_WORKBENCH_LIFT_MAX);
    expect(bench.model.root.position.z).toBeCloseTo(-0.55);
    fixture.buttons('left', { squeeze: 0 });
    fixture.frame([bench], 1 / 90, () => vrHandAt(fixture.hands.left, moved));
    expect(fixture.hands.left.owner).toBeNull();
    pressB(fixture, [bench]);
    pressB(fixture, [bench]);
    expect(bench.model.root.position.y).toBeCloseTo(VR_WORKBENCH_LIFT_MAX);
  });

  it('stretches its legs to the floor at any height', () => {
    const fixture = new VrFeatureFixture();
    const { bench } = benchBuild(fixture);
    expect(bench.model.liftSet(-1)).toBeCloseTo(VR_WORKBENCH_LIFT_MIN);
    expect(bench.model.liftSet(0.1)).toBeCloseTo(0.1);
    const leg = bench.model.legs.children[0] as THREE.Mesh;
    bench.model.root.position.y = 0.1;
    bench.model.root.updateMatrixWorld(true);
    const bottom = new THREE.Box3().setFromObject(leg).min.y;
    expect(bottom).toBeCloseTo(0);
    expect(vrWorkbenchSummonLift(1.2)).toBeCloseTo(VR_WORKBENCH_LIFT_MIN);
  });

  it('shows disabled and toggled tools differently', () => {
    const tool = vrTestTool('Laser', 'Hold Shift', 'toggle');
    expect(vrWorkbenchToolLook(tool)).toBe('idle');
    expect(vrWorkbenchToolLook({ ...tool, isOn: () => true })).toBe('on');
    expect(vrWorkbenchToolLook({ ...tool, isEnabled: () => false })).toBe('disabled');
    expect(vrWorkbenchToolLook(null)).toBe('empty');
  });

  it('draws labels until the frame budget runs out, then carries on next call', () => {
    let time = 0;
    const drawn: number[] = [];
    const draw = (index: number): void => {
      if (!drawn.includes(index)) time += 2;
      drawn.push(index);
    };
    expect(vrWorkbenchDrawWithin(5, draw, 5, () => time)).toBe(false);
    expect(drawn).toEqual([0, 1]);
    expect(vrWorkbenchDrawWithin(5, draw, 5, () => time)).toBe(false);
    expect(vrWorkbenchDrawWithin(5, draw, 5, () => time)).toBe(true);
    expect(new Set(drawn).size).toBe(5);
    expect(vrWorkbenchDrawWithin(0, draw, 5, () => time)).toBe(true);
  });

  it('stops before one more slow label would overrun the budget', () => {
    let time = 0;
    const drawn: number[] = [];
    const draw = (index: number): void => {
      time += 2;
      drawn.push(index);
    };
    expect(vrWorkbenchDrawWithin(5, draw, 3, () => time)).toBe(false);
    expect(drawn).toEqual([0]);
  });

  it('caps the labels painted per call, counting only real paints', () => {
    const painted: number[] = [];
    const draw = (index: number): boolean => {
      if (painted.includes(index) || index % 2 === 1) return false;
      painted.push(index);
      return true;
    };
    expect(vrWorkbenchDrawWithin(8, draw, Infinity, () => 0, 2)).toBe(false);
    expect(painted).toEqual([0, 2]);
    expect(vrWorkbenchDrawWithin(8, draw, Infinity, () => 0, 2)).toBe(false);
    expect(vrWorkbenchDrawWithin(8, draw, Infinity, () => 0, 2)).toBe(true);
    expect(painted).toEqual([0, 2, 4, 6]);
  });

  it('lists every tab and tile label for warming, tabs first', () => {
    const tools = [vrTestTool('Tools', 'Move', 'mode'), vrTestTool('Edit', 'Undo', 'action')];
    const list = vrWorkbenchPrewarmList(vrWorkbenchButtons(), tools);
    expect(list.map((item) => item.text).reverse()).toEqual(['Tools', 'Edit', 'Move', 'Undo']);
    expect(list.every((item) => item.index >= 0)).toBe(true);
  });

  it('points the next-page arrow away from the player, where the rows continue', () => {
    const buttons = vrWorkbenchButtons();
    const z = (step: number): number =>
      buttons.find((button) => button.role.kind === 'page' && button.role.step === step)?.z ?? 0;
    const rows = buttons.filter((button) => button.role.kind === 'tool').map((button) => button.z);
    expect(rows[rows.length - 1]).toBeLessThan(rows[0] ?? 0);
    expect(buttons.find((button) => button.role.kind === 'tab')?.z).toBeGreaterThan(rows[0] ?? 0);
    expect(z(1)).toBeLessThan(z(-1));
    expect([VR_WORKBENCH_ARROWS['page:1'], VR_WORKBENCH_ARROWS['page:-1']]).toEqual(['▲', '▼']);
  });

  it('lights the tool mode loaded in the toolgun, never a loaded action', () => {
    const move = vrTestTool('Tools', 'Move', 'mode');
    const undo = vrTestTool('Toolbar', 'Undo', 'action');
    expect(vrWorkbenchToolLook(move, move)).toBe('on');
    expect(vrWorkbenchToolLook(move, vrTestTool('Tools', 'Rotate', 'mode'))).toBe('idle');
    expect(vrWorkbenchToolLook(undo, undo)).toBe('idle');
  });
});

/**
 * Builds a toolgun with a fixed selection description and given input choices.
 *
 * @param fixture Fixture.
 * @param bench Bench.
 * @param laser Laser.
 * @param load Loaded tool.
 * @param settings Input choices.
 * @returns Gun.
 */
function vrTestGun(
  fixture: VrFeatureFixture,
  bench: VrWorkbenchFeature,
  laser: ReturnType<typeof vrTestLaser>,
  load: VrToolgunLoad,
  settings: VrInputSettings,
): VrToolgunFeature {
  const describe = (): string => '"Brush"';
  return new VrToolgunFeature(
    bench,
    laser,
    load,
    fixture.layer,
    vi.fn(),
    (run) => run(),
    () => false,
    () => false,
    describe,
    settings,
  );
}

/**
 * Takes the gun from the bench with the right grip and lets the grip open.
 *
 * @param fixture Fixture.
 * @param bench Bench.
 * @param features Features.
 */
function vrTestGunTake(
  fixture: VrFeatureFixture,
  bench: VrWorkbenchFeature,
  features: (VrWorkbenchFeature | VrToolgunFeature)[],
): void {
  pressB(fixture, features);
  const rest = new THREE.Vector3();
  bench.holsterWorld(rest, new THREE.Quaternion());
  fixture.buttons('right', { squeeze: 1 });
  fixture.frame(features, 1 / 90, () => vrHandAt(fixture.hands.right, rest));
  fixture.buttons('right', { squeeze: 0 });
  fixture.frame(features);
}

describe('VrToolgunFeature grip and shots', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('stays in the hand after the grip opens and goes back on the next squeeze (toggle grip)', () => {
    const fixture = new VrFeatureFixture();
    const { bench, load } = benchBuild(fixture);
    const laser = vrTestLaser();
    const gun = vrTestGun(fixture, bench, laser, load, new VrInputSettings(null));
    const features = [bench, gun];
    vrTestGunTake(fixture, bench, features);
    expect(gun.isHeld()).toBe(true);
    expect(fixture.hands.right.owner).toBe(VR_TOOLGUN_OWNER);
    fixture.buttons('right', { squeeze: 1 });
    fixture.frame(features);
    expect(gun.isHeld()).toBe(false);
    expect(laser.emitter).toBeNull();
    expect(fixture.hands.right.owner).toBe(VR_TOOLGUN_OWNER);
    fixture.buttons('right', { squeeze: 0 });
    fixture.frame(features);
    expect(fixture.hands.right.owner).toBeNull();
    expect(gun.isHeld()).toBe(false);
    gun.dispose();
    bench.dispose();
  });

  it('fired at a brush, a selection action picks the brush first and leaves a breadcrumb', () => {
    const fixture = new VrFeatureFixture();
    const { bench, load } = benchBuild(fixture);
    const laser = vrTestLaser(3.14);
    const gun = vrTestGun(fixture, bench, laser, load, new VrInputSettings(null));
    const features = [bench, gun];
    vrTestGunTake(fixture, bench, features);
    const subtract = vrTestTool('Brush', 'Brush: Subtract');
    load.set(subtract);
    fixture.buttons('right', { trigger: 1 });
    fixture.frame(features);
    expect(laser.aimClickRequest).toHaveBeenCalledOnce();
    expect(subtract.run).toHaveBeenCalledOnce();
    expect(vrBreadcrumbs.read().at(-1)).toMatch(
      /toolgun fired Brush: Subtract at 3\.1 m \(picked it\) on "Brush": ran$/,
    );
    gun.dispose();
    bench.dispose();
  });

  it('fires Undo without clicking the scene (it keeps the selection)', () => {
    const fixture = new VrFeatureFixture();
    const { bench, load } = benchBuild(fixture);
    const laser = vrTestLaser(2);
    const gun = vrTestGun(fixture, bench, laser, load, new VrInputSettings(null));
    const features = [bench, gun];
    vrTestGunTake(fixture, bench, features);
    const undo = vrTestTool('Quick', 'Undo');
    load.set(undo);
    fixture.buttons('right', { trigger: 1 });
    fixture.frame(features);
    expect(laser.aimClickRequest).not.toHaveBeenCalled();
    expect(undo.run).toHaveBeenCalledOnce();
    expect(vrBreadcrumbs.read().at(-1)).toMatch(/toolgun fired Undo on "Brush": ran$/);
    gun.dispose();
    bench.dispose();
  });
});

describe('VrToolgunFeature', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('is taken from the bench, carries the laser and fires a loaded action', () => {
    const fixture = new VrFeatureFixture();
    const { bench, load } = benchBuild(fixture);
    const laser = vrTestLaser();
    const settings = new VrInputSettings(null);
    settings.toolgunGripSet('hold');
    const gun = vrTestGun(fixture, bench, laser, load, settings);
    const features = [bench, gun];
    pressB(fixture, features);
    const rest = new THREE.Vector3();
    bench.holsterWorld(rest, new THREE.Quaternion());
    fixture.buttons('right', { squeeze: 1 });
    fixture.frame(features, 1 / 90, () => vrHandAt(fixture.hands.right, rest));
    expect(fixture.hands.right.owner).toBe(VR_TOOLGUN_OWNER);
    expect(laser.emitter).not.toBeNull();
    expect(laser.carrier).toBe(VR_TOOLGUN_OWNER);
    const action = vrTestTool('Add', 'Cube');
    load.set(action);
    fixture.handPlace('right', new THREE.Vector3(0.3, 1.1, -0.2));
    fixture.buttons('right', { squeeze: 1, trigger: 1 });
    fixture.frame(features);
    expect(action.run).toHaveBeenCalledOnce();
    expect(laser.suppressClicks).toBe(true);
    const held = fixture.helpers.getObjectByName('VR Toolgun')?.position ?? new THREE.Vector3();
    expect(held.x).toBeCloseTo(0.3 - 0.022);
    expect(held.y).toBeCloseTo(1.1);
    expect(held.z).toBeCloseTo(-0.2 - 0.021);
    fixture.buttons('right', { squeeze: 0, trigger: 0 });
    fixture.frame(features);
    expect(fixture.hands.right.owner).toBeNull();
    expect(laser.emitter).toBeNull();
    expect(laser.suppressClicks).toBe(false);
    gun.dispose();
    bench.dispose();
  });

  it('Holds the firing press back, then lets the next press confirm the editor tool it started', () => {
    const fixture = new VrFeatureFixture();
    const { bench, load } = benchBuild(fixture);
    const laser = vrTestLaser();
    let isBusy = false;
    const gun = new VrToolgunFeature(
      bench,
      laser,
      load,
      fixture.layer,
      vi.fn(),
      (run) => run(),
      () => isBusy,
    );
    const features = [bench, gun];
    pressB(fixture, features);
    const rest = new THREE.Vector3();
    bench.holsterWorld(rest, new THREE.Quaternion());
    fixture.buttons('right', { squeeze: 1 });
    fixture.frame(features, 1 / 90, () => vrHandAt(fixture.hands.right, rest));
    const action = vrTestTool('Face', 'Extrude Faces');
    load.set(action);
    fixture.buttons('right', { squeeze: 1, trigger: 1 });
    fixture.frame(features);
    expect(action.run).toHaveBeenCalledOnce();
    isBusy = true;
    fixture.frame(features);
    expect(laser.suppressClicks).toBe(true);
    fixture.buttons('right', { squeeze: 1, trigger: 0 });
    fixture.frame(features);
    expect(laser.suppressClicks).toBe(false);
    fixture.buttons('right', { squeeze: 1, trigger: 1 });
    fixture.frame(features);
    expect(action.run).toHaveBeenCalledOnce();
    expect(laser.suppressClicks).toBe(false);
    gun.dispose();
    bench.dispose();
  });

  it('Shows Working on the display while the editor computes a fired tool, then ticks the hand', () => {
    const fixture = new VrFeatureFixture();
    const { bench, load } = benchBuild(fixture);
    const laser = vrTestLaser();
    let isWorking = false;
    const gun = new VrToolgunFeature(
      bench,
      laser,
      load,
      fixture.layer,
      vi.fn(),
      (run) => run(),
      () => false,
      () => isWorking,
    );
    const features = [bench, gun];
    pressB(fixture, features);
    const rest = new THREE.Vector3();
    bench.holsterWorld(rest, new THREE.Quaternion());
    fixture.buttons('right', { squeeze: 1 });
    fixture.frame(features, 1 / 90, () => vrHandAt(fixture.hands.right, rest));
    const glow = gunGlowMaterial(fixture);
    const idleColor = glow.color.getHex();
    isWorking = true;
    fixture.frame(features, 0.1);
    fixture.frame(features, 0.1);
    expect(glow.color.getHex()).not.toBe(idleColor);
    const pulses = fixture.hapticPulses('right');
    isWorking = false;
    fixture.frame(features);
    expect(glow.color.getHex()).toBe(idleColor);
    expect(fixture.hapticPulses('right')).toBe(pulses + 1);
    gun.dispose();
    bench.dispose();
  });
});

/**
 * Finds the toolgun's glowing emitter material.
 *
 * @param fixture Feature fixture.
 * @returns Emitter material.
 */
function gunGlowMaterial(fixture: VrFeatureFixture): THREE.MeshBasicMaterial {
  const gun = fixture.helpers.getObjectByName('VR Toolgun');
  const glows: THREE.MeshBasicMaterial[] = [];
  gun?.traverse((child) => {
    if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshBasicMaterial && !child.material.map) {
      if (!child.material.transparent) glows.push(child.material);
    }
  });
  const glow = glows[0];
  if (!glow) throw new Error('toolgun has no glow');
  return glow;
}
