/**
 * A CSG compile split into steps: the brushes of the update set are compiled a
 * few at a time within a time budget, then the finishing phases (compile
 * bookkeeping, remesh, result assembly) run one per step, so one long compile
 * is spread over several frames. Draining runs everything left at once.
 */
export class SolidCompileSlice {
  private next = 0;
  private readonly phases: (() => void)[] = [];
  private isFinished = false;

  /**
   * Creates a slice.
   *
   * @param indices Work items in order.
   * @param process Compiles one work item.
   * @param clock Milliseconds clock.
   */
  constructor(
    private readonly indices: readonly number[],
    private readonly process: (index: number) => void,
    private readonly clock: () => number = () => performance.now(),
  ) {}

  /**
   * Adds a finishing phase; phases run in order, one per step, after the last
   * item.
   *
   * @param phase Work of the phase.
   */
  phaseAdd(phase: () => void): void {
    this.phases.push(phase);
  }

  /**
   * Compiles items until the budget is used up (always at least one), or once
   * they are all compiled runs the next finishing phase.
   *
   * @param budgetMs Time this step may take.
   * @returns True once the slice finished.
   */
  step(budgetMs: number): boolean {
    if (this.isFinished) return true;
    if (this.next < this.indices.length) {
      const deadline = this.clock() + budgetMs;
      do this.processNext();
      while (this.next < this.indices.length && this.clock() < deadline);
      return false;
    }
    this.phaseNext();
    return this.isFinished;
  }

  /**
   * Compiles everything left and runs every phase now (before any other compile
   * touches the cache).
   */
  drain(): void {
    while (this.next < this.indices.length) this.processNext();
    while (!this.isFinished) this.phaseNext();
  }

  /**
   * Tells whether the slice finished.
   *
   * @returns True after the last phase ran.
   */
  isDone(): boolean {
    return this.isFinished;
  }

  /**
   * Returns how many work items are left.
   *
   * @returns Remaining items.
   */
  remaining(): number {
    return this.indices.length - this.next;
  }

  /** Compiles the next work item. */
  private processNext(): void {
    const index = this.indices[this.next];
    this.next += 1;
    if (index !== undefined) this.process(index);
  }

  /** Runs the next finishing phase, and marks the slice finished after the last. */
  private phaseNext(): void {
    const phase = this.phases.shift();
    if (this.phases.length === 0) this.isFinished = true;
    phase?.();
  }
}
