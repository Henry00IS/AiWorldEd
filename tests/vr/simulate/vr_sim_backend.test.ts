import { describe, expect, it, vi } from 'vitest';
import { VrRig } from '@/vr/rig/vr_rig.js';
import { VrSimBackend } from '@/vr/simulate/vr_sim_backend.js';
import type { VrSystemHost } from '@/vr/vr_system_host.js';

/**
 * Builds a host whose frames run when the test says.
 *
 * @returns Host and the frame runner.
 */
function hostFake(): { host: VrSystemHost; frames: FrameRequestCallback[]; cancel: ReturnType<typeof vi.fn> } {
  const frames: FrameRequestCallback[] = [];
  const cancel = vi.fn();
  const targetWindow = Object.assign(Object.create(window) as Window, {
    requestAnimationFrame: (callback: FrameRequestCallback) => frames.push(callback),
    cancelAnimationFrame: cancel,
    addEventListener: window.addEventListener.bind(window),
    removeEventListener: window.removeEventListener.bind(window),
  });
  const host = {
    targetWindow,
    renderer: () => ({ domElement: document.createElement('canvas') }),
  } as unknown as VrSystemHost;
  return { host, frames, cancel };
}

describe('VrSimBackend', () => {
  it('runs frames on the browser clock, drives simulated hands and ends when asked', async () => {
    const { host, frames, cancel } = hostFake();
    const element = document.createElement('div');
    const backend = new VrSimBackend(host, element);
    const rig = new VrRig();
    const frame = vi.fn();
    const slots = await backend.start(rig, frame);
    expect(slots.right.isSimulated).toBe(true);
    frames.shift()?.(16);
    expect(frame).toHaveBeenCalledWith(16);
    expect(frames).toHaveLength(1);
    backend.posesUpdate(rig, 1 / 60);
    expect(slots.right.grip.position.y).toBeGreaterThan(1);
    const ended = vi.fn();
    backend.onEnded(ended);
    await backend.end();
    await Promise.resolve();
    expect(ended).toHaveBeenCalledOnce();
    expect(cancel).toHaveBeenCalled();
    frames.shift()?.(32);
    expect(frame).toHaveBeenCalledOnce();
  });
});
