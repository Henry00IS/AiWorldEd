import { writeAudioEffectParam } from '@/audio/effect/audio_effect_param_ramp.js';

/** Cutoff of an unobstructed direct sound (hertz). */
export const AUDIO_OCCLUSION_OPEN_CUTOFF_HZ = 20000;

/** How a direct sound is dimmed and muffled on its way to the listener. */
export interface AudioSpatialOcclusion {
  /** Linear gain in [0, 1]. */
  gain: number;
  /** Low-pass cutoff in hertz. */
  cutoffHz: number;
}

/** Occlusion of a sound with nothing in the way. */
export const AUDIO_SPATIAL_OCCLUSION_CLEAR: Readonly<AudioSpatialOcclusion> = {
  gain: 1,
  cutoffHz: AUDIO_OCCLUSION_OPEN_CUTOFF_HZ,
};

/**
 * Low-pass and gain after a panner that dim and muffle the direct sound when
 * walls or openings stand between it and the listener. Contexts without filters
 * (older test doubles) get the gain only.
 */
export class AudioOcclusionChain {
  /** Node the panner connects to. */
  readonly input: AudioNode;
  private readonly context: BaseAudioContext;
  private readonly filter: BiquadFilterNode | null;
  private readonly gain: GainNode;

  /**
   * Builds the chain into a destination.
   *
   * @param context Audio context.
   * @param destination Node the chain feeds.
   */
  constructor(context: BaseAudioContext, destination: AudioNode) {
    this.context = context;
    this.gain = context.createGain();
    this.gain.connect(destination);
    this.filter = typeof context.createBiquadFilter === 'function' ? context.createBiquadFilter() : null;
    if (this.filter) {
      this.filter.type = 'lowpass';
      this.filter.frequency.value = AUDIO_OCCLUSION_OPEN_CUTOFF_HZ;
      this.filter.connect(this.gain);
    }
    this.input = this.filter ?? this.gain;
  }

  /**
   * Applies an occlusion, or clears it.
   *
   * @param occlusion Occlusion, or undefined for a clear path.
   * @param smooth When true, glide instead of jumping.
   */
  apply(occlusion: AudioSpatialOcclusion | undefined, smooth: boolean): void {
    const target = occlusion ?? AUDIO_SPATIAL_OCCLUSION_CLEAR;
    const gain = Number.isFinite(target.gain) ? Math.min(1, Math.max(0, target.gain)) : 1;
    const cutoff = Number.isFinite(target.cutoffHz) ? target.cutoffHz : AUDIO_OCCLUSION_OPEN_CUTOFF_HZ;
    writeAudioEffectParam(this.context, this.gain.gain, gain, !smooth);
    if (this.filter) {
      writeAudioEffectParam(
        this.context,
        this.filter.frequency,
        Math.min(AUDIO_OCCLUSION_OPEN_CUTOFF_HZ, Math.max(80, cutoff)),
        !smooth,
      );
    }
  }

  /** Disconnects the chain. */
  dispose(): void {
    this.filter?.disconnect();
    this.gain.disconnect();
  }
}
