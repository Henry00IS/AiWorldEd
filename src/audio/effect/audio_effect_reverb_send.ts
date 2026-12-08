import type { AudioRoomCharacter } from '@/audio/space/audio_room_character.js';
import { writeAudioEffectParam } from '@/audio/effect/audio_effect_param_ramp.js';
import type { AudioEffectReverbRoom } from '@/audio/effect/audio_effect_reverb_room.js';

/**
 * Listener share at or above which a sound counts as fully in the listener's
 * room.
 */
export const AUDIO_EFFECT_FULL_LISTENER_SHARE = 0.999;

/**
 * Splits one sound's reverb send between the room around the sound and the room
 * around the listener, at equal power so a sound whose two rooms are the same
 * room sounds the same however it is split. A sound in the listener's room
 * rings in the listener reverb; a sound in another room rings in the source
 * reverb, set to its own room, with a smaller share leaking into the listener's
 * room.
 */
export class AudioEffectReverbSend {
  /** Node the sound connects to. */
  readonly input: GainNode;
  private readonly toSource: GainNode;
  private readonly toListener: GainNode;
  private readonly sourceRoom: AudioEffectReverbRoom;

  /**
   * Builds the split for a context.
   *
   * @param context Live audio context.
   * @param sourceRoom Reverb of the room around sounds.
   * @param listenerRoom Reverb of the room around the listener.
   */
  constructor(context: AudioContext, sourceRoom: AudioEffectReverbRoom, listenerRoom: AudioEffectReverbRoom) {
    this.sourceRoom = sourceRoom;
    this.input = context.createGain();
    this.toSource = context.createGain();
    this.toListener = context.createGain();
    this.toListener.gain.value = 0;
    this.input.connect(this.toSource);
    this.input.connect(this.toListener);
    connectIfBuilt(this.toSource, sourceRoom);
    connectIfBuilt(this.toListener, listenerRoom);
  }

  /**
   * Routes the sound for its room and its share of the listener's room, and
   * sets the source reverb to the sound's room unless the sound is fully in the
   * listener's room (so another room's ringing tail is left alone).
   *
   * @param character Room character around the sound.
   * @param listenerShare 0 = only the sound's room, 1 = only the listener's.
   */
  applyRoom(character: AudioRoomCharacter, listenerShare: number): void {
    const share = Number.isFinite(listenerShare) ? Math.min(1, Math.max(0, listenerShare)) : 0;
    writeAudioEffectParam(this.input.context, this.toSource.gain, Math.sqrt(1 - share), false);
    writeAudioEffectParam(this.input.context, this.toListener.gain, Math.sqrt(share), false);
    if (share < AUDIO_EFFECT_FULL_LISTENER_SHARE) {
      this.sourceRoom.apply(character);
    }
  }

  /** Disconnects the split from both rooms. */
  dispose(): void {
    this.input.disconnect();
    this.toSource.disconnect();
    this.toListener.disconnect();
  }
}

/**
 * Connects a gain to a room's send when the room is built.
 *
 * @param gain Gain to connect.
 * @param room Target room.
 */
function connectIfBuilt(gain: GainNode, room: AudioEffectReverbRoom): void {
  const send = room.getSendInput();
  if (send) {
    gain.connect(send);
  }
}
