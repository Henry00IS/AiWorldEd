import { describe, it, expect } from 'vitest';
import { SolidFragmentClassificationMemo } from '@/solid/algorithm/compile/solid_fragment_classification_memo.js';
import { SurfaceCategory } from '@/solid/types/surface_category.js';

/** SolidFragmentClassificationMemo remembers peer categories of one fragment. */
describe('SolidFragmentClassificationMemo', () => {
  it('answers nothing until sealed, then answers for the remembered peers only', () => {
    const memo = new SolidFragmentClassificationMemo();
    memo.remember(3, SurfaceCategory.Inside);
    expect(memo.categoryFor(3)).toBeUndefined();
    memo.seal();
    expect(memo.categoryFor(3)).toBe(SurfaceCategory.Inside);
    expect(memo.categoryFor(4)).toBeUndefined();
  });

  it('round-trips every category for large peer indices', () => {
    const memo = new SolidFragmentClassificationMemo();
    const categories = [
      SurfaceCategory.Inside,
      SurfaceCategory.Aligned,
      SurfaceCategory.SelfAligned,
      SurfaceCategory.SelfReverseAligned,
      SurfaceCategory.ReverseAligned,
      SurfaceCategory.Outside,
    ];
    categories.forEach((category, offset) => memo.remember(100000 + offset, category));
    memo.seal();
    categories.forEach((category, offset) => expect(memo.categoryFor(100000 + offset)).toBe(category));
    expect(memo.categoryFor(0)).toBeUndefined();
  });

  it('updates an entry in place after sealing and reports consulted peers', () => {
    const memo = new SolidFragmentClassificationMemo();
    memo.remember(5, SurfaceCategory.Outside);
    memo.seal();
    memo.remember(5, SurfaceCategory.Inside);
    expect(memo.categoryFor(5)).toBe(SurfaceCategory.Inside);
    expect(memo.consultedAny([1, 5])).toBe(true);
    expect(memo.consultedAny([1, 2])).toBe(false);
  });

  it('forgets the entries of changed peers and keeps the others', () => {
    const memo = new SolidFragmentClassificationMemo();
    memo.remember(1, SurfaceCategory.Inside);
    memo.remember(2, SurfaceCategory.Outside);
    memo.remember(3, SurfaceCategory.Aligned);
    memo.seal();
    memo.forgetPeers([2, 9]);
    expect(memo.categoryFor(2)).toBeUndefined();
    expect(memo.consultedAny([2])).toBe(false);
    expect(memo.categoryFor(1)).toBe(SurfaceCategory.Inside);
    expect(memo.categoryFor(3)).toBe(SurfaceCategory.Aligned);
    memo.remember(2, SurfaceCategory.Inside);
    expect(memo.categoryFor(2)).toBe(SurfaceCategory.Inside);
    memo.forgetPeers([]);
    expect(memo.categoryFor(1)).toBe(SurfaceCategory.Inside);
  });

  it('keeps the entries of memos filled one after another apart', () => {
    const first = new SolidFragmentClassificationMemo();
    first.remember(1, SurfaceCategory.Inside);
    first.seal();
    const second = new SolidFragmentClassificationMemo();
    second.remember(2, SurfaceCategory.Outside);
    second.seal();
    expect(first.categoryFor(1)).toBe(SurfaceCategory.Inside);
    expect(first.consultedAny([2])).toBe(false);
    expect(second.categoryFor(2)).toBe(SurfaceCategory.Outside);
    expect(second.consultedAny([1])).toBe(false);
  });

  it('keeps the entries of memos filled at the same time apart', () => {
    const outer = new SolidFragmentClassificationMemo();
    const inner = new SolidFragmentClassificationMemo();
    outer.remember(1, SurfaceCategory.Inside);
    inner.remember(2, SurfaceCategory.Outside);
    outer.remember(3, SurfaceCategory.Aligned);
    inner.seal();
    outer.seal();
    expect(outer.consultedAny([2])).toBe(false);
    expect(outer.categoryFor(3)).toBe(SurfaceCategory.Aligned);
    expect(inner.consultedAny([1, 3])).toBe(false);
    expect(inner.categoryFor(2)).toBe(SurfaceCategory.Outside);
  });
});
