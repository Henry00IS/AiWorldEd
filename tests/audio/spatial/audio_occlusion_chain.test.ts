import { describe, expect, it, vi } from 'vitest';
import { AudioOcclusionChain, AUDIO_OCCLUSION_OPEN_CUTOFF_HZ } from '@/audio/spatial/audio_occlusion_chain.js';

/**
 * Builds a context double; filters are optional.
 *
 * @param withFilter Whether filters can be created.
 * @returns Context double and the nodes it made.
 */
function createContext(withFilter: boolean) {
  const param = (value: number) => ({
    value,
    setValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  });
  const nodes = {
    gain: { gain: param(1), connect: vi.fn() },
    filter: { type: '', frequency: param(350), connect: vi.fn() },
  };
  const context = {
    currentTime: 2,
    createGain: vi.fn(() => nodes.gain),
    ...(withFilter ? { createBiquadFilter: vi.fn(() => nodes.filter) } : {}),
  };
  return { context: context as unknown as BaseAudioContext, nodes };
}

describe('AudioOcclusionChain', () => {
  it('glides gain and cutoff, clamps them, and ignores non-finite values', () => {
    const { context, nodes } = createContext(true);
    const chain = new AudioOcclusionChain(context, {} as AudioNode);
    expect(chain.input).toBe(nodes.filter);
    chain.apply({ gain: 0.4, cutoffHz: 1200 }, true);
    expect(nodes.filter.frequency.setTargetAtTime).toHaveBeenLastCalledWith(1200, 2, expect.any(Number));
    expect(nodes.gain.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.4, 2, expect.any(Number));
    chain.apply({ gain: Number.NaN, cutoffHz: 1e9 }, false);
    expect(nodes.gain.gain.setValueAtTime).toHaveBeenLastCalledWith(1, 2);
    expect(nodes.filter.frequency.setValueAtTime).toHaveBeenLastCalledWith(AUDIO_OCCLUSION_OPEN_CUTOFF_HZ, 2);
  });

  it('works with gain only when the context has no filters', () => {
    const { context, nodes } = createContext(false);
    const chain = new AudioOcclusionChain(context, {} as AudioNode);
    expect(chain.input).toBe(nodes.gain);
    chain.apply(undefined, false);
    expect(nodes.gain.gain.setValueAtTime).toHaveBeenLastCalledWith(1, 2);
  });
});
