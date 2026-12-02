import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { vrBreadcrumbs } from '@/vr/session/vr_breadcrumbs.js';
import { VR_SESSION_RESUME_STEP_SECONDS } from '@/vr/session/vr_session_pause.js';
import { VR_SYSTEM_ENDED_PAUSED, VrSystem } from '@/vr/vr_system.js';
import {
  VrTestBackend,
  vrTestDesktop,
  vrTestDisposeWatch,
  VrTestFeature,
  type VrTestDesktop,
} from './vr_session_lifecycle_fixture.js';

/**
 * Builds a VR system over a fake editor, with one test feature per session.
 *
 * @returns System, desktop and the features built so far.
 */
function systemBuild(): { system: VrSystem; desktop: VrTestDesktop; features: VrTestFeature[] } {
  const desktop = vrTestDesktop();
  const features: VrTestFeature[] = [];
  const system = new VrSystem(desktop.host, (runtime) => {
    const feature = new VrTestFeature(runtime.layer.helperAdd, runtime.layer.helperRemove);
    features.push(feature);
    return [feature];
  });
  return { system, desktop, features };
}

/**
 * Starts a session on a backend and runs its first frames (warm-up included).
 *
 * @param system VR system.
 * @param backend Backend.
 */
async function sessionStart(system: VrSystem, backend: VrTestBackend): Promise<void> {
  const started = system.startWith(async () => backend);
  await Promise.resolve();
  for (let tries = 0; tries < 20 && system.getState() !== 'running'; tries++) {
    backend.frames(1);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await started;
}

/**
 * Waits for queued microtasks and timers (the end event).
 *
 * @returns Resolves after them.
 */
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Checks the editor got everything back that a session borrowed.
 *
 * @param desktop Fake editor.
 * @param pose Camera position before VR.
 */
function expectDesktopRestored(desktop: VrTestDesktop, pose: THREE.Vector3): void {
  expect(desktop.helpers.size).toBe(0);
  expect(desktop.driven.begin).toBe(desktop.driven.end);
  expect(desktop.overlays.at(-1) ?? true).toBe(true);
  expect(desktop.budgets.at(-1) ?? null).toBeNull();
  expect(desktop.external.at(-1) ?? null).toBeNull();
  expect(desktop.targetWindow.requestAnimationFrame).toBe(desktop.frameRequest);
  expect(desktop.camera.position.distanceTo(pose)).toBeLessThan(1e-9);
  expect(desktop.camera.fov).toBe(60);
}

describe('VR session lifecycle', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('starts, stops and starts again, giving everything back each time', async () => {
    const { system, desktop, features } = systemBuild();
    const pose = desktop.camera.position.clone();
    for (let round = 0; round < 3; round++) {
      const backend = new VrTestBackend();
      await sessionStart(system, backend);
      expect(system.getState()).toBe('running');
      const runtime = system.getRuntime();
      const leftovers = vrTestDisposeWatch(runtime?.helpers ?? new THREE.Group());
      backend.frames(5);
      expect(desktop.helpers.size).toBe(2);
      system.stop();
      await settle();
      expect(system.getState()).toBe('idle');
      expect(backend.stopCount).toBe(1);
      expect(backend.visibility).toBeNull();
      expect(runtime?.helpers.children).toHaveLength(0);
      expect(leftovers()).toEqual([]);
      expectDesktopRestored(desktop, pose);
    }
    expect(features.every((feature) => feature.isDisposed)).toBe(true);
  });

  it('tears down when the headset ends the session', async () => {
    const { system, desktop, features } = systemBuild();
    const pose = desktop.camera.position.clone();
    const backend = new VrTestBackend();
    await sessionStart(system, backend);
    backend.headsetEnd();
    expect(system.getState()).toBe('idle');
    expect(features[0]?.isDisposed).toBe(true);
    expect(desktop.status).toHaveBeenLastCalledWith('VR stopped');
    expectDesktopRestored(desktop, pose);
  });

  it('takes nothing from the editor when the session ends while it opens', async () => {
    const { system, desktop, features } = systemBuild();
    const pose = desktop.camera.position.clone();
    let open = (): void => undefined;
    const backend = new VrTestBackend(new Promise<void>((resolve) => (open = resolve)));
    const started = system.startWith(async () => backend);
    await settle();
    backend.headsetEnd();
    open();
    await started;
    expect(system.getState()).toBe('idle');
    expect(features).toHaveLength(0);
    expect(desktop.driven.begin).toBe(0);
    expectDesktopRestored(desktop, pose);
  });

  it('frees the features and stays idle when the session ends during the warm-up', async () => {
    const { system, desktop, features } = systemBuild();
    const backend = new VrTestBackend();
    const started = system.startWith(async () => backend);
    await settle();
    expect(system.getState()).toBe('starting');
    backend.headsetEnd();
    await started;
    expect(system.getState()).toBe('idle');
    expect(features[0]?.isDisposed).toBe(true);
    expect(desktop.helpers.size).toBe(0);
  });

  it('restores fly controls and camera arrows exactly as they were', async () => {
    const { system, desktop } = systemBuild();
    desktop.viewport.flying = false;
    const backend = new VrTestBackend();
    await sessionStart(system, backend);
    expect(desktop.viewport.widget).toBe(false);
    system.stop();
    await settle();
    expect(desktop.viewport.flying).toBe(false);
    expect(desktop.viewport.widget).toBe(true);
  });

  it('cancels a desktop tool caught mid-operation before taking the input', async () => {
    const { system, desktop } = systemBuild();
    desktop.modalCancel.mockReturnValue(true);
    await sessionStart(system, new VrTestBackend());
    expect(desktop.modalCancel).toHaveBeenCalledTimes(1);
    expect(desktop.status).toHaveBeenCalledWith('Cancelled the desktop tool for VR');
    expect(system.getState()).toBe('running');
    system.stop();
    await settle();
  });
});

