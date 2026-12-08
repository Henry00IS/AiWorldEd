import { describe, expect, it } from 'vitest';
import { AudioEffectReverbRoom } from '@/audio/effect/audio_effect_reverb_room.js';
import { AUDIO_ROOM_CHARACTER_DRY_2D, AUDIO_ROOM_CHARACTER_MEDIUM } from '@/audio/space/audio_room_character.js';
import {
  createdWorklets,
  createMockAudioContext,
  flushMicrotasks,
  stubAudioWorkletNode,
} from './audio_effect_test_context.js';

describe('AudioEffectReverbRoom', () => {
  it('skips repeated characters and clears its tail when it goes dry', async () => {
    const context = createMockAudioContext();
    stubAudioWorkletNode();
    const room = new AudioEffectReverbRoom(AUDIO_ROOM_CHARACTER_MEDIUM);
    room.build(context as unknown as AudioContext, context.createGain() as unknown as AudioNode);
    await flushMicrotasks();
    const port = createdWorklets[0]!.port;
    port.postMessage.mockClear();
    room.apply({ ...AUDIO_ROOM_CHARACTER_MEDIUM });
    expect(port.postMessage).not.toHaveBeenCalled();
    room.apply(AUDIO_ROOM_CHARACTER_DRY_2D);
    const messages = port.postMessage.mock.calls.map((call) => call[0] as { wet?: number; mute?: boolean });
    expect(messages.some((message) => message.wet === 0)).toBe(true);
    expect(messages.some((message) => message.mute === true)).toBe(true);
    expect(room.getCharacter()).toEqual(AUDIO_ROOM_CHARACTER_DRY_2D);
  });
});
