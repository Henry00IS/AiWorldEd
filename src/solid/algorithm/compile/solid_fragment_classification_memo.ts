import type { SurfaceCategory } from '@/solid/types/surface_category.js';

/** Bits of a packed entry that hold the category. */
const SOLID_FRAGMENT_MEMO_CATEGORY_BITS = 3;
/** Mask selecting the category bits of a packed entry. */
const SOLID_FRAGMENT_MEMO_CATEGORY_MASK = (1 << SOLID_FRAGMENT_MEMO_CATEGORY_BITS) - 1;

/**
 * Remembers how one fragment centroid classified against peer brushes, keyed by
 * prepared index. Every remembered category is valid for the peer geometry the
 * peer has now: the caller must {@link forgetPeers} the peers whose geometry
 * changed before it routes the fragment again. While the memo is being filled
 * for the first time it only appends; once sealed it answers lookups by
 * scanning the entry list. Each entry is one small integer, the peer index
 * shifted left and or-ed with the category, so a fragment that consulted dozens
 * of peers holds a short list of numbers rather than three references per
 * peer.
 */
export class SolidFragmentClassificationMemo {
  /**
   * Shared list the one memo currently being filled records into. It keeps its
   * capacity between memos, so slots past the active memo may still hold older
   * entries until overwritten.
   */
  private static readonly recordingScratch: number[] = [];
  /** Whether some unsealed memo is recording into the shared list. */
  private static scratchInUse = false;
  private entries: number[];
  /** Used entries of the list (the shared list keeps its capacity). */
  private entryCount = 0;
  private usesScratch: boolean;
  private sealed = false;

  /**
   * Creates an empty memo. While no other memo is being filled it records into
   * a shared list and takes an exactly sized copy when sealed, so filling
   * allocates no growing arrays; otherwise it records into its own list.
   */
  constructor() {
    const scratch = SolidFragmentClassificationMemo.recordingScratch;
    this.usesScratch = !SolidFragmentClassificationMemo.scratchInUse;
    if (this.usesScratch) {
      SolidFragmentClassificationMemo.scratchInUse = true;
      this.entries = scratch;
    } else {
      this.entries = [];
    }
  }

  /** Switches the memo from first-time filling to answering lookups. */
  seal(): void {
    if (this.usesScratch) {
      this.entries = this.entries.slice(0, this.entryCount);
      SolidFragmentClassificationMemo.scratchInUse = false;
      this.usesScratch = false;
    }
    this.sealed = true;
  }

  /**
   * Returns the remembered category for a peer.
   *
   * @param peerIndex Prepared index of the peer.
   * @returns Remembered category, or undefined when unknown or the memo is not
   *   sealed yet.
   */
  categoryFor(peerIndex: number): SurfaceCategory | undefined {
    if (!this.sealed) {
      return undefined;
    }
    const slot = this.slotOf(peerIndex);
    if (slot < 0) {
      return undefined;
    }
    return (this.entries[slot]! & SOLID_FRAGMENT_MEMO_CATEGORY_MASK) as SurfaceCategory;
  }

  /**
   * Records a classification, replacing an earlier one for the same peer.
   *
   * @param peerIndex Prepared index of the peer.
   * @param category Classification result against the peer's current geometry.
   */
  remember(peerIndex: number, category: SurfaceCategory): void {
    const existing = this.sealed ? this.slotOf(peerIndex) : -1;
    const packed = (peerIndex << SOLID_FRAGMENT_MEMO_CATEGORY_BITS) | category;
    if (existing >= 0) {
      this.entries[existing] = packed;
      return;
    }
    this.entries[this.entryCount++] = packed;
  }

  /**
   * Drops the entries of peers whose geometry changed, so they are classified
   * again the next time the fragment is routed.
   *
   * @param peerIndices Prepared indices of peers that changed.
   */
  forgetPeers(peerIndices: readonly number[]): void {
    if (peerIndices.length === 0 || this.entryCount === 0) {
      return;
    }
    let kept = 0;
    for (let slot = 0; slot < this.entryCount; slot++) {
      const entry = this.entries[slot]!;
      if (peerIndices.includes(entry >> SOLID_FRAGMENT_MEMO_CATEGORY_BITS)) continue;
      this.entries[kept++] = entry;
    }
    if (kept === this.entryCount) {
      return;
    }
    this.entryCount = kept;
    if (!this.usesScratch) {
      this.entries.length = kept;
    }
  }

  /**
   * Returns whether any of the given peers was consulted.
   *
   * @param peerIndices Prepared indices to look for.
   * @returns True when at least one of them has an entry.
   */
  consultedAny(peerIndices: readonly number[]): boolean {
    for (const peerIndex of peerIndices) {
      if (this.slotOf(peerIndex) >= 0) {
        return true;
      }
    }
    return false;
  }

  /**
   * Returns the slot of a peer's entry.
   *
   * @param peerIndex Prepared index of the peer.
   * @returns Slot index, or -1 when the peer has no entry.
   */
  private slotOf(peerIndex: number): number {
    const entries = this.entries;
    for (let slot = 0; slot < this.entryCount; slot++) {
      if (entries[slot]! >> SOLID_FRAGMENT_MEMO_CATEGORY_BITS === peerIndex) {
        return slot;
      }
    }
    return -1;
  }
}
