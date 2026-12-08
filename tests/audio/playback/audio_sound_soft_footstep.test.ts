import { AudioContextHost } from '@/audio/context/audio_context_host.js';
import { AudioEffectSoftReverb } from '@/audio/effect/audio_effect_soft_reverb.js';
import { AudioSoundSoftFootstep } from '@/audio/playback/audio_sound_soft_footstep.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  asPlaybackAudioContext,
  createPlaybackTestContext,
  createPlaybackTestSource,
  latchPlaybackTestClock,
  stubPlaybackAudioWorklet,
  type PlaybackTestContext,
} from './audio_playback_test_context.js';

describe('AudioSoundSoftFootstep', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not throw when AudioContext is unavailable', () => {
    const host = new AudioContextHost(() => null);
    const player = new AudioSoundSoftFootstep(host, new AudioEffectSoftReverb());
    expect(() => player.play()).not.toThrow();
  });

  it('does not start sources while the running clock stays frozen', () => {
    const { player, context } = createFootstepPlayer();
    player.play(1);
    player.play(1.1);
    player.play(0.9);
    expect(context.bufferSource.start).not.toHaveBeenCalled();
  });

  it('starts thump and scuff after the running clock changes', () => {
    const { player, context, host } = createFootstepPlayer();
    latchPlaybackTestClock(host, context);
    player.play(1);
    expect(context.bufferSource.start).toHaveBeenCalledTimes(2);
  });

  it('creates no filter or gain nodes per step after the first step', () => {
    const { player, context, host } = createFootstepPlayer();
    latchPlaybackTestClock(host, context);
    player.play(1);
    const filters = context.createBiquadFilter.mock.calls.length;
    const gains = context.createGain.mock.calls.length;
    walkSteps(player, context, 60, 0.32);
    expect(context.createBiquadFilter.mock.calls.length).toBe(filters);
    expect(context.createGain.mock.calls.length).toBe(gains);
    expect(context.createBufferSource.mock.calls.length).toBe(2 * 61);
  });

  it('disconnects every step source once it ends', () => {
    const { player, context, host } = createFootstepPlayer();
    const sources = useFreshSources(context);
    latchPlaybackTestClock(host, context);
    walkSteps(player, context, 5, 0.3);
    sources.forEach((source) => source.onended?.());
    expect(sources).toHaveLength(10);
    sources.forEach((source) => expect(source.disconnect).toHaveBeenCalledTimes(1));
  });

  it('writes the same thump and scuff sweeps and envelopes on reused voices', () => {
    const { player, context, host } = createFootstepPlayer();
    const sources = useFreshSources(context);
    latchPlaybackTestClock(host, context);
    player.play(1.2, 0.5);
    context.currentTime += 0.5;
    player.play(1.2, 0.5);
    const [thump, scuff, nextThump, nextScuff] = sources.map(connectedFilterOf);
    expect(nextThump).toBe(thump);
    expect(nextScuff).toBe(scuff);
    const now = context.currentTime;
    expect(thump?.type).toBe('lowpass');
    expect(thump?.frequency.setValueAtTime).toHaveBeenLastCalledWith(380 * 1.2, now);
    expect(thump?.frequency.exponentialRampToValueAtTime).toHaveBeenLastCalledWith(
      140 * 1.2,
      now + (0.11 / 1.2) * 0.85,
    );
    expect(thump?.Q.setValueAtTime).toHaveBeenLastCalledWith(0.55, now);
    expect(scuff?.type).toBe('bandpass');
    expect(scuff?.frequency.setValueAtTime).toHaveBeenLastCalledWith(900 * 1.2, now);
    expect(scuff?.frequency.exponentialRampToValueAtTime).toHaveBeenLastCalledWith(380 * 1.2, now + (0.07 / 1.2) * 0.9);
    expect(scuff?.Q.setValueAtTime).toHaveBeenLastCalledWith(0.7, now);
  });

  it('writes the same gain envelopes on reused voices', () => {
    const { player, context, host } = createFootstepPlayer();
    const sources = useFreshSources(context);
    latchPlaybackTestClock(host, context);
    player.play(1, 0.5);
    context.currentTime += 0.5;
    player.play(1, 0.5);
    const now = context.currentTime;
    const thumpGain = connectedGainOf(sources[2]);
    const scuffGain = connectedGainOf(sources[3]);
    expect(thumpGain?.gain.setValueAtTime).toHaveBeenLastCalledWith(0.0001, now);
    expect(thumpGain?.gain.exponentialRampToValueAtTime).toHaveBeenNthCalledWith(3, 1.15 * 0.5, now + 0.006);
    expect(thumpGain?.gain.exponentialRampToValueAtTime).toHaveBeenLastCalledWith(0.0001, now + 0.11);
    expect(scuffGain?.gain.exponentialRampToValueAtTime).toHaveBeenNthCalledWith(3, 0.85 * 0.5, now + 0.005);
    expect(scuffGain?.gain.exponentialRampToValueAtTime).toHaveBeenLastCalledWith(0.0001, now + 0.07);
  });

  it('stops each source just after its layer envelope ends', () => {
    const { player, context, host } = createFootstepPlayer();
    const sources = useFreshSources(context);
    latchPlaybackTestClock(host, context);
    player.play(0.8);
    const now = context.currentTime;
    expect(sources[0]?.stop).toHaveBeenCalledWith(now + 0.11 / 0.8 + 0.02);
    expect(sources[1]?.stop).toHaveBeenCalledWith(now + 0.07 / 0.8 + 0.02);
  });

  it('still plays overlapping steps when a step starts before the last one rested', () => {
    const { player, context, host } = createFootstepPlayer();
    latchPlaybackTestClock(host, context);
    player.play(1);
    context.currentTime += 0.05;
    player.play(1);
    expect(context.bufferSource.start).toHaveBeenCalledTimes(4);
    expect(context.createBiquadFilter.mock.calls.length).toBeGreaterThanOrEqual(4);
  });
});

