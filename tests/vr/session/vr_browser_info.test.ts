import { describe, expect, it } from 'vitest';
import { VrBreadcrumbs } from '@/vr/session/vr_breadcrumbs.js';
import { vrBrowserCrumbs, vrBrowserHintsDescribe } from '@/vr/session/vr_browser_info.js';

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

describe('vrBrowserCrumbs', () => {
  it('writes the user agent and the full browser versions', async () => {
    const crumbs = crumbsBuild();
    const hints = {
      fullVersionList: [
        { brand: 'Not.A/Brand', version: '99.0.0.0' },
        { brand: 'Google Chrome', version: '156.0.7600.40' },
      ],
      platform: 'Windows',
      platformVersion: '19.0.0',
    };
    const nav = {
      userAgent: 'Mozilla/5.0 Chrome/156.0.0.0',
      userAgentData: { getHighEntropyValues: async () => hints },
    };
    await vrBrowserCrumbs(crumbs, nav);
    expect(crumbs.read()).toEqual([
      '+0 ms browser: Mozilla/5.0 Chrome/156.0.0.0',
      '+0 ms browser versions: Google Chrome 156.0.7600.40 on Windows 19.0.0',
    ]);
  });

  it('writes only the user agent when client hints are missing or fail', async () => {
    const crumbs = crumbsBuild();
    await vrBrowserCrumbs(crumbs, { userAgent: 'Firefox' });
    const failing = { getHighEntropyValues: async () => Promise.reject(new Error('no')) };
    await vrBrowserCrumbs(crumbs, { userAgent: 'Edge', userAgentData: failing });
    expect(crumbs.read()).toEqual([
      '+0 ms browser: Firefox',
      '+0 ms browser: Edge',
      '+0 ms browser versions: not reported',
    ]);
  });

  it('describes empty hints', () => {
    expect(vrBrowserHintsDescribe({})).toBe('unknown on unknown');
  });
});
