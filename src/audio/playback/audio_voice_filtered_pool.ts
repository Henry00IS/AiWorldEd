import { AudioVoiceFiltered } from '@/audio/playback/audio_voice_filtered.js';

/** Most rested voices one pool keeps for reuse. */
export const AUDIO_VOICE_FILTERED_POOL_MAXIMUM = 8;

/**
 * Hands out reusable filter-and-gain voices for one-shot sounds, so repeated
 * sounds (footsteps) stop creating and discarding audio nodes every time. When
 * every kept voice is still ringing a temporary voice is used and unwired once
 * its sound ends.
 */
export class AudioVoiceFilteredPool {
  private readonly filterType: BiquadFilterType;
  private readonly maximum: number;
  private readonly voices: AudioVoiceFiltered[];

  /**
   * Creates an empty pool.
   *
   * @param filterType Biquad response of every voice.
   * @param maximum Most voices kept for reuse.
   */
  constructor(filterType: BiquadFilterType, maximum = AUDIO_VOICE_FILTERED_POOL_MAXIMUM) {
    this.filterType = filterType;
    this.maximum = maximum;
    this.voices = [];
  }

  /**
   * Reserves a rested voice on the graph (or a new one) for a sound, ready for
   * the caller to write its filter and gain automation.
   *
   * @param context Audio context of the sound.
   * @param output Mix target.
   * @param nowSeconds Start time.
   * @param stopSeconds Stop time of the sound's source.
   * @returns The reserved voice.
   */
  claim(context: BaseAudioContext, output: AudioNode, nowSeconds: number, stopSeconds: number): AudioVoiceFiltered {
    const voice = this.acquire(context, output, nowSeconds);
    voice.claim(nowSeconds, stopSeconds);
    return voice;
  }

  /**
   * Connects a source to a claimed voice, starts and stops it, and unwires the
   * source (and a temporary voice) when it ends.
   *
   * @param source Fresh buffer source for this sound.
   * @param voice Voice returned by {@link claim}.
   * @param nowSeconds Start time.
   * @param stopSeconds Stop time.
   */
  start(source: AudioBufferSourceNode, voice: AudioVoiceFiltered, nowSeconds: number, stopSeconds: number): void {
    const kept = this.voices.includes(voice);
    source.connect(voice.filter);
    source.onended = () => {
      source.disconnect();
      if (!kept) voice.release();
    };
    source.start(nowSeconds);
    source.stop(stopSeconds);
  }

  /**
   * Returns the number of voices kept for reuse.
   *
   * @returns Kept voice count.
   */
  size(): number {
    return this.voices.length;
  }

  /**
   * Finds a rested voice on the graph, or makes one (kept when there is room).
   *
   * @param context Audio context.
   * @param output Mix target.
   * @param nowSeconds Start time.
   * @returns Voice to play through.
   */
  private acquire(context: BaseAudioContext, output: AudioNode, nowSeconds: number): AudioVoiceFiltered {
    this.dropVoicesFromOtherGraphs(context, output);
    const rested = this.findRestedVoice(context, output, nowSeconds);
    if (rested) {
      return rested;
    }
    const created = new AudioVoiceFiltered(context, output, this.filterType);
    if (this.voices.length < this.maximum) {
      this.voices.push(created);
    }
    return created;
  }

  /**
   * Returns the first kept voice that is free for a new sound.
   *
   * @param context Audio context.
   * @param output Mix target.
   * @param nowSeconds Start time.
   * @returns Rested voice, or null when all are ringing.
   */
  private findRestedVoice(context: BaseAudioContext, output: AudioNode, nowSeconds: number): AudioVoiceFiltered | null {
    for (let index = 0; index < this.voices.length; index++) {
      const voice = this.voices[index];
      if (voice && voice.isFreeFor(context, output, nowSeconds)) {
        return voice;
      }
    }
    return null;
  }

  /**
   * Unwires and forgets voices built for another context or mix target.
   *
   * @param context Current audio context.
   * @param output Current mix target.
   */
  private dropVoicesFromOtherGraphs(context: BaseAudioContext, output: AudioNode): void {
    for (let index = this.voices.length - 1; index >= 0; index--) {
      const voice = this.voices[index];
      if (voice && !voice.isBoundTo(context, output)) {
        voice.release();
        this.voices.splice(index, 1);
      }
    }
  }
}
