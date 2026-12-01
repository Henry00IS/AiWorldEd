import * as THREE from 'three';
import type { PresenceGravity } from '@/collaboration/shared/presence_frame.js';
import type { PlayerStanceKind } from '@/player/stance/player_stance_kind.js';
import { PLAYER_GRAVITY_GEAR_DEFAULT, type PlayerGravityGear } from './player_gravity_gear.js';

/** Gears in their presence order (index = value in the gravity extension). */
const PLAYER_GRAVITY_WIRE_GEARS: readonly PlayerGravityGear[] = ['none', 'boots', 'climb'];
/** Stances in their presence order (index = value in the gravity extension). */
const PLAYER_GRAVITY_WIRE_STANCES: readonly PlayerStanceKind[] = ['none', 'climb', 'hang', 'pull'];
/** Turn of the gravity frame below which it still counts as upright, in radians. */
const PLAYER_GRAVITY_WIRE_UPRIGHT_RADIANS = THREE.MathUtils.degToRad(0.5);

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
 * Returns whether a state is the default one (no gear, not holding on,
 * upright), which presence leaves out.
 *
 * @param wire Wire state.
 * @returns True for the default state.
 */
export function playerGravityWireIsDefault(wire: PlayerGravityWire): boolean {
  const upright = wire.frame.angleTo(new THREE.Quaternion()) < PLAYER_GRAVITY_WIRE_UPRIGHT_RADIANS;
  return wire.gear === PLAYER_GRAVITY_GEAR_DEFAULT && wire.stance === 'none' && upright;
}

/**
 * Builds the presence gravity extension of a state.
 *
 * @param wire Wire state.
 * @returns Extension, or undefined for the default state.
 */
export function playerGravityWireToPresence(wire: PlayerGravityWire): PresenceGravity | undefined {
  if (playerGravityWireIsDefault(wire)) return undefined;
  const { x, y, z, w } = wire.frame;
  return {
    gear: PLAYER_GRAVITY_WIRE_GEARS.indexOf(wire.gear),
    stance: PLAYER_GRAVITY_WIRE_STANCES.indexOf(wire.stance),
    quaternion: [x, y, z, w],
  };
}

/**
 * Reads a presence gravity extension; values this client does not know read as
 * the defaults.
 *
 * @param gravity Extension, or undefined (the default state).
 * @returns Wire state, or null for the default state.
 */
export function playerGravityWireFromPresence(gravity: PresenceGravity | undefined): PlayerGravityWire | null {
  if (!gravity) return null;
  const frame = new THREE.Quaternion(...gravity.quaternion);
  return {
    gear: PLAYER_GRAVITY_WIRE_GEARS[gravity.gear] ?? PLAYER_GRAVITY_GEAR_DEFAULT,
    stance: PLAYER_GRAVITY_WIRE_STANCES[gravity.stance] ?? 'none',
    frame: frame.lengthSq() > 0 ? frame.normalize() : new THREE.Quaternion(),
  };
}
