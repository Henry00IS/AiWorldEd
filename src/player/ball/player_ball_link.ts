import type * as THREE from 'three';
import type { PlayerGravityWire } from '@/player/gravity/player_gravity_remote.js';
import type { ToyEntry } from '@/collaboration/shared/toy_frame.js';
import type { PhysicsToyKind } from '@/physics/ball/physics_ball_constants.js';
import type { PlayerCharacterHandTargets } from '@/player/character/player_character_hand_targets.js';
import type { PlayerToyKind } from '@/player/toy/player_toy_kind.js';

/** One toy (a ball or a paper plane) as its thrower publishes it. */
export interface PlayerBallState {
  /** Id, unique among the thrower's toys (1..4). */
  id: number;
  /** Toy kind (a tennis ball when absent). */
  kind?: PhysicsToyKind;
  /** Center position. */
  position: [number, number, number];
  /** Velocity in meters per second. */
  velocity: [number, number, number];
  /** Whether it rests. */
  sleeping: boolean;
  /** Whether it rolls or slides on a surface (no gravity arc). */
  rolling: boolean;
  /** Bounces so far (receivers compare it modulo 16). */
  bounces: number;
  /** Impact speed of the latest bounce in meters per second. */
  strength: number;
  /** Heading, pitch and bank in radians (paper planes only). */
  attitude?: [number, number, number];
  /**
   * Life count of its id (0 when absent): a new count means the id names a
   * newly thrown toy, which receivers place without interpolating from the old
   * one. The thrower counts spawns; on the wire it becomes a respawn flag.
   */
  spawn?: number;
}

/**
 * Names the toy a ball state or sample shows: its kind and spawn count. Two
 * states of one id naming different toys are never interpolated or blended.
 *
 * @param ball Ball state or sample.
 * @param ball.kind Toy kind (a tennis ball when absent).
 * @param ball.spawn Spawn count (0 when absent).
 * @returns Toy key.
 */
export function playerBallToyKey(ball: { kind?: PhysicsToyKind; spawn?: number }): string {
  return `${ball.kind ?? 'tennis'}:${ball.spawn ?? 0}`;
}

/** The thrower's balls at one of its simulation ticks. */
export interface PlayerBallSnapshot {
  /** True when every ball is listed (missing ones are gone). */
  full: boolean;
  /** Thrower simulation step the states belong to (wraps at 16 bits). */
  tick: number;
  /** Listed balls. */
  balls: PlayerBallState[];
  /**
   * Toy the thrower holds in play mode (null: empty hands), when announced
   * (full snapshots and changes); receivers keep the last one.
   */
  held?: PlayerToyKind | null;
  /**
   * Entries of the thrower's placed keyboard, when listed: one, or two while
   * its events overflow one entry (payloads are opaque here).
   */
  keyboard?: ToyEntry[];
  /** Entry of the thrower's hooked grapple beam, or of a shot just missed. */
  grapple?: ToyEntry;
  /** Entry of the thrower's gear, while it is not the default (boots, upright). */
  gear?: ToyEntry;
}

/** Another member in play mode, as this client shows them. */
export interface PlayerBallPlayer {
  member: number;
  /** Shown feet position. */
  feet: THREE.Vector3;
  /** Smoothed velocity in meters per second. */
  velocity: THREE.Vector3;
}

/** What the room tells the ball system. */
export interface PlayerBallLinkListener {
  /**
   * Another member's latest snapshot of its own balls.
   *
   * @param member Thrower, stamped by the relay.
   * @param snapshot Its balls.
   */
  snapshot(member: number, snapshot: PlayerBallSnapshot): void;
  /**
   * A new member joined the room; a thrower with live balls owes it a full
   * snapshot, since resting balls are never repeated.
   *
   * @param member Member id.
   */
  memberJoined(member: number): void;
  /**
   * A member left the room.
   *
   * @param member Member id.
   */
  memberLeft(member: number): void;
}

/**
 * Room link of the ball system. Present only while in a synced room whose relay
 * supports toy frames; sending is low priority and may drop.
 */
export interface PlayerBallLink {
  /**
   * Returns this client's relay user id.
   *
   * @returns User id.
   */
  self(): number;
  /**
   * Lists the other members in play mode with their shown position and
   * velocity.
   *
   * @returns Players.
   */
  players(): PlayerBallPlayer[];
  /**
   * Returns a member's collaboration color.
   *
   * @param member Member id.
   * @returns Hex color.
   */
  colorOf(member: number): number;
  /**
   * Sends a snapshot of this client's own balls.
   *
   * @param snapshot Every own ball or the ones that changed.
   * @returns True when the snapshot went out (or was dropped because the relay
   *   would refuse it and close the connection).
   */
  publish(snapshot: PlayerBallSnapshot): boolean;
  /**
   * Sets or clears the listener.
   *
   * @param listener Listener, or null.
   */
  listen(listener: PlayerBallLinkListener | null): void;
  /**
   * Puts a member's character hands on targets, or frees them.
   *
   * @param member Member id.
   * @param hands Hand targets, or null.
   */
  handsSet?(member: number, hands: PlayerCharacterHandTargets | null): void;
  /**
   * Points a member's character at the anchor of its grapple beam (it reaches
   * for it and draws the beam), or lets go.
   *
   * @param member Member id.
   * @param anchor Anchor, or null.
   */
  reachSet?(member: number, anchor: THREE.Vector3 | null): void;
  /**
   * Shows a member's gear, stance and gravity frame on its character, or the
   * default (boots, upright).
   *
   * @param member Member id.
   * @param wire Gear state, or null for the default.
   */
  gearSet?(member: number, wire: PlayerGravityWire | null): void;
  /**
   * Flickers a member's missed grapple shot from its gun out to an end.
   *
   * @param member Member id.
   * @param end End of the flicker.
   */
  missSet?(member: number, end: THREE.Vector3): void;
}
