import type { AudioRoomCharacter } from '@/audio/space/audio_room_character.js';
import { writeAudioEffectParam } from '@/audio/effect/audio_effect_param_ramp.js';
import { mapRoomCharacterToFreeverbParameters } from '@/audio/effect/freeverb/audio_freeverb_room_map.js';
import { AudioFreeverbNetwork } from '@/audio/effect/freeverb/audio_freeverb_network.js';

/** Character change below which a room keeps its current settings. */
const CHARACTER_CHANGE_EPSILON = 1e-4;

/**
 * One reverberant room: a wet send gain into its own Freeverb. Zero wetness
 * hard-gates and clears the Freeverb so a dry room cannot leak a tail.
 */
export class AudioEffectReverbRoom {
  private context: BaseAudioContext | null = null;
  private wetSend: GainNode | null = null;
  private freeverb: AudioFreeverbNetwork | null = null;
  private character: AudioRoomCharacter;

  /**
   * Creates an unbuilt room with a starting character.
   *
   * @param character Starting character.
   */
  constructor(character: AudioRoomCharacter) {
    this.character = { ...character };
  }

  /**
   * Builds the send and Freeverb for a context and wires the output.
   *
   * @param context Live audio context.
   * @param output Node the reverb tail goes to.
   */
  build(context: AudioContext, output: AudioNode): void {
    this.context = context;
    this.wetSend = context.createGain();
    this.freeverb = new AudioFreeverbNetwork(context);
    this.wetSend.connect(this.freeverb.getWetInput());
    this.freeverb.getWetOutput().connect(output);
    this.writeCharacter(true);
  }

  /**
   * Returns the send input, or null before the room is built.
   *
   * @returns Wet send gain node.
   */
  getSendInput(): AudioNode | null {
    return this.wetSend;
  }

  /**
   * Returns the character the room currently sounds like.
   *
   * @returns Current character.
   */
  getCharacter(): Readonly<AudioRoomCharacter> {
    return this.character;
  }

  /**
   * Sets the room's wetness and Freeverb shape, skipping changes too small to
   * hear so frequent updates cost nothing.
   *
   * @param character Room character.
   */
  apply(character: AudioRoomCharacter): void {
    if (isSameCharacter(this.character, character)) {
      return;
    }
    this.character = { ...character };
    this.writeCharacter(false);
  }

  /**
   * Writes the send gain, gate, and Freeverb parameters.
   *
   * @param instant When true, hard-set the send gain.
   */
  private writeCharacter(instant: boolean): void {
    if (!this.wetSend || !this.freeverb) {
      return;
    }
    const wet = this.character.wetGain;
    this.freeverb.setWetOutputEnabled(wet > 1e-6);
    writeAudioEffectParam(this.context, this.wetSend.gain, wet > 1e-6 ? wet : 0, instant);
    this.freeverb.applyParameters(mapRoomCharacterToFreeverbParameters(this.character));
    if (wet <= 1e-6) {
      this.freeverb.mute();
    }
  }
}

/**
 * Tells whether two characters differ by less than an audible amount.
 *
 * @param a First character.
 * @param b Second character.
 * @returns True when every field is within the epsilon.
 */
function isSameCharacter(a: Readonly<AudioRoomCharacter>, b: Readonly<AudioRoomCharacter>): boolean {
  return (Object.keys(a) as (keyof AudioRoomCharacter)[]).every(
    (key) => Math.abs(a[key] - b[key]) <= CHARACTER_CHANGE_EPSILON * Math.max(1, Math.abs(a[key])),
  );
}
