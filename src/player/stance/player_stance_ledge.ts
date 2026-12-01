import * as THREE from 'three';
import type { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import {
  PLAYER_COLLIDER_HEIGHT_METERS,
  PLAYER_COLLIDER_RADIUS_METERS,
  PLAYER_MIN_WALKABLE_NORMAL_Y,
} from '@/player/player_constants.js';
import { PLAYER_STANCE_HANG_BELOW_TOP_METERS, PLAYER_STANCE_WALL_GAP_METERS } from './player_stance_constants.js';

/** A ledge to hang from: the wall below its edge and the top above it. */
export interface PlayerStanceLedge {
  /** Point on the ledge's top just past its edge. */
  top: THREE.Vector3;
  /** Unit level outward normal of the wall below the edge. */
  normal: THREE.Vector3;
  /** Point on the wall face below the edge. */
  wall: THREE.Vector3;
}

const WALL_PROBE_HEIGHT_METERS = 0.9;
const WALL_PROBE_STEP_METERS = 0.1;
const WALL_REACH_METERS = PLAYER_COLLIDER_RADIUS_METERS + 0.45;
const WALL_MIN_LEVEL_NORMAL = 0.7;
const TOP_INSET_METERS = 0.15;
const TOP_PROBE_ABOVE_METERS = 0.25;
const CLEAR_ABOVE_METERS = 0.12;
const CLEAR_OUTSIDE_METERS = 0.25;
const STAND_INSET_METERS = PLAYER_COLLIDER_RADIUS_METERS + 0.12;
const DOWN = new THREE.Vector3(0, -1, 0);
const probe = new THREE.Vector3();
const inward = new THREE.Vector3();

/**
 * Creates an empty ledge.
 *
 * @returns Ledge.
 */
export function createPlayerStanceLedge(): PlayerStanceLedge {
  return { top: new THREE.Vector3(), normal: new THREE.Vector3(), wall: new THREE.Vector3() };
}

/**
 * Finds a ledge in front of the feet: a steep wall, a walkable top within a
 * height range above the feet, nothing more of the wall above the edge, and
 * room to stand on the top.
 *
 * @param world Collision world.
 * @param feet Feet position.
 * @param facing Direction toward the wall (any length, its level part counts).
 * @param minRise Lowest top above the feet.
 * @param maxRise Highest top above the feet.
 * @param out Ledge written when found.
 * @returns True when a ledge was found.
 */
export function playerStanceLedgeFind(
  world: PlayerCollisionWorld,
  feet: THREE.Vector3,
  facing: THREE.Vector3,
  minRise: number,
  maxRise: number,
  out: PlayerStanceLedge,
): boolean {
  if (!playerStanceLedgeWall(world, feet, facing, maxRise, out)) return false;
  if (!playerStanceLedgeTop(world, feet, minRise, maxRise, out)) return false;
  return playerStanceLedgeClear(world, out);
}

/**
 * Finds the wall in front of the body: at chest height, or higher up to just
 * below the highest top (so a thin lip such as a bridge's edge is found too).
 *
 * @param world Collision world.
 * @param feet Feet position.
 * @param facing Direction toward the wall.
 * @param maxRise Highest top above the feet.
 * @param out Ledge whose wall and normal are written.
 * @returns True when a steep wall is in reach.
 */
function playerStanceLedgeWall(
  world: PlayerCollisionWorld,
  feet: THREE.Vector3,
  facing: THREE.Vector3,
  maxRise: number,
  out: PlayerStanceLedge,
): boolean {
  inward.set(facing.x, 0, facing.z);
  if (inward.lengthSq() < 1e-6) return false;
  inward.normalize();
  for (let height = WALL_PROBE_HEIGHT_METERS; height < maxRise; height += WALL_PROBE_STEP_METERS) {
    probe.copy(feet).setY(feet.y + height);
    const hit = world.raycastNearest(probe, inward, WALL_REACH_METERS);
    if (!hit) continue;
    out.normal.set(hit.normal.x, 0, hit.normal.z);
    if (out.normal.length() < WALL_MIN_LEVEL_NORMAL) return false;
    out.normal.normalize();
    out.wall.copy(hit.point);
    return true;
  }
  return false;
}

/**
 * Finds the walkable top just past the wall.
 *
 * @param world Collision world.
 * @param feet Feet position.
 * @param minRise Lowest top above the feet.
 * @param maxRise Highest top above the feet.
 * @param out Ledge whose top is written.
 * @returns True when a top is within the range.
 */
function playerStanceLedgeTop(
  world: PlayerCollisionWorld,
  feet: THREE.Vector3,
  minRise: number,
  maxRise: number,
  out: PlayerStanceLedge,
): boolean {
  probe.copy(out.wall).addScaledVector(out.normal, -TOP_INSET_METERS);
  probe.y = feet.y + maxRise + TOP_PROBE_ABOVE_METERS;
  const hit = world.raycastNearest(probe, DOWN, maxRise - minRise + TOP_PROBE_ABOVE_METERS);
  if (!hit || hit.normal.y < PLAYER_MIN_WALKABLE_NORMAL_Y) return false;
  out.top.copy(hit.point);
  const rise = hit.point.y - feet.y;
  return rise >= minRise && rise <= maxRise;
}

/**
 * Checks that the wall ends at the edge and the body fits standing on the top.
 *
 * @param world Collision world.
 * @param ledge Ledge found so far.
 * @returns True when the ledge can be climbed onto.
 */
function playerStanceLedgeClear(world: PlayerCollisionWorld, ledge: PlayerStanceLedge): boolean {
  probe.copy(ledge.top).addScaledVector(ledge.normal, TOP_INSET_METERS + CLEAR_OUTSIDE_METERS);
  probe.y += CLEAR_ABOVE_METERS;
  inward.copy(ledge.normal).negate();
  if (world.raycastNearest(probe, inward, CLEAR_OUTSIDE_METERS * 2)) return false;
  playerStanceLedgeStand(ledge, probe);
  probe.y += PLAYER_COLLIDER_RADIUS_METERS + 0.05;
  const headroom = PLAYER_COLLIDER_HEIGHT_METERS - PLAYER_COLLIDER_RADIUS_METERS * 2;
  return !world.castSphere(probe, THREE.Object3D.DEFAULT_UP, PLAYER_COLLIDER_RADIUS_METERS * 0.9, headroom);
}

/**
 * Writes where the feet stand after pulling up onto a ledge.
 *
 * @param ledge Ledge.
 * @param target Destination.
 * @returns The target.
 */
export function playerStanceLedgeStand(ledge: PlayerStanceLedge, target: THREE.Vector3): THREE.Vector3 {
  target.copy(ledge.top).addScaledVector(ledge.normal, TOP_INSET_METERS - STAND_INSET_METERS);
  target.y = ledge.top.y + 0.02;
  return target;
}

/**
 * Writes where the feet hang below a ledge (hands on the edge, body against the
 * wall).
 *
 * @param ledge Ledge.
 * @param target Destination.
 * @returns The target.
 */
export function playerStanceLedgeHangFeet(ledge: PlayerStanceLedge, target: THREE.Vector3): THREE.Vector3 {
  target.copy(ledge.wall).addScaledVector(ledge.normal, PLAYER_COLLIDER_RADIUS_METERS + PLAYER_STANCE_WALL_GAP_METERS);
  target.y = ledge.top.y - PLAYER_STANCE_HANG_BELOW_TOP_METERS;
  return target;
}
