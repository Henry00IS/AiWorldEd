import { audioContextHost, type AudioContextHost } from '@/audio/context/audio_context_host.js';
import { audioEffectSoftReverb, type AudioEffectSoftReverb } from '@/audio/effect/audio_effect_soft_reverb.js';
import { AudioVoiceFilteredPool } from '@/audio/playback/audio_voice_filtered_pool.js';
import type { AudioVoiceFiltered } from '@/audio/playback/audio_voice_filtered.js';

/** Sound shape of one footstep layer (times at playback rate 1). */
interface FootstepLayerShape {
  filterType: BiquadFilterType;
  durationSeconds: number;
  startFrequency: number;
  endFrequency: number;
  frequencyRampFraction: number;
  q: number;
  peak: number;
  attackSeconds: number;
}

/** Soft low impact that sells boot weight on the floor. */
const FOOTSTEP_BODY_THUMP_LAYER: FootstepLayerShape = Object.freeze({
  filterType: 'lowpass',
  durationSeconds: 0.11,
  startFrequency: 380,
  endFrequency: 140,
  frequencyRampFraction: 0.85,
  q: 0.55,
  peak: 1.15,
  attackSeconds: 0.006,
});

/** Brief mid scuff so the plant is not only a dull thump. */
const FOOTSTEP_SURFACE_SCUFF_LAYER: FootstepLayerShape = Object.freeze({
  filterType: 'bandpass',
  durationSeconds: 0.07,
  startFrequency: 900,
  endFrequency: 380,
  frequencyRampFraction: 0.9,
  q: 0.7,
  peak: 0.85,
  attackSeconds: 0.005,
});

/**
 * Play-mode foot plant: layered low thump + short scuff into the soft reverb
 * bus (same wet/dry routing as other editor SFX, different sound character).
 * Each layer reuses a rested filter-and-gain voice; only the buffer source is
 * new per step.
 */
export class AudioSoundSoftFootstep {
  private readonly contextHost: AudioContextHost;
  private readonly softReverb: AudioEffectSoftReverb;
  private readonly thumpVoices: AudioVoiceFilteredPool;
  private readonly scuffVoices: AudioVoiceFilteredPool;

  /**
   * Creates a procedural footstep player.
   *
   * @param contextHost Shared context host for create/unlock/resume.
   * @param softReverb Soft reverb bus for wet/dry output.
   */
  constructor(
    contextHost: AudioContextHost = audioContextHost,
    softReverb: AudioEffectSoftReverb = audioEffectSoftReverb,
  ) {
    this.contextHost = contextHost;
    this.softReverb = softReverb;
    this.thumpVoices = new AudioVoiceFilteredPool(FOOTSTEP_BODY_THUMP_LAYER.filterType);
    this.scuffVoices = new AudioVoiceFilteredPool(FOOTSTEP_SURFACE_SCUFF_LAYER.filterType);
  }

  /**
   * Ensures the audio context exists and is running. Call from a user gesture
   * so later RAF playback is unlocked.
   */
  unlock(): void {
    this.contextHost.unlock();
  }

  /**
   * Plays one foot plant when the context clock has moved. When the context is
   * not running, resumes it and does not start a source.
   *
   * @param playbackRate Pitch scale (1 = default; higher = faster/lighter
   *   step).
   * @param gain Level scale (1 = default), clamped to [0, 2].
   */
  play(playbackRate = 1, gain = 1): void {
    const level = Number.isFinite(gain) ? Math.min(2, Math.max(0, gain)) : 0;
    if (level <= 0) {
      return;
    }
    const context = this.contextHost.ensureContext();
    if (!context || !this.contextHost.prepareOneShot(context)) {
      return;
    }
    this.scheduleFootstepGraph(context, clampFootstepPlaybackRate(playbackRate), level);
  }

