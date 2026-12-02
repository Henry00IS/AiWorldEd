import type * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { VrBreadcrumbs } from '@/vr/session/vr_breadcrumbs.js';
import {
  VR_XR_FRAME_ERROR_LIMIT,
  VR_XR_WATCHDOG_POSE_ROUNDS,
  VrXrFrameLoop,
  type VrXrFrameLoopTimers,
} from '@/vr/session/vr_xr_frame_loop.js';

/** Renderer stand-in recording what was cleared and where. */
interface RendererFake {
  renderer: THREE.WebGLRenderer;
  xrTarget: THREE.WebGLRenderTarget;
  bind: (target: THREE.WebGLRenderTarget | null) => void;
  clears: (THREE.WebGLRenderTarget | null)[];
  gl: { bindFramebuffer: ReturnType<typeof vi.fn>; clear: ReturnType<typeof vi.fn> };
}

/**
 * Builds a renderer whose bound target the test controls (three binds the
 * headset target before each frame that has a pose).
 *
 * @returns Fake.
 */
function rendererFake(): RendererFake {
  const xrTarget = { isXRRenderTarget: true } as unknown as THREE.WebGLRenderTarget;
  let bound: THREE.WebGLRenderTarget | null = null;
  const clears: (THREE.WebGLRenderTarget | null)[] = [];
  const gl = { bindFramebuffer: vi.fn(), clear: vi.fn(), disable: vi.fn(), colorMask: vi.fn(), depthMask: vi.fn() };
  const renderer = {
    getRenderTarget: () => bound,
    setRenderTarget: (target: THREE.WebGLRenderTarget | null) => void (bound = target),
    setScissorTest: vi.fn(),
    setClearColor: vi.fn(),
    clear: () => void clears.push(bound),
    resetState: vi.fn(),
    getContext: () => ({ ...gl, stencilMask: vi.fn(), clearColor: vi.fn(), FRAMEBUFFER: 1 }),
  } as unknown as THREE.WebGLRenderer;
  return { renderer, xrTarget, bind: (target) => void (bound = target), clears, gl };
}

/**
 * Builds hand-driven timers.
 *
 * @returns Timers and a function that fires the pending one.
 */
function timersFake(): { timers: VrXrFrameLoopTimers; fire: () => void; pending: () => number } {
  const runs: (() => void)[] = [];
  const timers: VrXrFrameLoopTimers = { set: (run) => runs.push(run), clear: () => (runs.length = 0) };
  return { timers, fire: () => runs.shift()?.(), pending: () => runs.length };
}

/**
 * Builds a loop over fakes.
 *
 * @param session Session (base layer for frames without a pose).
 * @returns Loop, fakes and the stall spy.
 */
function loopBuild(session = {} as XRSession) {
  const fake = rendererFake();
  const clock = timersFake();
  const onStall = vi.fn();
  const crumbs = new VrBreadcrumbs(
    null,
    () => 0,
    () => undefined,
  );
  const loop = new VrXrFrameLoop(
    () => fake.renderer,
    Object.assign(new EventTarget(), session) as XRSession,
    () => 0x202020,
    onStall,
    crumbs,
    clock.timers,
  );
  return { loop, fake, clock, onStall, crumbs };
}

describe('VrXrFrameLoop', () => {
  it('clears frames the editor did not draw, so the headset still gets them', () => {
    const { loop, fake } = loopBuild();
    loop.start(() => undefined);
    fake.bind(fake.xrTarget);
    loop.callback(0);
    expect(fake.clears).toEqual([fake.xrTarget]);
    expect(loop.getSubmittedCount()).toBe(1);
  });

  it('binds the headset target again for the editor draw and skips the clear', () => {
    const { loop, fake } = loopBuild();
    loop.start(() => {
      fake.bind(null);
      expect(loop.targetBind()).toBe(true);
      expect(fake.renderer.getRenderTarget()).toBe(fake.xrTarget);
      loop.drawnMark();
    });
    fake.bind(fake.xrTarget);
    loop.callback(0);
    expect(fake.clears).toEqual([]);
    expect(loop.getSubmittedCount()).toBe(1);
  });

  it('keeps running past a throwing frame and stalls when every frame fails', () => {
    const { loop, fake, onStall, crumbs } = loopBuild();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    loop.start(() => {
      throw new Error('boom');
    });
    for (let index = 0; index < VR_XR_FRAME_ERROR_LIMIT - 1; index++) {
      fake.bind(fake.xrTarget);
      loop.callback(index);
    }
    expect(fake.clears).toHaveLength(VR_XR_FRAME_ERROR_LIMIT - 1);
    expect(onStall).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledOnce();
    loop.callback(0);
    expect(onStall).toHaveBeenCalledWith('every headset frame fails: boom');
    expect(crumbs.last()).toMatch(/stalled: every headset frame fails/);
    errorSpy.mockRestore();
  });

  it('stalls when no headset frame arrives in time, once', () => {
    const { loop, clock, onStall } = loopBuild();
    loop.start(() => undefined);
    loop.watchdogRestart();
    expect(clock.pending()).toBe(1);
    clock.fire();
    expect(onStall).toHaveBeenCalledWith('no headset frame within 8 s');
  });

  it('waits a few rounds for a head pose, then stalls', () => {
    const { loop, clock, onStall } = loopBuild();
    loop.start(() => undefined);
    loop.callback(0);
    for (let round = 0; round < VR_XR_WATCHDOG_POSE_ROUNDS; round++) clock.fire();
    expect(onStall).not.toHaveBeenCalled();
    clock.fire();
    expect(onStall).toHaveBeenCalledWith('headset frames arrive but none has a pose');
  });

  it('clears the WebGL layer directly on frames without a pose', () => {
    const framebuffer = {} as WebGLFramebuffer;
    const session = { renderState: { baseLayer: { framebuffer } } } as unknown as XRSession;
    const { loop, fake, clock, onStall, crumbs } = loopBuild(session);
    loop.start(() => undefined);
    loop.callback(0);
    expect(fake.gl.bindFramebuffer).toHaveBeenCalledWith(1, framebuffer);
    expect(fake.gl.clear).toHaveBeenCalled();
    expect(crumbs.read()[0]).toBe('+0 ms first headset frame (WebGL layer, no head pose yet)');
    clock.fire();
    expect(onStall).not.toHaveBeenCalled();
  });

  it('counts watchdog time only while the session is shown', () => {
    const session = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    const { loop, clock, onStall } = loopBuild(session as unknown as XRSession);
    const target = (loop as unknown as { session: EventTarget & { visibilityState: string } }).session;
    loop.start(vi.fn());
    target.visibilityState = 'hidden';
    target.dispatchEvent(new Event('visibilitychange'));
    expect(clock.pending()).toBe(0);
    target.visibilityState = 'visible-blurred';
    target.dispatchEvent(new Event('visibilitychange'));
    expect(clock.pending()).toBe(1);
    clock.fire();
    expect(onStall).toHaveBeenCalledOnce();
  });

  it('stops the watchdog when stopped', () => {
    const { loop, clock, onStall } = loopBuild();
    loop.start(() => undefined);
    loop.stop();
    expect(clock.pending()).toBe(0);
    expect(onStall).not.toHaveBeenCalled();
  });
});
