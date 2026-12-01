import { describe, expect, it } from 'vitest';
import { VrFrameStats } from '@/vr/frame/vr_frame_stats.js';

describe('VrFrameStats', () => {
  it('publishes per-second figures and counts frames over the learned budget', () => {
    const stats = new VrFrameStats();
    const interval = 1000 / 90;
    for (let index = 0; index <= 90; index++) {
      const work = index % 10 === 0 ? 20 : 5;
      stats.frameRecord(index * interval, work, index === 45 ? 3 : 0);
    }
    const snapshot = stats.snapshot();
    expect(snapshot.framesPerSecond).toBeGreaterThan(85);
    expect(snapshot.framesPerSecond).toBeLessThan(95);
    expect(snapshot.frameWorkMaxMilliseconds).toBe(20);
    expect(snapshot.deferredWorkMaxMilliseconds).toBe(3);
    expect(snapshot.slowFrames).toBe(10);
    expect(snapshot.frameWorkAverageMilliseconds).toBeGreaterThan(5);
  });

  it('shows zeros before the first full second', () => {
    const stats = new VrFrameStats();
    stats.frameRecord(0, 3, 0);
    expect(stats.snapshot().framesPerSecond).toBe(0);
  });
});
