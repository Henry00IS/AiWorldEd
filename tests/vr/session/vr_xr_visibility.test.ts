import { describe, expect, it, vi } from 'vitest';
import { VrBreadcrumbs } from '@/vr/session/vr_breadcrumbs.js';
import type { VrXrFrameLoopTimers } from '@/vr/session/vr_xr_frame_loop.js';
import { VR_XR_HIDDEN_HINT, VrXrVisibilityWatch } from '@/vr/session/vr_xr_visibility.js';

/** Hand-driven timers and clock. */
interface Clock {
  timers: VrXrFrameLoopTimers;
  now: () => number;
  advance: (milliseconds: number) => void;
}

/**
 * Builds timers that fire when the test advances the clock.
 *
 * @returns Clock.
 */
function clockBuild(): Clock {
  let time = 0;
  let pending: { at: number; run: () => void }[] = [];
  const timers: VrXrFrameLoopTimers = {
    set: (run, milliseconds) => {
      const entry = { at: time + milliseconds, run };
      pending.push(entry);
      return entry;
    },
    clear: (handle) => {
      pending = pending.filter((entry) => entry !== handle);
    },
  };
  const advance = (milliseconds: number): void => {
    time += milliseconds;
    const due = pending.filter((entry) => entry.at <= time);
    pending = pending.filter((entry) => entry.at > time);
    due.forEach((entry) => entry.run());
  };
  return { timers, now: () => time, advance };
}

/**
 * Builds a session whose visibility the test sets.
 *
 * @returns Session and a setter that fires visibilitychange.
 */
function sessionFake(): { session: XRSession; set: (state: string) => void } {
  const target = new EventTarget() as EventTarget & { visibilityState: string };
  target.visibilityState = 'visible';
  const set = (state: string): void => {
    target.visibilityState = state;
    target.dispatchEvent(new Event('visibilitychange'));
  };
  return { session: target as unknown as XRSession, set };
}

/**
 * Builds a watch on a fake session with a hand clock and a fixed page state.
 *
 * @returns Parts.
 */
function watchBuild(): {
  fake: ReturnType<typeof sessionFake>;
  clock: Clock;
  crumbs: VrBreadcrumbs;
  hint: ReturnType<typeof vi.fn>;
  watch: VrXrVisibilityWatch;
} {
  const fake = sessionFake();
  const clock = clockBuild();
  const crumbs = new VrBreadcrumbs(null, clock.now, () => undefined);
  const hint = vi.fn();
  const page = { visibility: () => 'visible', hasFocus: () => false };
  const watch = new VrXrVisibilityWatch(fake.session, hint, crumbs, clock.timers, clock.now, page);
  return { fake, clock, crumbs, hint, watch };
}

describe('VrXrVisibilityWatch', () => {
  it('logs the session state with the page visibility and window focus', () => {
    const { fake, crumbs } = watchBuild();
    expect(crumbs.last()).toBe('+0 ms session visibility: visible (page visible, window not focused)');
    fake.set('hidden');
    expect(crumbs.last()).toBe('+0 ms session visibility: hidden (page visible, window not focused)');
  });

  it('logs how long the session was hidden when it is shown again', () => {
    const { fake, clock, crumbs, hint } = watchBuild();
    fake.set('hidden');
    clock.advance(1200);
    fake.set('visible-blurred');
    expect(crumbs.last()).toBe('+1200 ms session shown again after 1200 ms hidden');
    clock.advance(5000);
    expect(hint).not.toHaveBeenCalled();
  });

  it('explains a session the runtime keeps hidden, without ending it', () => {
    const { fake, clock, crumbs, hint } = watchBuild();
    fake.set('hidden');
    clock.advance(3000);
    expect(hint).toHaveBeenCalledWith(VR_XR_HIDDEN_HINT);
    expect(crumbs.last()).toBe('+3000 ms still hidden after 3 s: the runtime holds the session');
  });

  it('stops listening after detach', () => {
    const { fake, clock, crumbs, hint, watch } = watchBuild();
    fake.set('hidden');
    watch.detach();
    const count = crumbs.read().length;
    fake.set('visible');
    clock.advance(5000);
    expect(crumbs.read()).toHaveLength(count);
    expect(hint).not.toHaveBeenCalled();
  });
});
