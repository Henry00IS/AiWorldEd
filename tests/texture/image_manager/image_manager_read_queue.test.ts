import { describe, expect, it } from 'vitest';
import { ImageManagerReadQueue } from '@/texture/image_manager/image_manager_read_queue.js';

/** Lets pending promises settle. */
const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('ImageManagerReadQueue', () => {
  it('never runs more reads at once than allowed, and runs them all', async () => {
    const queue = new ImageManagerReadQueue(2);
    let running = 0;
    let most = 0;
    const read = async (): Promise<number> => {
      most = Math.max(most, ++running);
      await flush();
      running -= 1;
      return 1;
    };
    const results = await Promise.all(Array.from({ length: 7 }, () => queue.run(read, () => true)));
    expect(results).toHaveLength(7);
    expect(results.every((result) => result === 1)).toBe(true);
    expect(most).toBe(2);
  });

  it('skips reads nobody wants when their turn comes, and goes on after a failed one', async () => {
    const queue = new ImageManagerReadQueue(1);
    let wanted = true;
    let skippedRan = false;
    const failed = queue.run(
      async () => Promise.reject(new Error('unreadable')),
      () => true,
    );
    const skipped = queue.run(
      async () => (skippedRan = true),
      () => wanted,
    );
    const last = queue.run(
      async () => 'last',
      () => true,
    );
    wanted = false;
    await expect(failed).rejects.toThrow('unreadable');
    await expect(skipped).resolves.toBeNull();
    await expect(last).resolves.toBe('last');
    expect(skippedRan).toBe(false);
  });
});
