import { describe, expect, it } from 'vitest';
import {
  AUDIO_SPACE_FRAME_BUDGET_MS,
  AUDIO_SPACE_SLOW_FRAME_BUDGET_MS,
  AUDIO_SPACE_SLOW_FRAME_MS,
  AudioSpaceFrameBudget,
} from '@/audio/space/budget/audio_space_frame_budget.js';

describe('AudioSpaceFrameBudget', () => {
  it('allows work until the normal budget is used up', () => {
    const clock = { now: 0 };
    const budget = new AudioSpaceFrameBudget(() => clock.now);
    budget.begin(16, false);
    clock.now = AUDIO_SPACE_FRAME_BUDGET_MS * 0.9;
    expect(budget.hasTimeLeft()).toBe(true);
    clock.now = AUDIO_SPACE_FRAME_BUDGET_MS;
    expect(budget.hasTimeLeft()).toBe(false);
    expect(budget.getUsedMs()).toBeCloseTo(AUDIO_SPACE_FRAME_BUDGET_MS, 9);
  });

  it('shrinks to the slow-frame budget after a slow frame', () => {
    const clock = { now: 0 };
    const budget = new AudioSpaceFrameBudget(() => clock.now);
    budget.begin(AUDIO_SPACE_SLOW_FRAME_MS + 1, false);
    clock.now = AUDIO_SPACE_SLOW_FRAME_BUDGET_MS;
    expect(budget.hasTimeLeft()).toBe(false);
  });

  it('gives no time at all while the user is editing', () => {
    const budget = new AudioSpaceFrameBudget(() => 0);
    budget.begin(16, true);
    expect(budget.hasTimeLeft()).toBe(false);
  });
});

describe('AudioSpaceFrameBudget.hasTimeLeftWithin', () => {
  it('ends a leading share of the allowance before the whole allowance', () => {
    let now = 0;
    const budget = new AudioSpaceFrameBudget(() => now, 1);
    budget.begin(16, false);
    now = 0.6;
    expect(budget.hasTimeLeftWithin(0.7)).toBe(true);
    now = 0.8;
    expect(budget.hasTimeLeftWithin(0.7)).toBe(false);
    expect(budget.hasTimeLeft()).toBe(true);
    budget.begin(16, true);
    expect(budget.hasTimeLeftWithin(1)).toBe(false);
  });
});
