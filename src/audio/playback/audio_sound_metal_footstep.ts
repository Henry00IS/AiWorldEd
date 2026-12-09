import { audioContextHost, type AudioContextHost } from '@/audio/context/audio_context_host.js';
import { audioEffectSoftReverb, type AudioEffectSoftReverb } from '@/audio/effect/audio_effect_soft_reverb.js';
import {
  AudioMetalFootstepVoices,
  type AudioMetalFootstepVoice,
} from '@/audio/playback/audio_metal_footstep_voices.js';
import { occludeAudioSpatialPose } from '@/audio/space/occlusion/audio_space_occluded_pose.js';
import { applyAudioSourceRoom } from '@/audio/space/routing/audio_space_source_room.js';
import {
  audioSpatialBus,
  type AudioSpatialBus,
  type AudioSpatialPlaybackPose,
} from '@/audio/spatial/audio_spatial_bus.js';

/**
 * Ringing partials of a heavy metal sole: frequency (Hz), level and ring time
 * (s).
 */
const METAL_FOOTSTEP_PARTIALS: readonly (readonly [number, number, number])[] = [
  [68, 0.55, 0.42],
  [143, 0.32, 0.3],
  [229, 0.22, 0.2],
  [377, 0.13, 0.14],
  [611, 0.07, 0.09],
];

/** Peak level of the dull strike under the ring. */
const METAL_FOOTSTEP_STRIKE_PEAK = 0.9;

/** Overall level of the clang. */
const METAL_FOOTSTEP_LEVEL = 0.5625;

/** Extra time before a finished clang's nodes are released. */
const METAL_FOOTSTEP_RELEASE_SECONDS = 0.25;

/**
 * Gravity boots foot plant: a deep metallic clang (a few inharmonic ringing
 * partials over a short low strike), heavy and ringing. A clang rings for about
 * half a second, much longer than the soft footstep, so it is not sent through
 * the shared spatial panner, which the next sound moves at once and would
 * zipper the ring. With a pose, each clang takes a pooled voice with its own
 * panner placed once at its start (heard from the opening it comes through when
 * walls hide it) and its own send into the room reverbs, like a lasting
 * source.
 */
export class AudioSoundMetalFootstep {
  private readonly contextHost: AudioContextHost;
  private readonly softReverb: AudioEffectSoftReverb;
  private readonly spatialBus: AudioSpatialBus;
  private readonly voices: AudioMetalFootstepVoices;

  /**
   * Creates a procedural metal footstep player.
   *
   * @param contextHost Shared context host for create/unlock/resume.
   * @param softReverb Soft reverb bus for wet/dry output.
   * @param spatialBus Spatial bus that makes and places the per-clang panners.
   */
  constructor(
    contextHost: AudioContextHost = audioContextHost,
    softReverb: AudioEffectSoftReverb = audioEffectSoftReverb,
    spatialBus: AudioSpatialBus = audioSpatialBus,
  ) {
    this.contextHost = contextHost;
    this.softReverb = softReverb;
    this.spatialBus = spatialBus;
    this.voices = new AudioMetalFootstepVoices(softReverb, spatialBus);
  }

  /**
   * Plays one clang when the audio context runs.
   *
   * @param playbackRate Pitch scale (1 = default; faster steps ring a little
   *   higher).
   * @param gain Level scale (1 = default), clamped to [0, 2].
   * @param pose Where the clang is at. Without it the clang goes through the
   *   shared panner as set by the caller.
   */
  play(playbackRate = 1, gain = 1, pose: AudioSpatialPlaybackPose | null = null): void {
    this.start(playbackRate, gain, (context) =>
      pose ? this.createVoiceOutput(context, pose) : this.softReverb.getInput(context),
    );
  }

  /**
   * Plays the own clang with the listener, not panned (like the own grapple
   * beam). The own feet are right below the ears, so a panner swings each step
   * hard to the left or the right ear by the few centimeters the foot is off
   * center; heard from the listener it stays put. It still rings in the room
   * reverb, at the level a centered panner gives.
   *
   * @param playbackRate Pitch scale (1 = default).
   * @param gain Level scale (1 = default), clamped to [0, 2].
   * @param pose Where the foot is, for the room it rings in.
   */
  playAtListener(playbackRate = 1, gain = 1, pose: AudioSpatialPlaybackPose | null = null): void {
    this.start(playbackRate, gain, (context) => this.createListenerOutput(context, pose));
  }

