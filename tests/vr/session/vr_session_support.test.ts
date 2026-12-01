import { describe, expect, it } from 'vitest';
import { VR_SUPPORT_MESSAGES, vrSessionSupportCheck } from '@/vr/session/vr_session_support.js';

describe('vrSessionSupportCheck', () => {
  it('explains a missing WebXR and an insecure page', async () => {
    expect((await vrSessionSupportCheck(undefined, true)).state).toBe('no_webxr');
    expect((await vrSessionSupportCheck(undefined, false)).state).toBe('insecure');
  });

  it('reports what the browser answered', async () => {
    const yes = await vrSessionSupportCheck({ isSessionSupported: async () => true }, true);
    expect(yes).toEqual({ state: 'supported', message: VR_SUPPORT_MESSAGES.supported });
    expect((await vrSessionSupportCheck({ isSessionSupported: async () => false }, true)).state).toBe('unsupported');
    const failing = { isSessionSupported: async () => Promise.reject(new Error('no')) };
    expect((await vrSessionSupportCheck(failing, true)).state).toBe('error');
  });
});
