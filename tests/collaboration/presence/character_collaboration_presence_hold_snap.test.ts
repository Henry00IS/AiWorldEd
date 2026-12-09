import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  CharacterCollaborationPresence,
  type CharacterCollaborationModel,
} from '@/collaboration/presence/character_collaboration_presence.js';
import {
  lookCollaborationPresenceEncode,
  lookCollaborationPresenceFlags,
} from '@/collaboration/presence/look_collaboration_presence.js';
import { PRESENCE_ID_CHARACTER, type PresenceEntry } from '@/collaboration/shared/presence_frame.js';
import { playerGravityWireToPresence } from '@/player/gravity/player_gravity_wire.js';
import type { PlayerStanceKind } from '@/player/stance/player_stance_kind.js';

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Model without bones. */
const model: CharacterCollaborationModel = {
  ready: () => true,
  load: () => Promise.resolve(),
  build: () => ({ root: new THREE.Group(), bones: new Map(), restLocalQuaternions: new Map() }),
};

/**
 * Builds the entry of a member holding on (facing +z, the wall) at an x.
 *
 * @param x Feet x.
 * @param stance How the member holds on.
 * @returns Entry.
 */
function holdEntry(x: number, stance: PlayerStanceKind): PresenceEntry {
  const q = lookCollaborationPresenceEncode(0, 0, 0, new THREE.Quaternion());
  const gravity = playerGravityWireToPresence({ gear: 'climb', stance, frame: new THREE.Quaternion() });
  return {
    id: PRESENCE_ID_CHARACTER,
    position: [x, 2, 0],
    quaternion: [q.x, q.y, q.z, q.w],
    fov: lookCollaborationPresenceFlags({ grounded: false, wallPushing: true, running: false }),
    ...(gravity ? { gravity } : {}),
  };
}

/**
 * Returns where the body is drawn.
 *
 * @param character Remote character.
 * @returns World position of the body.
 */
function drawn(character: CharacterCollaborationPresence): THREE.Vector3 {
  character.object.updateMatrixWorld(true);
  return character.object.children[0]!.children[0]!.getWorldPosition(new THREE.Vector3());
}

/**
 * Plays a member shimmying along a ledge (or climbing sideways) with packets at
 * 5 Hz arriving between 60 Hz frames, and records how far the drawn body moves
 * at each packet before the next frame is updated (the editor draws the scene
 * before the presence update in a frame).
 *
 * @param stance How the member holds on.
 * @returns The largest move at a packet and the lean off the feet.
 */
function shimmy(stance: PlayerStanceKind): { atPacket: number; lean: number } {
  const character = new CharacterCollaborationPresence('Bea', 0xff8800, model);
  let atPacket = 0;
  let lean = 0;
  for (let frame = 0, packet = 0; frame < 240; frame++) {
    const now = frame * (1000 / 60);
    if (now >= packet * 200) {
      const before = drawn(character);
      character.target(holdEntry(packet * 0.1, stance), now + 3);
      if (packet > 2) atPacket = Math.max(atPacket, drawn(character).distanceTo(before));
      packet++;
    }
    character.update(now + 8);
    lean = Math.abs(drawn(character).z - character.copyFeetTo(new THREE.Vector3()).z);
  }
  return { atPacket, lean };
}

describe('CharacterCollaborationPresence holding on', () => {
  it('leans into the wall it hangs on, and a packet does not move the drawn body back for a frame', () => {
    const { atPacket, lean } = shimmy('hang');
    expect(lean).toBeGreaterThan(0.2);
    expect(atPacket).toBeLessThan(1e-6);
  });

  it('keeps the drawn body still at packets while climbing sideways too', () => {
    const { atPacket, lean } = shimmy('climb');
    expect(lean).toBeGreaterThan(0.2);
    expect(atPacket).toBeLessThan(1e-6);
  });

  it('places a first state at once, before any update', () => {
    const character = new CharacterCollaborationPresence('Bea', 0xff8800, model);
    character.target(holdEntry(3, 'none'), 0);
    expect(drawn(character).x).toBeCloseTo(3, 5);
  });
});
