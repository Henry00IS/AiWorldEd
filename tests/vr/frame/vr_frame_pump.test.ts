import { describe, expect, it, vi } from 'vitest';
import { VrFramePump } from '@/vr/frame/vr_frame_pump.js';

/**
 * Builds a window stand-in with its own frame functions.
 *
 * @returns Window and the spies of its real functions.
 */
function windowFake(): { target: Window; request: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn> } {
  const request = vi.fn(() => 7);
  const cancel = vi.fn();
  const target = { requestAnimationFrame: request, cancelAnimationFrame: cancel } as unknown as Window;
  return { target, request, cancel };
}

describe('VrFramePump', () => {
  it('queues window frame requests while installed and runs them only after the frame', () => {
    const posted: (() => void)[] = [];
    const pump = new VrFramePump((run) => posted.push(run));
    const { target, request } = windowFake();
    pump.install(target);
    const callback = vi.fn();
    target.requestAnimationFrame(callback);
    expect(request).toHaveBeenCalledOnce();
    expect(request).not.toHaveBeenCalledWith(callback);
    expect(pump.getQueuedCount()).toBe(1);
    pump.flushAfterFrame();
    pump.flushAfterFrame();
    expect(posted).toHaveLength(1);
    expect(callback).not.toHaveBeenCalled();
    posted[0]?.();
    expect(callback).toHaveBeenCalledTimes(1);
    expect(pump.getQueuedCount()).toBe(0);
  });

  it('runs callbacks queued during a flush in the next flush', () => {
    const pump = new VrFramePump(() => undefined);
    const order: string[] = [];
    pump.request(() => {
      order.push('first');
      pump.request(() => order.push('second'));
    });
    pump.flush();
    expect(order).toEqual(['first']);
    pump.flush();
    expect(order).toEqual(['first', 'second']);
  });

  it('cancels queued callbacks and keeps going past a throwing one', () => {
    const pump = new VrFramePump(() => undefined);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const skipped = vi.fn();
    const after = vi.fn();
    pump.request(() => {
      throw new Error('boom');
    });
    pump.cancel(pump.request(skipped));
    pump.request(after);
    pump.flush();
    expect(skipped).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('gives the window its functions back and hands pending callbacks over', () => {
    const pump = new VrFramePump(() => undefined);
    const { target, request, cancel } = windowFake();
    pump.install(target);
    const pending = vi.fn();
    target.requestAnimationFrame(pending);
    pump.uninstall();
    expect(target.requestAnimationFrame).toBe(request);
    expect(target.cancelAnimationFrame).toBe(cancel);
    expect(request).toHaveBeenCalledWith(pending);
    expect(pump.isInstalled()).toBe(false);
  });

  it('measures the last flush', () => {
    let clock = 0;
    const pump = new VrFramePump(
      () => undefined,
      () => clock,
    );
    pump.request(() => {
      clock += 4;
    });
    pump.flush();
    expect(pump.getLastFlushMilliseconds()).toBe(4);
  });
});
