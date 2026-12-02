import type * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { VrSessionBackendXr } from '@/vr/session/vr_session_backend_xr.js';
import type { VrSystemHost } from '@/vr/vr_system_host.js';

/**
 * Builds a headset session that can change its visibility.
 *
 * @returns Session and a setter that fires visibilitychange.
 */
function sessionFake(): { session: XRSession; visibilitySet: (state: XRVisibilityState) => void } {
  const target = new EventTarget() as EventTarget & { visibilityState: XRVisibilityState };
  target.visibilityState = 'visible';
  const visibilitySet = (state: XRVisibilityState): void => {
    target.visibilityState = state;
    target.dispatchEvent(new Event('visibilitychange'));
  };
  return { session: target as unknown as XRSession, visibilitySet };
}

describe('VrSessionBackendXr', () => {
  it('reports focus changes until stopped', () => {
    const { session, visibilitySet } = sessionFake();
    const renderer = { setAnimationLoop: vi.fn() } as unknown as THREE.WebGLRenderer;
    const backend = new VrSessionBackendXr({ renderer: () => renderer } as unknown as VrSystemHost, session);
    const listener = vi.fn();
    backend.onVisibility(listener);
    visibilitySet('visible-blurred');
    visibilitySet('visible');
    expect(listener.mock.calls).toEqual([[false], [true]]);
    backend.stop();
    visibilitySet('hidden');
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
