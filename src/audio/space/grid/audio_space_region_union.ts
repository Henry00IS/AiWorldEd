/**
 * Most regions one segmentation can create (labels are 16-bit; 0 means none and
 * the top value marks a queued cell).
 */
export const AUDIO_SPACE_REGION_MAXIMUM = 65534;

/**
 * Union-find over watershed regions, with each region's peak clearance and cell
 * count.
 */
export class AudioSpaceRegionUnion {
  private readonly parent = new Uint16Array(AUDIO_SPACE_REGION_MAXIMUM + 1);
  private readonly peak = new Uint8Array(AUDIO_SPACE_REGION_MAXIMUM + 1);
  private readonly size = new Uint32Array(AUDIO_SPACE_REGION_MAXIMUM + 1);
  private count = 0;

  /** Forgets every region. */
  reset(): void {
    this.count = 0;
  }

  /**
   * Creates a region.
   *
   * @param peak Clearance of its first cell.
   * @returns Region id, or 0 when the limit is reached.
   */
  create(peak: number): number {
    if (this.count >= AUDIO_SPACE_REGION_MAXIMUM) {
      return 0;
    }
    const id = ++this.count;
    this.parent[id] = id;
    this.peak[id] = peak;
    this.size[id] = 0;
    return id;
  }

  /**
   * Returns a region's root.
   *
   * @param id Region id.
   * @returns Root id.
   */
  find(id: number): number {
    let node = id;
    while (this.parent[node] !== node) {
      const up = this.parent[node] ?? node;
      this.parent[node] = this.parent[up] ?? up;
      node = up;
    }
    return node;
  }

  /**
   * Joins two roots into the first.
   *
   * @param keep Root that remains.
   * @param absorbed Root joined into it.
   */
  join(keep: number, absorbed: number): void {
    this.parent[absorbed] = keep;
    this.peak[keep] = Math.max(this.peak[keep] ?? 0, this.peak[absorbed] ?? 0);
    this.size[keep] = (this.size[keep] ?? 0) + (this.size[absorbed] ?? 0);
  }

  /**
   * Returns a root's peak clearance.
   *
   * @param root Root id.
   * @returns Peak clearance in cells.
   */
  getPeak(root: number): number {
    return this.peak[root] ?? 0;
  }

  /**
   * Counts one more cell in a root.
   *
   * @param root Root id.
   */
  addCell(root: number): void {
    this.size[root] = (this.size[root] ?? 0) + 1;
  }

  /**
   * Returns a root's cell count.
   *
   * @param root Root id.
   * @returns Cells.
   */
  getSize(root: number): number {
    return this.size[root] ?? 0;
  }
}
