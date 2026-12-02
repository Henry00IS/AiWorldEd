import { describe, expect, it, vi } from 'vitest';
import { VR_FRAME_PUMP_STALL_MILLISECONDS, VrFramePump } from '@/vr/frame/vr_frame_pump.js';

/**
 * Builds a window whose real animation frames the test fires by hand.
 *
 * @returns Window and a function that runs the pending real frames.
 */
function windowFake(): { target: Window; tick: () => void } {
  let pending: FrameRequestCallback[] = [];
  const target = {
    requestAnimationFrame: (callback: FrameRequestCallback) => pending.push(callback),
    cancelAnimationFrame: vi.fn(),
  } as unknown as Window;
  const tick = (): void => {
    const run = pending;
    pending = [];
    run.forEach((callback) => callback(0));
  };
  return { target, tick };
}

describe('VrFramePump fallback', () => {
  it('runs editor frames on real window frames once headset frames stop', () => {
    let clock = 0;
    const pump = new VrFramePump(
      () => undefined,
      () => clock,
    );
    const { target, tick } = windowFake();
    pump.install(target);
    const callback = vi.fn();
    target.requestAnimationFrame(callback);
    tick();
    expect(callback).not.toHaveBeenCalled();
    clock += VR_FRAME_PUMP_STALL_MILLISECONDS;
    tick();
    expect(callback).toHaveBeenCalledOnce();
    pump.uninstall();
  });

  it('leaves editor frames to the headset while headset frames flow', () => {
    let clock = 0;
    const posted: (() => void)[] = [];
    const pump = new VrFramePump(
      (run) => posted.push(run),
      () => clock,
    );
    const { target, tick } = windowFake();
    pump.install(target);
    const callback = vi.fn();
    target.requestAnimationFrame(callback);
    clock += VR_FRAME_PUMP_STALL_MILLISECONDS - 1;
    tick();
    expect(callback).not.toHaveBeenCalled();
    pump.flushAfterFrame();
    posted.shift()?.();
    expect(callback).toHaveBeenCalledOnce();
    pump.uninstall();
  });

  it('runs frames only on the window clock when the XR clock rides on it (no tight loop)', () => {
    const posted: (() => void)[] = [];
    const pump = new VrFramePump((run) => posted.push(run));
    const { target, tick } = windowFake();
    pump.install(target);
    let xrFrames = 0;
    const polyfillTick = (): void => {
      xrFrames++;
      pump.flushAfterFrame();
      target.requestAnimationFrame(polyfillTick);
    };
    target.requestAnimationFrame(polyfillTick);
    pump.flush();
    expect(pump.isClockCoupledToWindow()).toBe(true);
    for (let index = 0; index < 5; index++) posted.shift()?.();
    expect(xrFrames).toBe(1);
    tick();
    expect(xrFrames).toBe(2);
    pump.uninstall();
  });
});
