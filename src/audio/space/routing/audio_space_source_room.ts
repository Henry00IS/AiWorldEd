import { AUDIO_ROOM_CHARACTER_DRY_2D, type AudioRoomCharacter } from '@/audio/space/audio_room_character.js';
import { audioSpaceProbe, type AudioSpaceProbe } from '@/audio/space/audio_space_probe.js';
import type { AudioEffectReverbSend } from '@/audio/effect/audio_effect_reverb_send.js';
import type * as THREE from 'three';

/**
 * Routes a lasting source's reverb send for the room around it and its share of
 * the listener's room (dry on a 2D view).
 *
 * @param send Send split of the source, or null when it has none.
 * @param position World position of the sound.
 * @param spatial True on a 3D view, false for dry 2D.
 * @param probe Room probe system (the shared one by default).
 * @returns The room character applied, for the source's own dry level.
 */
export function applyAudioSourceRoom(
  send: AudioEffectReverbSend | null | undefined,
  position: THREE.Vector3,
  spatial: boolean,
  probe: AudioSpaceProbe = audioSpaceProbe,
): AudioRoomCharacter {
  const character = spatial ? probe.sampleRoomCharacterAt(position) : AUDIO_ROOM_CHARACTER_DRY_2D;
  send?.applyRoom(character, spatial ? probe.resolveListenerShare(position) : 0);
  return character;
}
