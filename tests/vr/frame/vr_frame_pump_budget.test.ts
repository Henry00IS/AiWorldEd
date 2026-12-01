import { describe, expect, it, vi } from 'vitest';
import { VR_FRAME_PUMP_MAX_HOLD_FRAMES, VrFramePump, vrFramePumpHoldFrames } from '@/vr/frame/vr_frame_pump.js';

describe('VrFramePump budget', () => {
  it('runs deferred tasks first, in order, every flush', () => {
    const pump = new VrFramePump(() => undefined);
    const order: string[] = [];
    pump.request(() => order.push('frame callback'));
    pump.afterFrame(() => order.push('laser down'));
    pump.afterFrame(() => order.push('laser up'));
    pump.flush();
    expect(order).toEqual(['laser down', 'laser up', 'frame callback']);
  });

  it('holds frame callbacks back for a few frames after heavy work, but not tasks', () => {
    let clock = 0;
    const pump = new VrFramePump(
      () => undefined,
      () => clock,
    );
    pump.request(() => {
      clock += 13;
    });
    pump.flush();
    expect(pump.getLastFlushMilliseconds()).toBe(13);
    const light = vi.fn();
    const task = vi.fn();
    pump.request(light);
    pump.afterFrame(task);
    pump.flush();
    pump.flush();
    pump.flush();
    expect(task).toHaveBeenCalledOnce();
    expect(light).not.toHaveBeenCalled();
    expect(pump.getHeldFrameCount()).toBe(3);
    pump.flush();
    expect(light).toHaveBeenCalledOnce();
  });

  it('holds longer for heavier work, up to a limit', () => {
    expect(vrFramePumpHoldFrames(2)).toBe(0);
    expect(vrFramePumpHoldFrames(6)).toBe(1);
    expect(vrFramePumpHoldFrames(500)).toBe(VR_FRAME_PUMP_MAX_HOLD_FRAMES);
  });

  it('runs waiting tasks when the session ends', () => {
    const pump = new VrFramePump(() => undefined);
    pump.install({ requestAnimationFrame: vi.fn(), cancelAnimationFrame: vi.fn() } as unknown as Window);
    const task = vi.fn();
    pump.afterFrame(task);
    pump.uninstall();
    expect(task).toHaveBeenCalledOnce();
  });
});
