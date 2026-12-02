import { describe, expect, it, vi } from 'vitest';
import { VrBreadcrumbs } from '@/vr/session/vr_breadcrumbs.js';
import { VR_XR_PROBE_ERROR_LIMIT, VrXrSessionProbe } from '@/vr/session/vr_xr_session_probe.js';

/** Session stand-in whose frames the test delivers by hand. */
interface SessionFake {
  session: XRSession;
  deliver: () => void;
  pending: () => number;
  own: XRSession['requestAnimationFrame'];
}

/**
 * Builds a session with its own frame function and events.
 *
 * @returns Fake.
 */
function sessionFake(): SessionFake {
  const target = new EventTarget() as EventTarget & {
    enabledFeatures?: string[];
    visibilityState?: string;
    requestAnimationFrame?: unknown;
    end?: unknown;
  };
  let queue: XRFrameRequestCallback[] = [];
  const own = vi.fn((callback: XRFrameRequestCallback) => queue.push(callback));
  target.requestAnimationFrame = own;
  target.visibilityState = 'visible';
  const deliver = (): void => {
    const run = queue;
    queue = [];
    run.forEach((callback) => callback(0, {} as XRFrame));
  };
  return { session: target as unknown as XRSession, deliver, pending: () => queue.length, own };
}

/**
 * Builds a quiet trail.
 *
 * @returns Trail.
 */
function crumbsBuild(): VrBreadcrumbs {
  return new VrBreadcrumbs(
    null,
    () => 0,
    () => undefined,
  );
}

describe('VrXrSessionProbe', () => {
  it('counts frames asked for and delivered', () => {
    const fake = sessionFake();
    const crumbs = crumbsBuild();
    const probe = new VrXrSessionProbe(fake.session, crumbs);
    const callback = vi.fn();
    fake.session.requestAnimationFrame(callback);
    expect(probe.summary()).toBe('frames asked 1, delivered 0, visibility visible');
    fake.deliver();
    expect(callback).toHaveBeenCalledOnce();
    expect(probe.getDeliveredCount()).toBe(1);
    expect(crumbs.read().join('\n')).toMatch(
      /page asked the session for its first frame[\s\S]*browser delivered XR frame 1/,
    );
  });

  it('reports a throwing frame and keeps the loop asking', () => {
    const fake = sessionFake();
    const crumbs = crumbsBuild();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const probe = new VrXrSessionProbe(fake.session, crumbs);
    fake.session.requestAnimationFrame(() => {
      throw new Error('getViewport failed');
    });
    for (let index = 0; index < VR_XR_PROBE_ERROR_LIMIT + 5; index++) fake.deliver();
    expect(crumbs.read().join('\n')).toMatch(/three.js headset frame failed: getViewport failed/);
    expect(probe.summary()).toMatch(new RegExp(`three.js frame errors ${VR_XR_PROBE_ERROR_LIMIT}`));
    expect(fake.pending()).toBe(0);
    expect(errorSpy).toHaveBeenCalledOnce();
    errorSpy.mockRestore();
  });

  it('logs visibility changes and who ended the session, then lets go', () => {
    const fake = sessionFake();
    const crumbs = crumbsBuild();
    const probe = new VrXrSessionProbe(fake.session, crumbs);
    (fake.session as unknown as { visibilityState: string }).visibilityState = 'hidden';
    fake.session.dispatchEvent(new Event('visibilitychange'));
    expect(crumbs.last()).toMatch(/^\+0 ms session visibility: hidden \(page \w+, window (not )?focused\)$/);
    fake.session.dispatchEvent(new Event('end'));
    expect(crumbs.last()).toMatch(/session end event by the browser or the VR runtime/);
    probe.endRequested();
    fake.session.dispatchEvent(new Event('end'));
    expect(crumbs.last()).toMatch(/after the editor ended it/);
    probe.detach();
    expect(fake.session.requestAnimationFrame).toBe(fake.own);
  });
});
