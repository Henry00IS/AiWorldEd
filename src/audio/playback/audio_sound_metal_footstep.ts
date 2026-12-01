import { audioContextHost, type AudioContextHost } from '@/audio/context/audio_context_host.js';
import { audioEffectSoftReverb, type AudioEffectSoftReverb } from '@/audio/effect/audio_effect_soft_reverb.js';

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

/**
 * Gravity boots foot plant: a deep metallic clang (a few inharmonic ringing
 * partials over a short low strike) into the soft reverb bus, like the soft
 * footstep but heavy and ringing.
 */
export class AudioSoundMetalFootstep {
  private readonly contextHost: AudioContextHost;
  private readonly softReverb: AudioEffectSoftReverb;

  /**
   * Creates a procedural metal footstep player.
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
  }

  /**
   * Plays one clang when the audio context runs.
   *
   * @param playbackRate Pitch scale (1 = default; faster steps ring a little
   *   higher).
   * @param gain Level scale (1 = default), clamped to [0, 2].
   */
  play(playbackRate = 1, gain = 1): void {
    const level = Number.isFinite(gain) ? Math.min(2, Math.max(0, gain)) * METAL_FOOTSTEP_LEVEL : 0;
    if (level <= 0) return;
    const context = this.contextHost.ensureContext();
    if (!context || !this.contextHost.prepareOneShot(context)) return;
    const output = this.softReverb.getInput(context);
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