describe('VR session focus and hands', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('lets go of held buttons and ignores pinches while the session is not focused', async () => {
    const { system } = systemBuild();
    const backend = new VrTestBackend();
    await sessionStart(system, backend);
    const right = system.getRuntime()?.hands?.right;
    backend.right.useController();
    backend.right.slot.simulate(true);
    backend.right.slot.simulateValues({ trigger: 1 });
    backend.frames(2);
    expect(right?.select.isHeld()).toBe(true);
    backend.visibility?.(false, false);
    backend.frames(1);
    expect(right?.select.isHeld()).toBe(false);
    backend.visibility?.(true, false);
    backend.frames(1);
    expect(right?.select.isHeld()).toBe(true);
    system.stop();
    await settle();
  });

  it('holds the session clock while the headset is inactive and resumes without a jump', async () => {
    const { system, features } = systemBuild();
    const backend = new VrTestBackend();
    await sessionStart(system, backend);
    const feature = features[0];
    backend.frames(2);
    backend.visibility?.(false, true);
    expect(system.getRuntime()?.pause.isPaused()).toBe(true);
    backend.idle(30_000);
    backend.visibility?.(true, false);
    backend.frames(2);
    const steps = feature?.steps ?? [];
    const [before, back, next] = steps.slice(-3);
    expect(system.getState()).toBe('running');
    expect(feature?.resumes).toBe(1);
    expect(back?.deltaSeconds).toBeCloseTo(VR_SESSION_RESUME_STEP_SECONDS);
    expect((back?.nowSeconds ?? 0) - (before?.nowSeconds ?? 0)).toBeCloseTo(VR_SESSION_RESUME_STEP_SECONDS);
    expect(next?.deltaSeconds).toBeCloseTo(1 / 72);
    expect(vrBreadcrumbs.read().join('\n')).toMatch(
      /headset inactive \(session hidden, world held\)[\s\S]*headset active again after \d+\.\d s/,
    );
    system.stop();
    await settle();
  });

  it('holds the own toys while the headset is inactive in a local session', async () => {
    const { system } = systemBuild();
    const backend = new VrTestBackend();
    await sessionStart(system, backend);
    const balls = system.getRuntime()?.player.getBallSystem();
    const frozen = vi.spyOn(balls as NonNullable<typeof balls>, 'setFrozen');
    backend.visibility?.(false, true);
    expect(frozen).toHaveBeenLastCalledWith(true);
    expect(vrBreadcrumbs.last()).toMatch(/headset inactive \(session hidden, world held\)/);
    backend.visibility?.(true, false);
    expect(frozen).toHaveBeenLastCalledWith(false);
    system.stop();
    await settle();
  });

  it('keeps the shared toys running in a collaboration room and only pauses the headset', async () => {
    const { system, features } = systemBuild();
    const backend = new VrTestBackend();
    await sessionStart(system, backend);
    const runtime = system.getRuntime();
    vi.spyOn(runtime?.player as NonNullable<typeof runtime>['player'], 'isNetworked').mockReturnValue(true);
    const balls = runtime?.player.getBallSystem();
    const frozen = vi.spyOn(balls as NonNullable<typeof balls>, 'setFrozen');
    backend.frames(1);
    backend.visibility?.(false, true);
    expect(frozen).not.toHaveBeenCalledWith(true);
    expect(vrBreadcrumbs.last()).toMatch(/headset inactive \(session hidden, room keeps running\)/);
    backend.idle(20_000);
    backend.visibility?.(true, false);
    backend.frames(1);
    expect(features[0]?.resumes).toBe(1);
    expect(features[0]?.steps.at(-1)?.deltaSeconds).toBeCloseTo(VR_SESSION_RESUME_STEP_SECONDS);
    system.stop();
    await settle();
  });

  it('returns to the desktop when the session ends while the headset is inactive, ready to start again', async () => {
    const { system, desktop } = systemBuild();
    const backend = new VrTestBackend();
    await sessionStart(system, backend);
    backend.visibility?.(false, true);
    backend.headsetEnd();
    await settle();
    expect(system.getState()).toBe('idle');
    expect(desktop.status).toHaveBeenLastCalledWith(VR_SYSTEM_ENDED_PAUSED);
    expect(vrBreadcrumbs.last()).toMatch(/session ended while the headset was inactive/);
    const again = new VrTestBackend();
    await sessionStart(system, again);
    expect(system.getState()).toBe('running');
    system.stop();
    await settle();
  });

  it('keeps one hand working while the other loses and regains tracking or switches input', async () => {
    const { system } = systemBuild();
    const backend = new VrTestBackend();
    await sessionStart(system, backend);
    const hands = system.getRuntime()?.hands;
    backend.left.useHands();
    backend.right.useHands();
    backend.frames(3);
    expect(hands?.left.isTracked()).toBe(true);
    backend.left.lose();
    backend.frames(2);
    expect(hands?.left.pose.isValid()).toBe(false);
    expect(hands?.right.isTracked()).toBe(true);
    backend.left.useController();
    backend.frames(2);
    expect(hands?.left.isTracked()).toBe(false);
    backend.left.useHands();
    backend.frames(2);
    expect(hands?.left.isTracked()).toBe(true);
    expect(hands?.right.isTracked()).toBe(true);
    system.stop();
    await settle();
  });
});