/**
 * Plays steps spaced in context time.
 *
 * @param player Footstep player.
 * @param context Test context whose clock advances.
 * @param count Number of steps.
 * @param spacingSeconds Time between steps.
 */
function walkSteps(
  player: AudioSoundSoftFootstep,
  context: PlaybackTestContext,
  count: number,
  spacingSeconds: number,
): void {
  for (let step = 0; step < count; step++) {
    context.currentTime += spacingSeconds;
    player.play(1);
  }
}

/**
 * Makes the context hand out a fresh source double per step and records them.
 *
 * @param context Test context.
 * @returns Live list of created sources.
 */
function useFreshSources(context: PlaybackTestContext): ReturnType<typeof createPlaybackTestSource>[] {
  const sources: ReturnType<typeof createPlaybackTestSource>[] = [];
  context.createBufferSource.mockImplementation(() => {
    const source = createPlaybackTestSource();
    sources.push(source);
    return source;
  });
  return sources;
}

/** Filter double a source was connected to. */
type ConnectedFilter = ReturnType<PlaybackTestContext['createBiquadFilter']>;

/** Gain double a filter was connected to. */
type ConnectedGain = ReturnType<PlaybackTestContext['createGain']>;

/**
 * Returns the filter a step source was connected to.
 *
 * @param source Source double.
 * @returns Connected filter, or undefined.
 */
function connectedFilterOf(
  source: ReturnType<typeof createPlaybackTestSource> | undefined,
): ConnectedFilter | undefined {
  return source?.connect.mock.calls[0]?.[0] as ConnectedFilter | undefined;
}

/**
 * Returns the gain behind the filter a step source was connected to.
 *
 * @param source Source double.
 * @returns Connected gain, or undefined.
 */
function connectedGainOf(source: ReturnType<typeof createPlaybackTestSource> | undefined): ConnectedGain | undefined {
  return connectedFilterOf(source)?.connect.mock.calls[0]?.[0] as ConnectedGain | undefined;
}

/**
 * Builds a footstep player on a running test context.
 *
 * @returns Player, host, and context.
 */
function createFootstepPlayer(): {
  player: AudioSoundSoftFootstep;
  host: AudioContextHost;
  context: PlaybackTestContext;
} {
  stubPlaybackAudioWorklet();
  const context = createPlaybackTestContext('running');
  const host = new AudioContextHost(() => asPlaybackAudioContext(context));
  const player = new AudioSoundSoftFootstep(host, new AudioEffectSoftReverb());
  return { player, host, context };
}
