/** Silence a reused filter needs after its last sound so it starts from rest. */
export const AUDIO_VOICE_FILTERED_REST_SECONDS = 0.1;

/**
 * One reusable filter-and-gain chain for short one-shot sounds. Each sound
 * still brings its own buffer source; the filter and gain stay wired to the
 * output and are handed to the next sound once the last one has rung out.
 */
export class AudioVoiceFiltered {
  readonly context: BaseAudioContext;
  readonly output: AudioNode;
  readonly filter: BiquadFilterNode;
  readonly gain: GainNode;
  private busyUntilSeconds: number;

  /**
   * Builds the chain and wires filter → gain → output.
   *
   * @param context Audio context that owns the nodes.
   * @param output Mix target.
   * @param filterType Biquad response of this voice.
   */
  constructor(context: BaseAudioContext, output: AudioNode, filterType: BiquadFilterType) {
    this.context = context;
    this.output = output;
    this.filter = context.createBiquadFilter();
    this.gain = context.createGain();
    this.filter.type = filterType;
    this.filter.connect(this.gain);
    this.gain.connect(output);
    this.busyUntilSeconds = -Infinity;
  }

  /**
   * Tells whether this voice belongs to the graph and is free to reuse.
   *
   * @param context Context of the new sound.
   * @param output Mix target of the new sound.
   * @param nowSeconds Start time of the new sound.
   * @returns True when the voice has rested long enough on the same graph.
   */
  isFreeFor(context: BaseAudioContext, output: AudioNode, nowSeconds: number): boolean {
    return this.isBoundTo(context, output) && nowSeconds >= this.busyUntilSeconds + AUDIO_VOICE_FILTERED_REST_SECONDS;
  }

  /**
   * Tells whether this voice is wired into the given graph.
   *
   * @param context Audio context.
   * @param output Mix target.
   * @returns True for the same context and output.
   */
  isBoundTo(context: BaseAudioContext, output: AudioNode): boolean {
    return this.context === context && this.output === output;
  }

  /**
   * Reserves the voice until a sound stops and clears automation from the new
   * start time on.
   *
   * @param nowSeconds Start time of the sound.
   * @param stopSeconds Time the sound's source stops.
   */
  claim(nowSeconds: number, stopSeconds: number): void {
    this.busyUntilSeconds = stopSeconds;
    this.filter.frequency.cancelScheduledValues(nowSeconds);
    this.filter.Q.cancelScheduledValues(nowSeconds);
    this.gain.gain.cancelScheduledValues(nowSeconds);
  }

  /** Unwires the chain so the audio graph can drop it. */
  release(): void {
    this.filter.disconnect();
    this.gain.disconnect();
  }
}
