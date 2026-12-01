import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { toyFrameCheck, toyFrameDecode, toyFrameEncode, toyFrameRelay } from '@/collaboration/shared/toy_frame.js';
import { toyTennisBallDecode, toyTennisBallEncode } from '@/collaboration/toys/toy_tennis_ball.js';
import type { PlayerBallSnapshot } from '@/player/ball/player_ball_link.js';
import {
  PlayerGravityRemote,
  playerGravityEntry,
  playerGravityEntryRead,
  playerGravityWireDefault,
  playerGravityWireIsDefault,
  TOY_TYPE_GEAR,
  type PlayerGravityWire,
} from '@/player/gravity/player_gravity_remote.js';

const CEILING = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);

/**
 * Sends a snapshot through the toy codec and the relay.
 *
 * @param snapshot Snapshot.
 * @returns Decoded snapshot.
 */
function relay(snapshot: PlayerBallSnapshot): PlayerBallSnapshot | null {
  const encoded = toyFrameEncode(toyTennisBallEncode(snapshot));
  expect(toyFrameCheck(encoded)).toBe(true);
  const frame = toyFrameDecode(toyFrameRelay(encoded, 9));
  return frame && toyTennisBallDecode(frame);
}

/**
 * Builds a snapshot with only a gear entry, or none.
 *
 * @param full Whether it lists every toy.
 * @param wire Gear state, or null for no entry.
 * @returns Snapshot.
 */
function snapshotOf(full: boolean, wire: PlayerGravityWire | null): PlayerBallSnapshot {
  const gear = wire ? { gear: playerGravityEntry(3, new THREE.Vector3(1, 2, 3), wire) } : {};
  return { full, tick: 1, held: null, balls: [], ...gear };
}

describe('gravity gear networking', () => {
  it('carries gear, stance and the gravity frame in a toy entry the relay accepts', () => {
    const decoded = relay(snapshotOf(true, { gear: 'none', stance: 'climb', frame: CEILING }));
    expect(decoded?.gear?.type).toBe(TOY_TYPE_GEAR);
    const wire = decoded?.gear ? playerGravityEntryRead(decoded.gear) : null;
    expect(wire?.gear).toBe('none');
    expect(wire?.stance).toBe('climb');
    expect(wire?.frame.angleTo(CEILING)).toBeLessThan(0.01);
  });

  it('reads an upright frame back as exactly upright, and treats boots upright as the default', () => {
    const wire = playerGravityEntryRead(playerGravityEntry(1, new THREE.Vector3(), playerGravityWireDefault()));
    expect(wire.frame.equals(new THREE.Quaternion())).toBe(true);
    expect(playerGravityWireIsDefault(wire)).toBe(true);
    expect(playerGravityWireIsDefault({ ...wire, stance: 'hang' })).toBe(false);
  });

  it('reads unknown gear and stance bytes as the defaults', () => {
    const entry = playerGravityEntry(1, new THREE.Vector3(), playerGravityWireDefault());
    entry.payload[0] = 200;
    entry.payload[1] = 200;
    expect(playerGravityEntryRead(entry)).toMatchObject({ gear: 'boots', stance: 'none' });
  });

  it('shows changes once and goes back to the default on a full snapshot without the entry', () => {
    const shown: [number, PlayerGravityWire | null][] = [];
    const remote = new PlayerGravityRemote((member, wire) => shown.push([member, wire]));
    const hang: PlayerGravityWire = { gear: 'boots', stance: 'hang', frame: new THREE.Quaternion() };
    remote.incoming(5, snapshotOf(false, hang));
    remote.incoming(5, snapshotOf(false, hang));
    remote.incoming(5, snapshotOf(false, null));
    expect(shown.map(([, wire]) => wire?.stance)).toEqual(['hang']);
    remote.incoming(5, snapshotOf(true, null));
    expect(shown.at(-1)).toEqual([5, null]);
    remote.incoming(6, snapshotOf(false, hang));
    remote.keepMembers((member) => member !== 6);
    expect(shown.at(-1)).toEqual([6, null]);
  });
});
