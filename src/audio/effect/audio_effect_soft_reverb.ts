import type { AudioRoomCharacter } from '@/audio/space/audio_room_character.js';
import { AUDIO_ROOM_CHARACTER_DRY_2D } from '@/audio/space/audio_room_character.js';
import { audioSpatialBus } from '@/audio/spatial/audio_spatial_bus.js';
import { writeAudioEffectParam } from '@/audio/effect/audio_effect_param_ramp.js';
import { AudioEffectReverbRoom } from '@/audio/effect/audio_effect_reverb_room.js';
import { AudioEffectReverbSend } from '@/audio/effect/audio_effect_reverb_send.js';

/** Soft reverb mix levels for the external dry path and Freeverb wet send. */
export interface AudioSoftReverbMix {
  /** Dry path gain (0–1), applied outside Freeverb for positional routing. */
  dryGain: number;
  /**
   * Wet-send gain (0–1) into Freeverb. Controls how much new signal enters the
   * reverb; Freeverb setWet is only armed when this is above zero.
   */
  wetGain: number;
}

/**
 * Boot default is fully dry so Freeverb stays silent until a 3D room character
 * arms the wet path (avoids a reverb flash on first unlock / 2D snaps).
 */
export const DEFAULT_AUDIO_SOFT_REVERB_MIX: Readonly<AudioSoftReverbMix> = Object.freeze({
  dryGain: AUDIO_ROOM_CHARACTER_DRY_2D.dryGain,
  wetGain: AUDIO_ROOM_CHARACTER_DRY_2D.wetGain,
});

/**
 * Soft room bus with two reverbs: one set to the room around the sound and one
 * set to the room around the listener. The shared input has a positional dry
 * path plus a send split between both rooms; lasting sources get their own
 * split so each keeps its own share.
 */
export class AudioEffectSoftReverb {
  private boundContext: AudioContext | null = null;
  private inputGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private sharedSend: AudioEffectReverbSend | null = null;
  private readonly sourceRoom: AudioEffectReverbRoom;
  private readonly listenerRoom = new AudioEffectReverbRoom(AUDIO_ROOM_CHARACTER_DRY_2D);
  private sharedCharacter: AudioRoomCharacter;
  private sharedListenerShare = 0;

  /**
   * Creates a soft reverb effect with the given dry/send mix.
   *
   * @param mix Optional dry and wet-send gains (defaults to dry boot mix).
   */
  constructor(mix: AudioSoftReverbMix = DEFAULT_AUDIO_SOFT_REVERB_MIX) {
    this.sharedCharacter = { ...AUDIO_ROOM_CHARACTER_DRY_2D, dryGain: mix.dryGain, wetGain: mix.wetGain };
    this.sourceRoom = new AudioEffectReverbRoom(this.sharedCharacter);
  }

  /**
   * Returns the input node for this reverb on the given context, building the
   * graph once per context.
   *
   * @param context Live audio context.
   * @returns Input gain node that feeds dry and wet paths.
   */
  getInput(context: AudioContext): AudioNode {
    this.ensureGraph(context);
    return this.inputGain ?? context.destination;
  }

  /**
   * Returns the wet send of the source reverb (ambient tail only) for sources
   * that pan their own dry signal, building the graph once per context.
   *
   * @param context Live audio context.
   * @returns Wet send gain node.
   */
  getWetSendInput(context: AudioContext): AudioNode {
    this.ensureGraph(context);
    return this.sourceRoom.getSendInput() ?? context.destination;
  }

  /**
   * Returns the dry level of the current shared room character, for sources
   * that pan their own dry signal instead of using the shared dry path.
   *
   * @returns Dry gain (0-1).
   */
  getDryGain(): number {
    return this.sharedCharacter.dryGain;
  }

  /**
   * Creates a send split for a lasting source that pans its own dry signal.
   *
   * @param context Live audio context.
   * @returns Send whose input the source connects to.
   */
  createSourceSend(context: AudioContext): AudioEffectReverbSend {
    this.ensureGraph(context);
    return new AudioEffectReverbSend(context, this.sourceRoom, this.listenerRoom);
  }

  /**
   * Applies the room around the next shared-input sound: its dry gain, its
   * share of the listener's room, and (unless fully in the listener's room) the
   * source reverb's character.
   *
   * @param character Room character from the space probe.
   * @param listenerShare 0 = the sound's own room only (default), 1 = the
   *   listener's room only.
   */
  applyRoomCharacter(character: AudioRoomCharacter, listenerShare = 0): void {
    this.sharedCharacter = { ...character };
    this.sharedListenerShare = listenerShare;
    if (!this.sharedSend) {
      this.sourceRoom.apply(character);
      return;
    }
    this.writeDryGain(false);
    this.sharedSend.applyRoom(character, listenerShare);
  }

  /**
   * Sets the reverb of the room around the listener.
   *
   * @param character Listener room character.
   */
  applyListenerRoomCharacter(character: AudioRoomCharacter): void {
    this.listenerRoom.apply(character);
  }

  /**
   * Builds the graph once for the active context.
   *
   * @param context Live audio context.
   */
  private ensureGraph(context: AudioContext): void {
    if (this.boundContext === context && this.inputGain) {
      return;
    }
    this.boundContext = context;
    this.buildGraph(context);
  }

  /**
   * Creates the dry path, both rooms, and the shared send split.
   *
   * @param context Live audio context.
   */
  private buildGraph(context: AudioContext): void {
    this.inputGain = context.createGain();
    this.dryGain = context.createGain();
    this.sourceRoom.build(context, audioSpatialBus.getWetMixInput(context));
    this.listenerRoom.build(context, audioSpatialBus.getWetMixInput(context));
    this.sharedSend = new AudioEffectReverbSend(context, this.sourceRoom, this.listenerRoom);
    this.writeDryGain(true);
    this.sharedSend.applyRoom(this.sharedCharacter, this.sharedListenerShare);
    this.inputGain.connect(this.dryGain);
    this.inputGain.connect(this.sharedSend.input);
    this.dryGain.connect(audioSpatialBus.getDryMixInput(context));
  }

  /**
   * Writes the shared input's dry gain.
   *
   * @param instant When true, hard-set without smoothing.
   */
  private writeDryGain(instant: boolean): void {
    if (this.dryGain) {
      writeAudioEffectParam(this.boundContext, this.dryGain.gain, this.sharedCharacter.dryGain, instant);
    }
  }
}

/** Shared soft reverb bus for editor sound feedback. */
export const audioEffectSoftReverb = new AudioEffectSoftReverb();
