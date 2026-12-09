import type { AudioEffectReverbSend } from '@/audio/effect/audio_effect_reverb_send.js';
import type { AudioEffectSoftReverb } from '@/audio/effect/audio_effect_soft_reverb.js';
import type { AudioSpatialBus } from '@/audio/spatial/audio_spatial_bus.js';

/** Idle voices kept per kind for the next clang. */
const IDLE_VOICES_PER_KIND = 4;

/** One clang's signal chain, reused after the clang has rung out. */
export interface AudioMetalFootstepVoice {
  /** Node every source of the clang connects to. */
  readonly output: GainNode;
  /** Dry path level, set per clang. */
  readonly dry: GainNode;
  /** Own panner, or null for a clang heard from the listener. */
  readonly panner: PannerNode | null;
  /** Reverb send split of the clang's room and the listener's room. */
  readonly send: AudioEffectReverbSend;
}

/**
 * Pool of metal clang voices. A clang rings for about half a second, so it
 * cannot use the shared panner or the shared reverb send, which the next sound
 * moves at once; each clang takes a voice with its own panner (or none for the
 * own clang) and its own reverb send, and hands it back after the ring so
 * steady stepping builds no new nodes.
 */
export class AudioMetalFootstepVoices {
  private readonly softReverb: AudioEffectSoftReverb;
  private readonly spatialBus: AudioSpatialBus;
  private readonly idlePanned: AudioMetalFootstepVoice[] = [];
  private readonly idleListener: AudioMetalFootstepVoice[] = [];
  private context: AudioContext | null = null;

  /**
   * Creates an empty pool.
   *
   * @param softReverb Soft reverb bus that makes the sends.
   * @param spatialBus Spatial bus that makes the panners.
   */
  constructor(softReverb: AudioEffectSoftReverb, spatialBus: AudioSpatialBus) {
    this.softReverb = softReverb;
    this.spatialBus = spatialBus;
  }

  /**
   * Takes a voice with its own panner.
   *
   * @param context Audio context.
   * @returns Voice, dry path leading into its panner.
   */
  acquirePanned(context: AudioContext): AudioMetalFootstepVoice {
    this.adopt(context);
    return this.idlePanned.pop() ?? this.build(context, true);
  }

  /**
   * Takes a voice that plays straight to the speakers.
   *
   * @param context Audio context.
   * @returns Voice, dry path leading to the destination.
   */
  acquireListener(context: AudioContext): AudioMetalFootstepVoice {
    this.adopt(context);
    return this.idleListener.pop() ?? this.build(context, false);
  }

  /**
   * Hands a voice back after its clang rang out: kept for reuse, or taken apart
   * when enough idle ones wait or the context changed.
   *
   * @param voice Voice to return.
   * @param context Context the voice was built for.
   */
  release(voice: AudioMetalFootstepVoice, context: AudioContext): void {
    const idle = voice.panner ? this.idlePanned : this.idleListener;
    if (context === this.context && idle.length < IDLE_VOICES_PER_KIND) {
      idle.push(voice);
      return;
    }
    this.dispose(voice);
  }

  /**
   * Drops the idle voices when the context changed.
   *
   * @param context Current audio context.
   */
  private adopt(context: AudioContext): void {
    if (this.context === context) {
      return;
    }
    this.idlePanned.splice(0).forEach((voice) => this.dispose(voice));
    this.idleListener.splice(0).forEach((voice) => this.dispose(voice));
    this.context = context;
  }

  /**
   * Builds a voice: output into the dry path and the send.
   *
   * @param context Audio context.
   * @param panned Whether the dry path goes through its own panner.
   * @returns New voice.
   */
  private build(context: AudioContext, panned: boolean): AudioMetalFootstepVoice {
    const output = context.createGain();
    const dry = context.createGain();
    const send = this.softReverb.createSourceSend(context);
    const panner = panned ? this.spatialBus.createSourcePanner(context) : null;
    output.connect(dry);
    output.connect(send.input);
    dry.connect(panner ?? context.destination);
    return { output, dry, panner, send };
  }

  /**
   * Disconnects a voice.
   *
   * @param voice Voice to take apart.
   */
  private dispose(voice: AudioMetalFootstepVoice): void {
    voice.output.disconnect();
    voice.dry.disconnect();
    voice.send.dispose();
    if (voice.panner) {
      this.spatialBus.releaseSourcePanner(voice.panner);
    }
  }
}
