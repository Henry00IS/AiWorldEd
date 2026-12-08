import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioEffectSoftReverb } from '@/audio/effect/audio_effect_soft_reverb.js';
import { AUDIO_ROOM_CHARACTER_MEDIUM, AUDIO_ROOM_CHARACTER_SMALL } from '@/audio/space/audio_room_character.js';
import {
  createdWorklets,
  createMockAudioContext,
  flushMicrotasks,
  stubAudioWorkletNode,
} from './audio_effect_test_context.js';

describe('AudioEffectSoftReverb', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds a dry path plus Freeverb worklet routing without convolution', async () => {
    const context = createMockAudioContext();
    stubAudioWorkletNode();
    const reverb = new AudioEffectSoftReverb({ dryGain: 0.9, wetGain: 0.14 });
    const inputA = reverb.getInput(context as unknown as AudioContext);
    const inputB = reverb.getInput(context as unknown as AudioContext);
    expect(inputA).toBe(inputB);
    await flushMicrotasks();
    expect(context.audioWorklet.addModule).toHaveBeenCalled();
    expect(context.createGain).toHaveBeenCalled();
    expect(context.createConvolver).not.toHaveBeenCalled();
    expect(context.createDelay).not.toHaveBeenCalled();
  });

  it('applies room character without rebuilding the Freeverb worklet module', async () => {
    const context = createMockAudioContext();
    stubAudioWorkletNode();
    const reverb = new AudioEffectSoftReverb();
    reverb.getInput(context as unknown as AudioContext);
    await flushMicrotasks();
    const moduleCalls = context.audioWorklet.addModule.mock.calls.length;
    reverb.applyRoomCharacter(AUDIO_ROOM_CHARACTER_MEDIUM);
    reverb.applyRoomCharacter({
      ...AUDIO_ROOM_CHARACTER_MEDIUM,
      wetGain: 0.18,
      tailDelayScale: 1.4,
    });
    expect(context.audioWorklet.addModule.mock.calls.length).toBe(moduleCalls);
  });

  it('reuses the graph for the same context', async () => {
    const context = createMockAudioContext();
    stubAudioWorkletNode();
    const reverb = new AudioEffectSoftReverb();
    reverb.getInput(context as unknown as AudioContext);
    await flushMicrotasks();
    const moduleCallsAfterFirst = context.audioWorklet.addModule.mock.calls.length;
    reverb.getInput(context as unknown as AudioContext);
    await flushMicrotasks();
    expect(context.audioWorklet.addModule.mock.calls.length).toBe(moduleCallsAfterFirst);
  });

  it('hard-disarms Freeverb when room wetness drops to zero', async () => {
    const context = createMockAudioContext();
    const workletPort = { postMessage: vi.fn() };
    vi.stubGlobal(
      'AudioWorkletNode',
      class {
        port = workletPort;
        connect = vi.fn();
        constructor() {}
      },
    );
    const reverb = new AudioEffectSoftReverb({ dryGain: 0.9, wetGain: 0.14 });
    reverb.getInput(context as unknown as AudioContext);
    await flushMicrotasks();
    workletPort.postMessage.mockClear();
    reverb.applyRoomCharacter({
      ...AUDIO_ROOM_CHARACTER_MEDIUM,
      dryGain: 1,
      wetGain: 0,
    });
    const messages = workletPort.postMessage.mock.calls.map(
      (call: unknown[]) => call[0] as { wet?: number; mute?: boolean },
    );
    expect(messages.some((message) => message.wet === 0)).toBe(true);
    expect(messages.some((message) => message.mute === true)).toBe(true);
  });

  it('runs a second Freeverb for the listener room that the source room does not change', async () => {
    const context = createMockAudioContext();
    stubAudioWorkletNode();
    const reverb = new AudioEffectSoftReverb();
    reverb.getInput(context as unknown as AudioContext);
    await flushMicrotasks();
    expect(createdWorklets).toHaveLength(2);
    createdWorklets.forEach((worklet) => worklet.port.postMessage.mockClear());
    reverb.applyListenerRoomCharacter(AUDIO_ROOM_CHARACTER_MEDIUM);
    const [source, listener] = createdWorklets;
    expect(source?.port.postMessage).not.toHaveBeenCalled();
    expect(listener?.port.postMessage).toHaveBeenCalled();
    listener?.port.postMessage.mockClear();
    reverb.applyRoomCharacter(AUDIO_ROOM_CHARACTER_SMALL);
    expect(source?.port.postMessage).toHaveBeenCalled();
    expect(listener?.port.postMessage).not.toHaveBeenCalled();
  });

  it('leaves the source room alone for a sound fully in the listener room', async () => {
    const context = createMockAudioContext();
    stubAudioWorkletNode();
    const reverb = new AudioEffectSoftReverb();
    reverb.getInput(context as unknown as AudioContext);
    await flushMicrotasks();
    reverb.applyRoomCharacter(AUDIO_ROOM_CHARACTER_MEDIUM, 0.2);
    createdWorklets.forEach((worklet) => worklet.port.postMessage.mockClear());
    reverb.applyRoomCharacter(AUDIO_ROOM_CHARACTER_SMALL, 1);
    expect(createdWorklets[0]?.port.postMessage).not.toHaveBeenCalled();
  });
});