  /**
   * Schedules thump and scuff layers into the reverb input.
   *
   * @param context Running audio context.
   * @param playbackRate Pitch scale.
   * @param level Level scale.
   */
  private scheduleFootstepGraph(context: AudioContext, playbackRate: number, level: number): void {
    const now = context.currentTime;
    const output = this.softReverb.getInput(context);
    this.scheduleLayer(context, now, output, playbackRate, level, FOOTSTEP_BODY_THUMP_LAYER, this.thumpVoices);
    this.scheduleLayer(context, now, output, playbackRate, level, FOOTSTEP_SURFACE_SCUFF_LAYER, this.scuffVoices);
  }

  /**
   * Plays one filtered noise layer through a reused filter-and-gain voice.
   *
   * @param context Audio context.
   * @param now Start time.
   * @param output Mix target.
   * @param playbackRate Pitch scale.
   * @param level Level scale.
   * @param layer Sound shape of the layer.
   * @param voices Voice pool of the layer.
   */
  private scheduleLayer(
    context: AudioContext,
    now: number,
    output: AudioNode,
    playbackRate: number,
    level: number,
    layer: FootstepLayerShape,
    voices: AudioVoiceFilteredPool,
  ): void {
    const durationSeconds = layer.durationSeconds / playbackRate;
    const source = context.createBufferSource();
    source.buffer = this.createNoiseBuffer(context, durationSeconds);
    source.playbackRate.value = playbackRate;
    const stopSeconds = now + durationSeconds + 0.02;
    const voice = voices.claim(context, output, now, stopSeconds);
    shapeFootstepLayerVoice(voice, layer, now, durationSeconds, playbackRate, level);
    voices.start(source, voice, now, stopSeconds);
  }

  /**
   * Builds a short mono noise buffer with a raised-cosine envelope.
   *
   * @param context Audio context.
   * @param durationSeconds Buffer length.
   * @returns Filled noise buffer.
   */
  private createNoiseBuffer(context: AudioContext, durationSeconds: number): AudioBuffer {
    const frameCount = Math.max(1, Math.floor(context.sampleRate * durationSeconds));
    const buffer = context.createBuffer(1, frameCount, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < frameCount; index++) {
      const t = index / frameCount;
      const envelope = Math.sin(Math.PI * Math.min(1, t * 1.15));
      samples[index] = (Math.random() * 2 - 1) * envelope * envelope;
    }
    return buffer;
  }
}

/**
 * Writes one layer's filter sweep and gain envelope onto a voice.
 *
 * @param voice Voice playing the layer.
 * @param layer Sound shape of the layer.
 * @param now Start time.
 * @param durationSeconds Layer length at this playback rate.
 * @param playbackRate Pitch scale.
 * @param level Level scale.
 */
function shapeFootstepLayerVoice(
  voice: AudioVoiceFiltered,
  layer: FootstepLayerShape,
  now: number,
  durationSeconds: number,
  playbackRate: number,
  level: number,
): void {
  const frequency = voice.filter.frequency;
  frequency.setValueAtTime(layer.startFrequency * playbackRate, now);
  frequency.exponentialRampToValueAtTime(
    layer.endFrequency * playbackRate,
    now + durationSeconds * layer.frequencyRampFraction,
  );
  voice.filter.Q.setValueAtTime(layer.q, now);
  const gain = voice.gain.gain;
  gain.setValueAtTime(0.0001, now);
  gain.exponentialRampToValueAtTime(Math.max(0.0002, layer.peak * level), now + layer.attackSeconds);
  gain.exponentialRampToValueAtTime(0.0001, now + durationSeconds);
}

/**
 * Clamps footstep playback rate into a stable pitch band.
 *
 * @param playbackRate Requested rate.
 * @returns Clamped rate.
 */
function clampFootstepPlaybackRate(playbackRate: number): number {
  if (playbackRate < 0.65) {
    return 0.65;
  }
  if (playbackRate > 1.35) {
    return 1.35;
  }
  return playbackRate;
}

/** Shared soft-footstep player for play-mode locomotion. */
export const audioSoundSoftFootstep = new AudioSoundSoftFootstep();
