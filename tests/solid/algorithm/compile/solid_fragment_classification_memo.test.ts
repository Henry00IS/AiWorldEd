import { describe, it, expect } from 'vitest';
import {
  SolidFragmentClassificationMemo,
  SolidFragmentMemoInterner,
} from '@/solid/algorithm/compile/solid_fragment_classification_memo.js';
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

  describe('shared entry lists', () => {
    const sealed = (interner: SolidFragmentMemoInterner, entries: [number, SurfaceCategory][]) => {
      const memo = new SolidFragmentClassificationMemo();
      for (const [peer, category] of entries) memo.remember(peer, category);
      memo.seal(interner);
      return memo;
    };
    const entriesOf = (memo: SolidFragmentClassificationMemo) => (memo as unknown as { entries: number[] }).entries;

    it('shares one list between memos with identical content', () => {
      const interner = new SolidFragmentMemoInterner();
      const first = sealed(interner, [
        [3, SurfaceCategory.Inside],
        [9, SurfaceCategory.Outside],
      ]);
      const second = sealed(interner, [
        [3, SurfaceCategory.Inside],
        [9, SurfaceCategory.Outside],
      ]);
      const other = sealed(interner, [
        [3, SurfaceCategory.Outside],
        [9, SurfaceCategory.Outside],
      ]);
      expect(entriesOf(second)).toBe(entriesOf(first));
      expect(entriesOf(other)).not.toBe(entriesOf(first));
      expect(second.categoryFor(9)).toBe(SurfaceCategory.Outside);
      expect(other.categoryFor(3)).toBe(SurfaceCategory.Outside);
    });

    it('does not confuse a prefix with a longer list', () => {
      const interner = new SolidFragmentMemoInterner();
      const short = sealed(interner, [[1, SurfaceCategory.Inside]]);
      const long = sealed(interner, [
        [1, SurfaceCategory.Inside],
        [2, SurfaceCategory.Inside],
      ]);
      expect(short.consultedAny([2])).toBe(false);
      expect(long.consultedAny([2])).toBe(true);
    });

    it('copies the shared list before remember or forgetPeers change one memo', () => {
      const interner = new SolidFragmentMemoInterner();
      const a = sealed(interner, [
        [1, SurfaceCategory.Inside],
        [2, SurfaceCategory.Outside],
        [3, SurfaceCategory.Inside],
      ]);
      const b = sealed(interner, [
        [1, SurfaceCategory.Inside],
        [2, SurfaceCategory.Outside],
        [3, SurfaceCategory.Inside],
      ]);
      const c = sealed(interner, [
        [1, SurfaceCategory.Inside],
        [2, SurfaceCategory.Outside],
        [3, SurfaceCategory.Inside],
      ]);
      a.forgetPeers([2]);
      b.remember(2, SurfaceCategory.Inside);
      b.remember(7, SurfaceCategory.Outside);
      a.forgetPeers([99]);
      expect(a.categoryFor(2)).toBeUndefined();
      expect(a.categoryFor(3)).toBe(SurfaceCategory.Inside);
      expect(b.categoryFor(2)).toBe(SurfaceCategory.Inside);
      expect(b.categoryFor(7)).toBe(SurfaceCategory.Outside);
      expect(c.categoryFor(2)).toBe(SurfaceCategory.Outside);
      expect(c.categoryFor(7)).toBeUndefined();
      expect(c.consultedAny([1, 2, 3])).toBe(true);
      const d = sealed(interner, [
        [1, SurfaceCategory.Inside],
        [2, SurfaceCategory.Outside],
        [3, SurfaceCategory.Inside],
      ]);
      expect(d.categoryFor(2)).toBe(SurfaceCategory.Outside);
      expect(d.consultedAny([7])).toBe(false);
    });

    it('does not change a shared list when forgetting a peer it never consulted', () => {
      const interner = new SolidFragmentMemoInterner();
      const a = sealed(interner, [[1, SurfaceCategory.Inside]]);
      const b = sealed(interner, [[1, SurfaceCategory.Inside]]);
      a.forgetPeers([5]);
      expect(entriesOf(a)).toBe(entriesOf(b));
    });
  });
});
