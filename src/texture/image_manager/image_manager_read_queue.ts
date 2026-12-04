/** How many image files are read into memory at once to make thumbnails. */
export const IMAGE_MANAGER_READS_PARALLEL = 4;

/** A read waiting for its turn. */
interface ImageManagerReadWaiting {
  wanted: () => boolean;
  start: () => Promise<void>;
  skip: () => void;
}

/**
 * Runs reads a few at a time, so scrolling past thousands of tiles never holds
 * more than a few whole files in memory. A read nobody wants any more when its
 * turn comes is skipped.
 */
export class ImageManagerReadQueue {
  private readonly waiting: ImageManagerReadWaiting[] = [];
  private running = 0;

  /**
   * Creates a queue.
   *
   * @param parallel Reads running at once.
   */
  constructor(private readonly parallel = IMAGE_MANAGER_READS_PARALLEL) {}

  /**
   * Runs a read once it is its turn.
   *
   * @param read Reads a file and makes something small of it.
   * @param wanted Tells whether the result is still wanted.
   * @returns Result, or null when it was skipped.
   */
  run<T>(read: () => Promise<T | null>, wanted: () => boolean): Promise<T | null> {
    return new Promise((resolve, reject) => {
      this.waiting.push({ wanted, start: () => read().then(resolve, reject), skip: () => resolve(null) });
      this.pump();
    });
  }

  /** Starts waiting reads while there is room. */
  private pump(): void {
    while (this.running < this.parallel) {
      const next = this.waiting.shift();
      if (next === undefined) return;
      if (next.wanted()) this.start(next);
      else next.skip();
    }
  }

  /**
   * Starts one read and goes on with the next when it ends.
   *
   * @param next Read to start.
   */
  private start(next: ImageManagerReadWaiting): void {
    this.running += 1;
    void next.start().finally(() => {
      this.running -= 1;
      this.pump();
    });
  }
}
