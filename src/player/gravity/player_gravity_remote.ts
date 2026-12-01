import * as THREE from 'three';
import type { ToyEntry } from '@/collaboration/shared/toy_frame.js';
import type { PlayerBallSnapshot } from '@/player/ball/player_ball_link.js';
import { PLAYER_STANCE_KINDS, type PlayerStanceKind } from '@/player/stance/player_stance_kind.js';
import {
  PLAYER_GRAVITY_GEAR_DEFAULT,
  PLAYER_GRAVITY_GEAR_ORDER,
  type PlayerGravityGear,
} from './player_gravity_gear.js';

/**
 * Toy type of the gear entry (types 1 to 5 are the balls, keyboard and
 * grapple).
 */
export const TOY_TYPE_GEAR = 6;

/**
 * Payload bytes of a gear entry: gear, stance and the frame rotation (4 x
 * int16).
 */
export const PLAYER_GRAVITY_ENTRY_PAYLOAD_BYTES = 10;
/** Scale of a rotation component on the wire. */
const PLAYER_GRAVITY_ENTRY_STEPS = 32767;

/**
 * What the others need to draw a player's gear: the gear worn, how the player
 * holds on, and the gravity frame (which way is up for the character).
 */
export interface PlayerGravityWire {
  /** Gear worn. */
  gear: PlayerGravityGear;
  /** Stance. */
  stance: PlayerStanceKind;
  /** Rotation from the gravity frame to the world. */
  frame: THREE.Quaternion;
}

/**
 * Creates the default state: boots on, upright, not holding on.
 *
 * @returns Wire state.
 */
export function playerGravityWireDefault(): PlayerGravityWire {
  return { gear: PLAYER_GRAVITY_GEAR_DEFAULT, stance: 'none', frame: new THREE.Quaternion() };
}

/**
 * Returns whether a state is the default one, which goes unsent (a full
 * snapshot without a gear entry means the default).
 *
 * @param wire Wire state.
 * @returns True for boots on, upright and not holding on.
 */
export function playerGravityWireIsDefault(wire: PlayerGravityWire): boolean {
  return playerGravityWireKey(wire) === playerGravityWireKey(playerGravityWireDefault());
}

/**
 * Returns the packed bytes that tell whether two states look different to the
 * others.
 *
 * @param wire Wire state.
 * @returns Comparable key.
 */
export function playerGravityWireKey(wire: PlayerGravityWire): string {
  return `${wire.gear}:${wire.stance}:${playerGravityFrameSteps(wire.frame).join(',')}`;
}

/**
 * Returns the frame rotation as sent: four signed steps with w kept positive
 * (the same rotation), so a turn too small to see sends nothing new.
 *
 * @param frame Frame rotation.
 * @returns Steps of x, y, z and w.
 */
function playerGravityFrameSteps(frame: THREE.Quaternion): number[] {
  const sign = frame.w < 0 ? -1 : 1;
  return [frame.x, frame.y, frame.z, frame.w].map((value) =>
    Math.round(THREE.MathUtils.clamp(value * sign, -1, 1) * PLAYER_GRAVITY_ENTRY_STEPS),
  );
}

/**
 * Builds the gear entry, placed at the feet.
 *
 * @param id Toy id freed for it.
 * @param feet Feet position.
 * @param wire Wire state.
 * @returns Toy entry.
 */
export function playerGravityEntry(id: number, feet: THREE.Vector3, wire: PlayerGravityWire): ToyEntry {
  const payload = new Uint8Array(PLAYER_GRAVITY_ENTRY_PAYLOAD_BYTES);
  const view = new DataView(payload.buffer);
  payload[0] = PLAYER_GRAVITY_GEAR_ORDER.indexOf(wire.gear);
  payload[1] = PLAYER_STANCE_KINDS.indexOf(wire.stance);
  playerGravityFrameSteps(wire.frame).forEach((step, index) => view.setInt16(2 + index * 2, step));
  return { type: TOY_TYPE_GEAR, id, flags: 0, position: [feet.x, feet.y, feet.z], payload };
}

/**
 * Finds a well-formed gear entry among a frame's entries.
 *
 * @param entries Frame entries.
 * @returns Gear entry, or undefined.
 */
export function playerGravityEntryFind(entries: readonly ToyEntry[]): ToyEntry | undefined {
  return entries.find(
    (entry) => entry.type === TOY_TYPE_GEAR && entry.payload.byteLength === PLAYER_GRAVITY_ENTRY_PAYLOAD_BYTES,
  );
}

/**
 * Reads a gear entry; unknown gear or stance values read as the defaults.
 *
 * @param entry Gear entry.
 * @returns Wire state.
 */
export function playerGravityEntryRead(entry: ToyEntry): PlayerGravityWire {
  const view = new DataView(entry.payload.buffer, entry.payload.byteOffset, entry.payload.byteLength);
  const [x, y, z, w] = [0, 1, 2, 3].map((index) => view.getInt16(2 + index * 2) / PLAYER_GRAVITY_ENTRY_STEPS);
  const frame = new THREE.Quaternion(x, y, z, w);
  return {
    gear: PLAYER_GRAVITY_GEAR_ORDER[entry.payload[0] ?? 0] ?? PLAYER_GRAVITY_GEAR_DEFAULT,
    stance: PLAYER_STANCE_KINDS[entry.payload[1] ?? 0] ?? 'none',
    frame: frame.lengthSq() > 0 ? frame.normalize() : new THREE.Quaternion(),
  };
}

/**
 * The others' gear: tells their characters which gear they wear, how they hold
 * on and which way is up for them, back to the default when a full snapshot
 * lists no gear entry.
 */
export class PlayerGravityRemote {
  private readonly keys = new Map<number, string>();

  /**
   * Creates a receiver.
   *
   * @param apply Shows a member's gear state (null: the default).
   */
  constructor(private readonly apply: (member: number, wire: PlayerGravityWire | null) => void) {}

  /**
   * Takes a member's snapshot.
   *
   * @param member Member id.
   * @param snapshot Its snapshot.
   */
  incoming(member: number, snapshot: PlayerBallSnapshot): void {
    if (!snapshot.gear) {
      if (snapshot.full) this.drop(member);
      return;
    }
    const wire = playerGravityEntryRead(snapshot.gear);
    const key = playerGravityWireKey(wire);
    if (this.keys.get(member) === key) return;
    this.keys.set(member, key);
    this.apply(member, wire);
  }

  /**
   * Forgets members that left.
   *
   * @param keep Whether a member stays.
   */
  keepMembers(keep: (member: number) => boolean): void {
    [...this.keys.keys()].filter((member) => !keep(member)).forEach((member) => this.drop(member));
  }

  /** Forgets every member. */
  clear(): void {
    this.keepMembers(() => false);
  }

  /**
   * Sets a member back to the default.
   *
   * @param member Member id.
   */
  private drop(member: number): void {
    if (!this.keys.delete(member)) return;
    this.apply(member, null);
  }
}
