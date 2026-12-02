import { describe, expect, it } from 'vitest';
import { SolidCompileSlice } from '@/solid/algorithm/compile/solid_compile_slice.js';

/**
 * Builds a slice whose items each take one millisecond on a fake clock.
 *
 * @param count Item count.
 * @returns Slice, the processed items and the finish count.
 */
function sliceBuild(count: number): { slice: SolidCompileSlice; done: number[]; finished: { count: number } } {
  let now = 0;
  const done: number[] = [];
  const finished = { count: 0 };
  const indices = Array.from({ length: count }, (_, index) => index);
  const slice = new SolidCompileSlice(
    indices,
    (index) => {
      now += 1;
      done.push(index);
    },
    () => now,
  );
  slice.phaseAdd(() => {
    finished.count += 1;
  });
  return { slice, done, finished };
}

describe('SolidCompileSlice', () => {
  it('compiles as many items as the budget allows and finishes in a step of its own', () => {
    const { slice, done, finished } = sliceBuild(7);
    expect(slice.step(3)).toBe(false);
    expect(done).toEqual([0, 1, 2]);
    expect(slice.step(3)).toBe(false);
    expect(slice.remaining()).toBe(1);
    expect(slice.step(3)).toBe(false);
    expect(done).toHaveLength(7);
    expect(finished.count).toBe(0);
    expect(slice.step(3)).toBe(true);
    expect(finished.count).toBe(1);
    expect(slice.step(3)).toBe(true);
    expect(finished.count).toBe(1);
  });

  it('runs each finishing phase in a step of its own', () => {
    const { slice, finished } = sliceBuild(1);
    const order: string[] = [];
    slice.phaseAdd(() => order.push('remesh'));
    expect(slice.step(5)).toBe(false);
    expect(slice.step(5)).toBe(false);
    expect(finished.count).toBe(1);
    expect(order).toEqual([]);
    expect(slice.step(5)).toBe(true);
    expect(order).toEqual(['remesh']);
  });

  it('always makes progress, even with no budget', () => {
    const { slice, done } = sliceBuild(2);
    slice.step(0);
    expect(done).toEqual([0]);
  });

  it('drains the rest at once and finishes exactly once', () => {
    const { slice, done, finished } = sliceBuild(5);
    slice.step(1);
    slice.drain();
    slice.drain();
    expect(done).toEqual([0, 1, 2, 3, 4]);
    expect(finished.count).toBe(1);
    expect(slice.isDone()).toBe(true);
  });

  it('runs a budgeted phase over several steps, and a drain finishes it', () => {
    let now = 0;
    const slice = new SolidCompileSlice(
      [],
      () => undefined,
      () => now,
    );
    let pieces = 0;
    const order: string[] = [];
    slice.phaseAddBudgeted((deadline) => {
      while (pieces < 5 && now < deadline) {
        pieces += 1;
        now += 1;
      }
      return pieces >= 5;
    });
    slice.phaseAdd(() => order.push('after'));
    expect(slice.step(2)).toBe(false);
    expect(pieces).toBe(2);
    expect(slice.step(2)).toBe(false);
    expect(pieces).toBe(4);
    slice.drain();
    expect(pieces).toBe(5);
    expect(order).toEqual(['after']);
    expect(slice.isDone()).toBe(true);
  });

  it('does not run a phase twice when it drains its own slice', () => {
    const slice = new SolidCompileSlice(
      [],
      () => undefined,
      () => 0,
    );
    const runs: string[] = [];
    slice.phaseAdd(() => {
      runs.push('first');
      slice.drain();
    });
    slice.phaseAdd(() => runs.push('second'));
    slice.step(1);
    expect(runs).toEqual(['first', 'second']);
    expect(slice.isDone()).toBe(true);
  });
});
