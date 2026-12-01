import { AudioContextHost } from '@/audio/context/audio_context_host.js';
import { AudioEffectSoftReverb } from '@/audio/effect/audio_effect_soft_reverb.js';
import { AudioSoundMetalFootstep } from '@/audio/playback/audio_sound_metal_footstep.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  asPlaybackAudioContext,
  createPlaybackTestContext,
  latchPlaybackTestClock,
  stubPlaybackAudioWorklet,
  type PlaybackTestContext,
} from './audio_playback_test_context.js';

describe('AudioSoundMetalFootstep', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not throw when AudioContext is unavailable', () => {
    const host = new AudioContextHost(() => null);
    const player = new AudioSoundMetalFootstep(host, new AudioEffectSoftReverb());
    expect(() => player.play()).not.toThrow();
  });

  it('does not start sources while the running clock stays frozen', () => {
    const { player, context } = createMetalFootstepPlayer();
    player.play(1);
    player.play(1.1);
    player.play(0.9);
    expect(context.bufferSource.start).not.toHaveBeenCalled();
    expect(context.oscillator.start).not.toHaveBeenCalled();
  });

  it('starts the ringing partials and the strike after the running clock changes', () => {
    const { player, context, host } = createMetalFootstepPlayer();
    latchPlaybackTestClock(host, context);
    player.play(1);
    expect(context.oscillator.start).toHaveBeenCalledTimes(5);
    expect(context.bufferSource.start).toHaveBeenCalledTimes(1);
  });

  it('strikes 25% quieter than before (level 0.5625 instead of 0.75)', () => {
    const { player, context, host } = createMetalFootstepPlayer();
    latchPlaybackTestClock(host, context);
    player.play(1);
    const strike = context.createGain.mock.results.at(-1)?.value;
    expect(strike?.gain.setValueAtTime).toHaveBeenCalledWith(expect.closeTo(0.9 * 0.5625, 6), expect.any(Number));
  });

  it('stays silent at zero or invalid gain', () => {
    const { player, context, host } = createMetalFootstepPlayer();
    latchPlaybackTestClock(host, context);
    player.play(1, 0);
    player.play(1, Number.NaN);
    expect(context.oscillator.start).not.toHaveBeenCalled();
  });
});

/**
 * Builds a metal footstep player on a running test context.
 *
 * @returns Player, host, and context.
 */
function createMetalFootstepPlayer(): {
  player: AudioSoundMetalFootstep;
  host: AudioContextHost;
  context: PlaybackTestContext;
} {
  stubPlaybackAudioWorklet();
  const context = createPlaybackTestContext('running');
  const host = new AudioContextHost(() => asPlaybackAudioContext(context));
  const player = new AudioSoundMetalFootstep(host, new AudioEffectSoftReverb());
  return { player, host, context };
}
