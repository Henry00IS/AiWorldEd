import type { SurfaceCategory } from '@/solid/types/surface_category.js';

/** Bits of a packed entry that hold the category. */
const SOLID_FRAGMENT_MEMO_CATEGORY_BITS = 3;
/** Mask selecting the category bits of a packed entry. */
const SOLID_FRAGMENT_MEMO_CATEGORY_MASK = (1 << SOLID_FRAGMENT_MEMO_CATEGORY_BITS) - 1;

/**
 * Hands out one shared entry list per distinct memo content. Fragments of the
 * same brush overwhelmingly consult the same peers with the same results, so
 * sealed memos that share a list hold a fraction of the numbers. Lists it hands
 * out are immutable; a memo copies its list before changing it. The owner
 * clears the table when its scope (one subject brush compile) ends, which
 * releases lists no memo uses any more.
 */
export class SolidFragmentMemoInterner {
  private readonly listsByHash = new Map<number, number[][]>();

  /**
   * Returns the shared list holding exactly the first `count` numbers of a
   * list, creating it on first sight.
   *
   * @param source List holding the entries (its length may exceed `count`).
   * @param count Used entries of the list.
   * @returns Shared immutable list of exactly `count` entries.
   */
  intern(source: readonly number[], count: number): number[] {
    let hash = count;
    for (let slot = 0; slot < count; slot++) {
      hash = (Math.imul(hash, 31) + source[slot]!) | 0;
    }
    const bucket = this.listsByHash.get(hash);
    if (bucket) {
      for (const candidate of bucket) {
        if (SolidFragmentMemoInterner.sameEntries(candidate, source, count)) {
          return candidate;
        }
      }
    }
    const created = source.slice(0, count);
    if (bucket) {
      bucket.push(created);
    } else {
      this.listsByHash.set(hash, [created]);
    }
    return created;
  }

  /** Forgets every shared list. Memos that use one keep it. */
  clear(): void {
    this.listsByHash.clear();
  }

  private static sameEntries(candidate: readonly number[], source: readonly number[], count: number): boolean {
    if (candidate.length !== count) {
      return false;
    }
    for (let slot = 0; slot < count; slot++) {
      if (candidate[slot] !== source[slot]) {
        return false;
      }
    }
    return true;
  }
}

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
   * Whether the entry list is shared with other memos and must be copied before
   * a change.
   */
  private sharedEntries = false;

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

  /**
   * Switches the memo from first-time filling to answering lookups.
   *
   * @param interner Optional table to share the entry list through.
   */
  seal(interner?: SolidFragmentMemoInterner): void {
    if (this.usesScratch) {
      if (interner) {
        this.entries = interner.intern(this.entries, this.entryCount);
        this.sharedEntries = true;
      } else {
        this.entries = this.entries.slice(0, this.entryCount);
      }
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
    this.ownEntries();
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
    let first = -1;
    for (let slot = 0; slot < this.entryCount; slot++) {
      if (peerIndices.includes(this.entries[slot]! >> SOLID_FRAGMENT_MEMO_CATEGORY_BITS)) {
        first = slot;
        break;
      }
    }
    if (first < 0) {
      return;
    }
    this.ownEntries();
    let kept = first;
    for (let slot = first + 1; slot < this.entryCount; slot++) {
      const entry = this.entries[slot]!;
      if (peerIndices.includes(entry >> SOLID_FRAGMENT_MEMO_CATEGORY_BITS)) continue;
      this.entries[kept++] = entry;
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

  /** Copies a shared entry list so this memo may change it. */
  private ownEntries(): void {
    if (this.sharedEntries) {
      this.entries = this.entries.slice(0, this.entryCount);
      this.sharedEntries = false;
    }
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
