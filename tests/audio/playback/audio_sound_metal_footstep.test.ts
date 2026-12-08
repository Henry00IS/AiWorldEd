import { AudioContextHost } from '@/audio/context/audio_context_host.js';
import { AudioEffectSoftReverb } from '@/audio/effect/audio_effect_soft_reverb.js';
import { AudioSoundMetalFootstep } from '@/audio/playback/audio_sound_metal_footstep.js';
import * as THREE from 'three';
import type { AudioSpatialBus } from '@/audio/spatial/audio_spatial_bus.js';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import {
  asPlaybackAudioContext,
  createPlaybackTestContext,
  latchPlaybackTestClock,
  stubPlaybackAudioWorklet,
  type PlaybackTestContext,
} from './audio_playback_test_context.js';

describe('AudioSoundMetalFootstep', () => {
  beforeEach(() => vi.useFakeTimers());

  afterEach(() => {
    vi.useRealTimers();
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

  it('gives each clang with a pose its own panner, placed once, and never moves the shared one', () => {
    const { player, context, host, bus } = createMetalFootstepPlayer();
    latchPlaybackTestClock(host, context);
    const pose = { mode: 'spatial3d' as const, camera: null, sourcePosition: new THREE.Vector3(1, 2, 3) };
    player.play(1, 1, pose);
    player.play(1, 1, pose);
    expect(bus.createSourcePanner).toHaveBeenCalledTimes(2);
    expect(bus.placeSourcePanner).toHaveBeenCalledTimes(2);
    expect(bus.placeSourcePanner.mock.calls[0]?.[2]).toBe(pose);
    expect(bus.prepareForPlayback).not.toHaveBeenCalled();
    expect(context.oscillator.start).toHaveBeenCalledTimes(10);
  });

  it('routes a clang with a pose through its panner and the reverb wet send, not the shared dry input', () => {
    const { player, context, host, reverb } = createMetalFootstepPlayer();
    latchPlaybackTestClock(host, context);
    player.play(1, 1, { mode: 'mono', camera: null, sourcePosition: new THREE.Vector3() });
    expect(reverb.getInput).not.toHaveBeenCalled();
    expect(reverb.getWetSendInput).toHaveBeenCalledTimes(1);
  });

  it('releases the panner of a clang after its longest ring', () => {
    const { player, context, host, bus } = createMetalFootstepPlayer();
    latchPlaybackTestClock(host, context);
    player.play(1, 1, { mode: 'mono', camera: null, sourcePosition: new THREE.Vector3() });
    const panner = bus.createSourcePanner.mock.results[0]?.value as { disconnect: Mock };
    expect(panner.disconnect).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(panner.disconnect).toHaveBeenCalledTimes(1);
  });

  it('plays the own clang with the listener: no panner, straight out at the centered level, into the reverb', () => {
    const { player, context, host, bus, reverb } = createMetalFootstepPlayer();
    latchPlaybackTestClock(host, context);
    player.playAtListener(1);
    expect(bus.createSourcePanner).not.toHaveBeenCalled();
    expect(bus.prepareForPlayback).not.toHaveBeenCalled();
    expect(reverb.getInput).not.toHaveBeenCalled();
    expect(reverb.getWetSendInput).toHaveBeenCalledTimes(1);
    const dry = context.createGain.mock.results[1]?.value as { gain: { value: number }; connect: Mock };
    expect(dry.gain.value).toBeCloseTo(new AudioEffectSoftReverb().getDryGain() * Math.SQRT1_2, 6);
    expect(dry.connect).toHaveBeenCalledWith(context.destination);
    expect(context.oscillator.start).toHaveBeenCalledTimes(5);
    vi.advanceTimersByTime(1000);
    expect((dry as unknown as { disconnect: Mock }).disconnect).toHaveBeenCalledTimes(1);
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
  bus: SpatialBusDouble;
  reverb: AudioEffectSoftReverb;
} {
  stubPlaybackAudioWorklet();
  const context = createPlaybackTestContext('running');
  const host = new AudioContextHost(() => asPlaybackAudioContext(context));
  const reverb = new AudioEffectSoftReverb();
  vi.spyOn(reverb, 'getInput');
  vi.spyOn(reverb, 'getWetSendInput');
  const bus = {
    createSourcePanner: vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() })),
    placeSourcePanner: vi.fn(),
    prepareForPlayback: vi.fn(),
  };
  const player = new AudioSoundMetalFootstep(host, reverb, bus as unknown as AudioSpatialBus);
  return { player, host, context, bus, reverb };
}

/** Spatial bus double that records panner creation and placement. */
interface SpatialBusDouble {
  createSourcePanner: Mock;
  placeSourcePanner: Mock;
  prepareForPlayback: Mock;
}
