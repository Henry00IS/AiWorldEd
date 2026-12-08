import { describe, expect, it } from 'vitest';
import { AUDIO_VOICE_FILTERED_REST_SECONDS } from '@/audio/playback/audio_voice_filtered.js';
import { AudioVoiceFilteredPool } from '@/audio/playback/audio_voice_filtered_pool.js';
import {
  asPlaybackAudioContext,
  createPlaybackTestContext,
  createPlaybackTestSource,
  type PlaybackTestContext,
  type PlaybackTestSource,
} from './audio_playback_test_context.js';

describe('AudioVoiceFilteredPool', () => {
  it('reuses one rested voice for spaced sounds instead of creating nodes', () => {
    const context = createPlaybackTestContext('running');
    const pool = new AudioVoiceFilteredPool('lowpass');
    const output = asPlaybackAudioContext(context).createGain();
    const first = playSpaced(pool, context, output, 0, 0.13);
    const filtersAfterWarmUp = context.createBiquadFilter.mock.calls.length;
    for (let step = 1; step <= 40; step++) {
      expect(playSpaced(pool, context, output, step * 0.3, 0.13)).toBe(first);
    }
    expect(context.createBiquadFilter.mock.calls.length).toBe(filtersAfterWarmUp);
    expect(pool.size()).toBe(1);
  });

  it('does not reuse a voice before it has rested after its sound stops', () => {
    const context = createPlaybackTestContext('running');
    const pool = new AudioVoiceFilteredPool('bandpass');
    const output = asPlaybackAudioContext(context).createGain();
    const first = playSpaced(pool, context, output, 0, 0.1);
    const tooSoon = playSpaced(pool, context, output, 0.1 + AUDIO_VOICE_FILTERED_REST_SECONDS * 0.5, 0.1);
    expect(tooSoon).not.toBe(first);
    const rested = playSpaced(pool, context, output, 0.1 + AUDIO_VOICE_FILTERED_REST_SECONDS, 0.1);
    expect(rested).toBe(first);
  });

  it('sets the filter type once and wires filter to gain to output', () => {
    const context = createPlaybackTestContext('running');
    const pool = new AudioVoiceFilteredPool('bandpass');
    const output = asPlaybackAudioContext(context).createGain();
    const voice = playSpaced(pool, context, output, 0, 0.1);
    expect(voice.filter.type).toBe('bandpass');
    expect(voice.filter.connect).toHaveBeenCalledWith(voice.gain);
    expect(voice.gain.connect).toHaveBeenCalledWith(output);
  });

  it('clears automation from the new start time when a voice is claimed again', () => {
    const context = createPlaybackTestContext('running');
    const pool = new AudioVoiceFilteredPool('lowpass');
    const output = asPlaybackAudioContext(context).createGain();
    playSpaced(pool, context, output, 0, 0.1);
    const voice = playSpaced(pool, context, output, 1, 0.1);
    expect(voice.gain.gain.cancelScheduledValues).toHaveBeenLastCalledWith(1);
    expect(voice.filter.frequency.cancelScheduledValues).toHaveBeenLastCalledWith(1);
    expect(voice.filter.Q.cancelScheduledValues).toHaveBeenLastCalledWith(1);
  });

  it('connects, starts and stops the source and disconnects it once it ends', () => {
    const context = createPlaybackTestContext('running');
    const pool = new AudioVoiceFilteredPool('lowpass');
    const output = asPlaybackAudioContext(context).createGain();
    const source = createPlaybackTestSource();
    const voice = playSource(pool, context, output, source, 2, 2.15);
    expect(source.connect).toHaveBeenCalledWith(voice.filter);
    expect(source.start).toHaveBeenCalledWith(2);
    expect(source.stop).toHaveBeenCalledWith(2.15);
    source.onended?.();
    expect(source.disconnect).toHaveBeenCalledTimes(1);
    expect(voice.filter.disconnect).not.toHaveBeenCalled();
  });

  it('uses temporary voices past the cap and unwires them when their sound ends', () => {
    const context = createPlaybackTestContext('running');
    const pool = new AudioVoiceFilteredPool('lowpass', 2);
    const output = asPlaybackAudioContext(context).createGain();
    const sources = [0, 1, 2].map(() => createPlaybackTestSource());
    const voices = sources.map((source) => playSource(pool, context, output, source, 0, 0.2));
    expect(pool.size()).toBe(2);
    sources.forEach((source) => source.onended?.());
    expect(voices[0]?.filter.disconnect).not.toHaveBeenCalled();
    expect(voices[2]?.filter.disconnect).toHaveBeenCalledTimes(1);
    expect(voices[2]?.gain.disconnect).toHaveBeenCalledTimes(1);
  });

  it('drops and unwires voices built for another context or output', () => {
    const context = createPlaybackTestContext('running');
    const pool = new AudioVoiceFilteredPool('lowpass');
    const firstOutput = asPlaybackAudioContext(context).createGain();
    const old = playSpaced(pool, context, firstOutput, 0, 0.1);
    const nextContext = createPlaybackTestContext('running');
    const nextOutput = asPlaybackAudioContext(nextContext).createGain();
    const fresh = playSpaced(pool, nextContext, nextOutput, 5, 0.1);
    expect(fresh).not.toBe(old);
    expect(old.filter.disconnect).toHaveBeenCalledTimes(1);
    expect(old.gain.disconnect).toHaveBeenCalledTimes(1);
    expect(pool.size()).toBe(1);
  });
});

/**
 * Plays one sound with a fresh source through the pool.
 *
 * @param pool Pool under test.
 * @param context Test context.
 * @param output Mix target.
 * @param nowSeconds Start time.
 * @param lengthSeconds Time until the source stops.
 * @returns Voice used.
 */
function playSpaced(
  pool: AudioVoiceFilteredPool,
  context: PlaybackTestContext,
  output: AudioNode,
  nowSeconds: number,
  lengthSeconds: number,
): ReturnType<AudioVoiceFilteredPool['claim']> {
  return playSource(pool, context, output, createPlaybackTestSource(), nowSeconds, nowSeconds + lengthSeconds);
}

/**
 * Claims a voice and starts a given source through it.
 *
 * @param pool Pool under test.
 * @param context Test context.
 * @param output Mix target.
 * @param source Source double.
 * @param nowSeconds Start time.
 * @param stopSeconds Stop time.
 * @returns Voice used.
 */
function playSource(
  pool: AudioVoiceFilteredPool,
  context: PlaybackTestContext,
  output: AudioNode,
  source: PlaybackTestSource,
  nowSeconds: number,
  stopSeconds: number,
): ReturnType<AudioVoiceFilteredPool['claim']> {
  const voice = pool.claim(asPlaybackAudioContext(context), output, nowSeconds, stopSeconds);
  pool.start(source as unknown as AudioBufferSourceNode, voice, nowSeconds, stopSeconds);
  return voice;
}
