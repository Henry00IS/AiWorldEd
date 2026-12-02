import { beforeAll, describe, expect, it, vi } from 'vitest';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { VR_SYSTEM_STALL_END_MILLISECONDS, VrSystem } from '@/vr/vr_system.js';
import { VrTestBackend, vrTestDesktop } from './vr_session_lifecycle_fixture.js';

/**
 * Starts a session on a backend and runs frames until it runs.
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

describe('VR session stall', () => {
  beforeAll(async () => {
    await PhysicsRapierRuntime.ensureLoaded();
  });

  it('ends a stalled session, gives the desktop back and says why', async () => {
    const desktop = vrTestDesktop();
    const system = new VrSystem(desktop.host);
    const backend = new VrTestBackend();
    await sessionStart(system, backend);
    backend.stalled?.('no headset frame within 3 s');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(system.getState()).toBe('idle');
    expect(desktop.driven.begin).toBe(desktop.driven.end);
    expect(system.getLastError()).toMatch(/no headset frame within 3 s.*Reload/);
    expect(desktop.status).toHaveBeenLastCalledWith(system.getLastError());
  });

  it('gives the desktop back even when the headset never confirms the end', async () => {
    const desktop = vrTestDesktop();
    const system = new VrSystem(desktop.host);
    const backend = new VrTestBackend();
    await sessionStart(system, backend);
    backend.isEndHanging = true;
    vi.useFakeTimers();
    try {
      backend.stalled?.('every headset frame fails: boom');
      expect(system.getState()).toBe('running');
      vi.advanceTimersByTime(VR_SYSTEM_STALL_END_MILLISECONDS);
    } finally {
      vi.useRealTimers();
    }
    expect(system.getState()).toBe('idle');
    expect(backend.stopCount).toBe(1);
    expect(desktop.targetWindow.requestAnimationFrame).toBe(desktop.frameRequest);
  });
});