  /**
   * Starts the partials and the strike into an output built for the clang.
   *
   * @param playbackRate Pitch scale.
   * @param gain Level scale.
   * @param outputFor Builds the output the clang plays into.
   */
  private start(playbackRate: number, gain: number, outputFor: (context: AudioContext) => AudioNode): void {
    const level = Number.isFinite(gain) ? Math.min(2, Math.max(0, gain)) * METAL_FOOTSTEP_LEVEL : 0;
    if (level <= 0) return;
    const context = this.contextHost.ensureContext();
    if (!context || !this.contextHost.prepareOneShot(context)) return;
    const output = outputFor(context);
    const pitch = Math.min(1.2, Math.max(0.85, playbackRate));
    const now = context.currentTime;
    METAL_FOOTSTEP_PARTIALS.forEach(([frequency, partLevel, ring]) =>
      this.schedulePartial(context, output, now, frequency * pitch, partLevel * level, ring),
    );
    this.scheduleStrike(context, output, now, level);
  }

  /**
   * Schedules one ringing partial that strikes at once and fades out.
   *
   * @param context Audio context.
   * @param output Mix target.
   * @param now Start time.
   * @param frequency Frequency in Hz.
   * @param level Peak level.
   * @param ringSeconds Time to fade out.
   */
  private schedulePartial(
    context: AudioContext,
    output: AudioNode,
    now: number,
    frequency: number,
    level: number,
    ringSeconds: number,
  ): void {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(frequency * 1.02, now);
    oscillator.frequency.exponentialRampToValueAtTime(frequency, now + 0.03);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + ringSeconds);
    oscillator.connect(gain);
    gain.connect(output);
    oscillator.start(now);
    oscillator.stop(now + ringSeconds + 0.02);
  }

  /**
   * Builds the output of one clang: a pooled voice whose panner is placed once
   * where the clang is heard from (the opening it comes through when walls hide
   * it), whose dry level is the room's, and whose send rings the room around
   * the foot and its share of the listener's room.
   *
   * @param context Audio context.
   * @param pose Where the clang is.
   * @returns Gain node every source of the clang connects to.
   */
  private createVoiceOutput(context: AudioContext, pose: AudioSpatialPlaybackPose): GainNode {
    const voice = this.voices.acquirePanned(context);
    const spatial = pose.mode === 'spatial3d';
    voice.dry.gain.value = applyAudioSourceRoom(voice.send, pose.sourcePosition, spatial).dryGain;
    if (voice.panner) {
      this.spatialBus.placeSourcePanner(context, voice.panner, occludeAudioSpatialPose(pose));
    }
    this.releaseLater(voice, context);
    return voice.output;
  }

  /**
   * Builds the output of the own clang: a pooled voice straight to the speakers
   * at the room's dry level (scaled to what a centered panner passes per ear)
   * and a send into the room reverbs.
   *
   * @param context Audio context.
   * @param pose Where the foot is, or null for the shared room as it is.
   * @returns Gain node every source of the clang connects to.
   */
  private createListenerOutput(context: AudioContext, pose: AudioSpatialPlaybackPose | null): GainNode {
    const voice = this.voices.acquireListener(context);
    const dryGain = pose
      ? applyAudioSourceRoom(voice.send, pose.sourcePosition, pose.mode === 'spatial3d').dryGain
      : this.softReverb.getDryGain();
    voice.dry.gain.value = dryGain * Math.SQRT1_2;
    this.releaseLater(voice, context);
    return voice.output;
  }

  /**
   * Hands the voice of a clang back to the pool once its longest ring has
   * ended.
   *
   * @param voice Voice to return.
   * @param context Context the voice was built for.
   */
  private releaseLater(voice: AudioMetalFootstepVoice, context: AudioContext): void {
    const releaseMilliseconds = (METAL_FOOTSTEP_PARTIALS[0]![2] + METAL_FOOTSTEP_RELEASE_SECONDS) * 1000;
    globalThis.setTimeout(() => this.voices.release(voice, context), releaseMilliseconds);
  }

  /**
   * Schedules the short low strike of the sole hitting the surface.
   *
   * @param context Audio context.
   * @param output Mix target.
   * @param now Start time.
   * @param level Level scale.
   */
  private scheduleStrike(context: AudioContext, output: AudioNode, now: number, level: number): void {
    const durationSeconds = 0.06;
    const frameCount = Math.max(1, Math.floor(context.sampleRate * durationSeconds));
    const buffer = context.createBuffer(1, frameCount, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < frameCount; index++)
      samples[index] = (Math.random() * 2 - 1) * (1 - index / frameCount);
    const source = context.createBufferSource();
    const lowpass = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = buffer;
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(700, now);
    gain.gain.setValueAtTime(METAL_FOOTSTEP_STRIKE_PEAK * level, now);
    source.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(output);
    source.start(now);
  }
}

/** Shared metal footstep player for the gravity boots. */
export const audioSoundMetalFootstep = new AudioSoundMetalFootstep();
