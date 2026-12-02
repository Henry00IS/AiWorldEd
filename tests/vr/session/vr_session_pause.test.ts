import { describe, expect, it } from 'vitest';
import { VrBreadcrumbs } from '@/vr/session/vr_breadcrumbs.js';
import {
  VR_SESSION_MAX_STEP_SECONDS,
  VR_SESSION_RESUME_STEP_SECONDS,
  VrSessionPause,
} from '@/vr/session/vr_session_pause.js';

/**
 * Builds a pause clock over a hand-set wall clock.
 *
 * @returns Pause, trail and a wall clock setter.
 */
function pauseBuild(): { pause: VrSessionPause; crumbs: VrBreadcrumbs; wallSet: (ms: number) => void } {
  let wall = 0;
  const now = (): number => wall;
  const crumbs = new VrBreadcrumbs(null, now, () => undefined);
  return { pause: new VrSessionPause(crumbs, now), crumbs, wallSet: (ms) => void (wall = ms) };
}

describe('VrSessionPause', () => {
  it('steps by frame time, capped, and starts at zero', () => {
    const { pause } = pauseBuild();
    expect(pause.step(1000)).toBe(0);
    expect(pause.step(1011)).toBeCloseTo(0.011);
    expect(pause.step(1500)).toBe(VR_SESSION_MAX_STEP_SECONDS);
    expect(pause.nowSeconds(1500)).toBe(1.5);
  });

  it('leaves the hidden time out of the clock and shortens the first frame back', () => {
    const { pause, crumbs, wallSet } = pauseBuild();
    pause.step(1000);
    pause.hide();
    expect(pause.isPaused()).toBe(true);
    wallSet(12_500);
    pause.show();
    expect(pause.isPaused()).toBe(false);
    expect(pause.step(13_000)).toBeCloseTo(VR_SESSION_RESUME_STEP_SECONDS);
    expect(pause.takeResumed()).toBe(true);
    expect(pause.takeResumed()).toBe(false);
    expect(pause.nowSeconds(13_000)).toBeCloseTo(1 + VR_SESSION_RESUME_STEP_SECONDS);
    expect(pause.step(13_011)).toBeCloseTo(0.011);
    expect(crumbs.read()).toEqual([
      '+0 ms headset inactive (session hidden)',
      '+12500 ms headset active again after 12.5 s',
    ]);
  });

  it('ignores repeated hides and shows without a hide', () => {
    const { pause, crumbs } = pauseBuild();
    pause.show();
    pause.hide();
    pause.hide();
    expect(crumbs.read()).toHaveLength(1);
    expect(pause.takeResumed()).toBe(false);
  });
});
