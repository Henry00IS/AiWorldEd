import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  PLAYER_KEYBOARD_KEY_COUNT,
  PLAYER_KEYBOARD_LOWEST_PITCH,
  PLAYER_KEYBOARD_OCTAVE_SEMITONES,
} from '@/player/keyboard/player_keyboard_constants.js';
import {
  playerKeyboardDecode,
  playerKeyboardEncode,
  playerKeyboardEventInstrument,
  playerKeyboardEventIsNote,
  playerKeyboardEventOctave,
  playerKeyboardEventVelocity,
  playerKeyboardEventVibrato,
  playerKeyboardVelocityEventValue,
  type PlayerKeyboardPacket,
} from '@/player/keyboard/player_keyboard_protocol.js';
import { PlayerKeyboardReceiver, type PlayerKeyboardNote } from '@/player/keyboard/player_keyboard_receiver.js';
import { PlayerKeyboardRemote } from '@/player/keyboard/player_keyboard_remote.js';
import { PlayerKeyboardSender } from '@/player/keyboard/player_keyboard_sender.js';
import { PlayerKeyboardSynth } from '@/player/keyboard/player_keyboard_synth.js';
import { playerKeyboardFakeAudio } from './player_keyboard_fake_audio.js';

/**
 * Sends one frame through the wire format to a receiver.
 *
 * @param sender Sender.
 * @param receiver Receiver.
 * @param now Frame time.
 * @returns Notes the receiver got from the frame.
 */
function wire(sender: PlayerKeyboardSender, receiver: PlayerKeyboardReceiver, now: number): PlayerKeyboardNote[] {
  const window = sender.window(now);
  sender.sent(window);
  const packet = playerKeyboardDecode(playerKeyboardEncode({ position: [0, 0, 0], yaw: 0, ...window }, now), now);
  return packet ? receiver.accept(packet) : [];
}

/**
 * Builds an entry from event values and directions.
 *
 * @param base First counter.
 * @param events Value and down per event.
 * @returns Packet.
 */
function packet(base: number, events: [number, boolean][]): PlayerKeyboardPacket {
  return {
    position: [0, 0, 0],
    yaw: 0,
    instrument: 0,
    base,
    events: events.map(([value, down], index) => ({ counter: base + index, value, down, time: index })),
  };
}

describe('keyboard strike velocity on the wire', () => {
  afterEach(() => vi.restoreAllMocks());

  it('codes soft strikes in tenths and sends nothing for a full strike', () => {
    expect(playerKeyboardVelocityEventValue(1)).toBeNull();
    expect(playerKeyboardVelocityEventValue(0.97)).toBeNull();
    expect(playerKeyboardVelocityEventValue(Number.NaN)).toBeNull();
    const soft = playerKeyboardVelocityEventValue(0.31) ?? 0;
    expect(playerKeyboardEventVelocity({ value: soft, down: false })).toBeCloseTo(0.3);
    expect(playerKeyboardEventVelocity({ value: playerKeyboardVelocityEventValue(-2) ?? 0, down: false })).toBe(0);
    expect(playerKeyboardEventVelocity({ value: soft, down: true })).toBeNull();
    expect(playerKeyboardEventVelocity({ value: 60, down: false })).toBeNull();
  });

  it('reads to clients without velocity as the release of a key that does not exist', () => {
    const highest = PLAYER_KEYBOARD_LOWEST_PITCH + PLAYER_KEYBOARD_KEY_COUNT + PLAYER_KEYBOARD_OCTAVE_SEMITONES;
    for (let level = 0; level < 10; level++) {
      const event = { value: playerKeyboardVelocityEventValue(level / 10) ?? 0, down: false };
      expect(event.value).toBeGreaterThan(highest);
      expect(event.value).toBeLessThan(128);
      expect([playerKeyboardEventInstrument(event), playerKeyboardEventVibrato(event)]).toEqual([null, null]);
      expect(playerKeyboardEventOctave(event)).toBeNull();
      expect(playerKeyboardEventIsNote(event)).toBe(false);
    }
  });

  it('sends a soft strike as a velocity event right before its note-on, and only the note-on for a full strike', () => {
    const sender = new PlayerKeyboardSender();
    sender.strike(60, 0.4, 0);
    sender.strike(62, 1, 5);
    const events = sender.window(10).events.map((event) => [event.value, event.down]);
    expect(events).toEqual([
      [playerKeyboardVelocityEventValue(0.4), false],
      [60, true],
      [62, true],
    ]);
  });

  it('hands the velocity to the next note-on only, through the encoded entry', () => {
    const sender = new PlayerKeyboardSender();
    const receiver = new PlayerKeyboardReceiver();
    wire(sender, receiver, 0);
    sender.strike(60, 0.25, 10);
    sender.record(60, false, 20);
    sender.strike(64, 1, 30);
    const notes = wire(sender, receiver, 40);
    expect(notes.map((note) => [note.pitch, note.down, note.velocity])).toEqual([
      [60, true, 0.3],
      [60, false, undefined],
      [64, true, undefined],
    ]);
  });

  it('plays notes from senders without velocity at full strength, and forgets a velocity across a gap', () => {
    const receiver = new PlayerKeyboardReceiver();
    receiver.accept(packet(0, []));
    expect(receiver.accept(packet(0, [[60, true]]))[0]?.velocity).toBeUndefined();
    receiver.accept(packet(1, [[121, false]]));
    const notes = receiver.accept(packet(3, [[62, true]]));
    expect(notes.map((note) => [note.pitch, note.velocity])).toEqual([[62, undefined]]);
  });

  it('drops velocity events when a burst overflows the frame, and the one left without its note', () => {
    const sender = new PlayerKeyboardSender();
    for (let index = 0; index < 8; index++) sender.strike(60 + index, 0.5, index);
    const burst = sender.window(100).events;
    expect(burst.every((event) => playerKeyboardEventVelocity(event) === null)).toBe(true);
    expect(burst.map((event) => event.value)).toEqual([60, 61, 62, 63, 64, 65, 66, 67]);
    const stale = new PlayerKeyboardSender();
    stale.strike(70, 0.5, 0);
    expect(stale.window(1000).events).toEqual([]);
  });

  it('starts a remote note at the sent velocity', () => {
    const audio = playerKeyboardFakeAudio();
    const view = { helperAdd: (_: THREE.Object3D) => undefined, helperRemove: (_: THREE.Object3D) => undefined };
    const remote = new PlayerKeyboardRemote(view, 0xffffff, () => new PlayerKeyboardSynth(() => audio.context));
    const noteOn = vi.spyOn(remote.synth, 'noteOn');
    remote.incoming(packet(0, []), 0, 0);
    remote.incoming(
      packet(0, [
        [playerKeyboardVelocityEventValue(0.2) ?? 0, false],
        [60, true],
        [62, true],
      ]),
      10,
      10,
    );
    expect(noteOn.mock.calls.map((call) => [call[0], call[4]])).toEqual([
      [60, 0.2],
      [62, undefined],
    ]);
  });
});
