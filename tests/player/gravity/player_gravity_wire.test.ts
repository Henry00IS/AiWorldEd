import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  PRESENCE_ID_CHARACTER,
  presenceFrameDecode,
  presenceFrameDowngrade,
  presenceFrameEncode,
  presenceFrameRelay,
  type PresenceEntry,
} from '@/collaboration/shared/presence_frame.js';
import {
  playerGravityWireFromPresence,
  playerGravityWireIsDefault,
  playerGravityWireToPresence,
  type PlayerGravityWire,
} from '@/player/gravity/player_gravity_wire.js';

const CEILING = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);

/**
 * Builds a character entry carrying a state.
 *
 * @param wire Wire state.
 * @returns Character entry.
 */
function characterOf(wire: PlayerGravityWire): PresenceEntry {
  const gravity = playerGravityWireToPresence(wire);
  const entry: PresenceEntry = { id: PRESENCE_ID_CHARACTER, position: [1, 2, 3], quaternion: [0, 0, 0, 1], fov: 1 };
  return gravity ? { ...entry, gravity } : entry;
}

/**
 * Sends a character through the presence codec and the relay.
 *
 * @param wire Wire state.
 * @param plain Whether the recipient lacks the gravity capability.
 * @returns State the recipient reads, or null for the default.
 */
function relay(wire: PlayerGravityWire, plain = false): PlayerGravityWire | null {
  const relayed = presenceFrameRelay(presenceFrameEncode([characterOf(wire)]), 9);
  const entry = presenceFrameDecode(plain ? presenceFrameDowngrade(relayed) : relayed)?.entries[0];
  expect(entry?.fov).toBe(1);
  return playerGravityWireFromPresence(entry?.gravity);
}

describe('gravity gear networking', () => {
  it.each<PlayerGravityWire['stance']>(['none', 'climb', 'hang', 'pull'])(
    'carries gear, the %s stance and the gravity frame on the character entry',
    (stance) => {
      const wire = relay({ gear: 'climb', stance, frame: CEILING });
      expect(wire?.gear).toBe('climb');
      expect(wire?.stance).toBe(stance);
      expect(wire?.frame.angleTo(CEILING)).toBeLessThan(0.01);
    },
  );

  it('leaves the default state out, and members without the capability read the default', () => {
    expect(playerGravityWireToPresence({ gear: 'none', stance: 'none', frame: new THREE.Quaternion() })).toBe(
      undefined,
    );
    expect(relay({ gear: 'boots', stance: 'none', frame: CEILING }, true)).toBe(null);
  });

  it('counts boots or a turned frame as not the default', () => {
    const upright = new THREE.Quaternion();
    expect(playerGravityWireIsDefault({ gear: 'none', stance: 'none', frame: upright })).toBe(true);
    expect(playerGravityWireIsDefault({ gear: 'boots', stance: 'none', frame: upright })).toBe(false);
    expect(playerGravityWireIsDefault({ gear: 'none', stance: 'hang', frame: upright })).toBe(false);
    expect(playerGravityWireIsDefault({ gear: 'none', stance: 'none', frame: CEILING })).toBe(false);
  });

  it('reads unknown gear and stance values as the defaults', () => {
    const wire = playerGravityWireFromPresence({ gear: 3, stance: 7, quaternion: [0, 0, 0, 1] });
    expect(wire).toMatchObject({ gear: 'none', stance: 'none' });
  });
});
