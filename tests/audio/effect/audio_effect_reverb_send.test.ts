import { describe, expect, it, vi } from 'vitest';
import { AudioEffectReverbRoom } from '@/audio/effect/audio_effect_reverb_room.js';
import { AudioEffectReverbSend } from '@/audio/effect/audio_effect_reverb_send.js';
import { AUDIO_ROOM_CHARACTER_MEDIUM, AUDIO_ROOM_CHARACTER_SMALL } from '@/audio/space/audio_room_character.js';
import { createMockAudioContext, stubAudioWorkletNode } from './audio_effect_test_context.js';

describe('AudioEffectReverbSend', () => {
  it('splits a sound between both rooms at equal power', () => {
    const { send, gains } = createSend();
    for (const share of [0, 0.2, 0.5, 1]) {
      send.applyRoom(AUDIO_ROOM_CHARACTER_SMALL, share);
      const [toSource = 0, toListener = 0] = gains();
      expect(toSource ** 2 + toListener ** 2).toBeCloseTo(1, 9);
      expect(toListener ** 2).toBeCloseTo(share, 9);
    }
  });

  it('sets the source room only when part of the sound rings there', () => {
    const { send, sourceRoom } = createSend();
    const apply = vi.spyOn(sourceRoom, 'apply');
    send.applyRoom(AUDIO_ROOM_CHARACTER_MEDIUM, 1);
    expect(apply).not.toHaveBeenCalled();
    send.applyRoom(AUDIO_ROOM_CHARACTER_MEDIUM, 0.4);
    expect(apply).toHaveBeenCalledWith(AUDIO_ROOM_CHARACTER_MEDIUM);
  });

  it('treats a bad share as the sound room only', () => {
    const { send, gains } = createSend();
    send.applyRoom(AUDIO_ROOM_CHARACTER_SMALL, Number.NaN);
    expect(gains()).toEqual([1, 0]);
  });
});

/**
 * Builds a send between two built rooms on a mock context.
 *
 * @returns Send, its source room, and a reader of its two split gains.
 */
function createSend() {
  const context = createMockAudioContext();
  stubAudioWorkletNode();
  const sourceRoom = new AudioEffectReverbRoom(AUDIO_ROOM_CHARACTER_SMALL);
  const listenerRoom = new AudioEffectReverbRoom(AUDIO_ROOM_CHARACTER_SMALL);
  const output = context.createGain();
  sourceRoom.build(context as unknown as AudioContext, output as unknown as AudioNode);
  listenerRoom.build(context as unknown as AudioContext, output as unknown as AudioNode);
  const send = new AudioEffectReverbSend(context as unknown as AudioContext, sourceRoom, listenerRoom);
  const results = context.createGain.mock.results;
  const splitGains = results.slice(-2).map((result) => result.value as { gain: { value: number } });
  return { send, sourceRoom, gains: () => splitGains.map((gain) => gain.gain.value) };
}
