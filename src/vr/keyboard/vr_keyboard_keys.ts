import * as THREE from 'three';
import {
  PLAYER_KEYBOARD_KEY_COUNT,
  PLAYER_KEYBOARD_PLAY_HEIGHT_METERS,
} from '@/player/keyboard/player_keyboard_constants.js';
import { PLAYER_KEYBOARD_WIDTH_METERS, playerKeyboardIsWhite } from '@/player/keyboard/player_keyboard_model.js';

/** Key sizes of the keyboard toy, in its local space (see the model). */
export const VR_KEYBOARD_WHITE_WIDTH = 0.03;
export const VR_KEYBOARD_BLACK_HALF_WIDTH = 0.0085;
export const VR_KEYBOARD_WHITE_FRONT_Z = -0.07;
export const VR_KEYBOARD_BACK_Z = 0.07;
export const VR_KEYBOARD_BLACK_FRONT_Z = -0.015;
export const VR_KEYBOARD_WHITE_TOP = PLAYER_KEYBOARD_PLAY_HEIGHT_METERS;
export const VR_KEYBOARD_BLACK_TOP = PLAYER_KEYBOARD_PLAY_HEIGHT_METERS + 0.012;

/** How deep a fingertip must sink into a key top to press it (meters). */
export const VR_KEYBOARD_PRESS_DEPTH = 0.003;

/** Fingertip speed into a key below which a strike is as soft as it gets (m/s). */
export const VR_KEYBOARD_STRIKE_SOFT_SPEED = 0.05;

/** Fingertip speed into a key that strikes it at full strength (m/s). */
export const VR_KEYBOARD_STRIKE_FULL_SPEED = 0.9;

/**
 * Turns the speed a fingertip moves down into a key into a strike strength.
 *
 * @param downSpeed Downward speed in meters per second.
 * @returns Strength from 0 (feather touch) to 1 (full strike).
 */
export function vrKeyboardStrikeVelocity(downSpeed: number): number {
  if (!Number.isFinite(downSpeed)) return 1;
  const span = VR_KEYBOARD_STRIKE_FULL_SPEED - VR_KEYBOARD_STRIKE_SOFT_SPEED;
  return Math.min(1, Math.max(0, (downSpeed - VR_KEYBOARD_STRIKE_SOFT_SPEED) / span));
}

/**
 * Below this a fingertip has gone past the key (or reaches from under the
 * case).
 */
export const VR_KEYBOARD_REACH_DEPTH = 0.05;

/**
 * Builds the key index of each white key, left to right.
 *
 * @returns Key indices.
 */
function vrKeyboardWhiteKeys(): number[] {
  const keys: number[] = [];
  for (let index = 0; index < PLAYER_KEYBOARD_KEY_COUNT; index++) if (playerKeyboardIsWhite(index)) keys.push(index);
  return keys;
}

/**
 * Builds the black key sitting on each boundary between white keys (index =
 * whites to its left), or -1.
 *
 * @returns Key indices by boundary.
 */
function vrKeyboardBlackKeys(): number[] {
  const boundaries = new Array<number>(VR_KEYBOARD_WHITE_KEYS.length + 1).fill(-1);
  let whites = 0;
  for (let index = 0; index < PLAYER_KEYBOARD_KEY_COUNT; index++) {
    if (playerKeyboardIsWhite(index)) whites++;
    else boundaries[whites] = index;
  }
  return boundaries;
}

/** White keys, left to right. */
const VR_KEYBOARD_WHITE_KEYS = vrKeyboardWhiteKeys();

/** Black keys by white-key boundary. */
const VR_KEYBOARD_BLACK_KEYS = vrKeyboardBlackKeys();

/** A key found under a point. */
export interface VrKeyboardKeyHit {
  key: number;
  top: number;
}

/**
 * Finds the key under a point in the keyboard's local space (black keys win
 * where they cover a white key).
 *
 * @param local Point in the keyboard's local space.
 * @param hit Written with the key index and its top height.
 * @returns True when a key is under the point.
 */
export function vrKeyboardKeyAt(local: THREE.Vector3, hit: VrKeyboardKeyHit): boolean {
  if (local.z < VR_KEYBOARD_WHITE_FRONT_Z || local.z > VR_KEYBOARD_BACK_Z) return false;
  const across = PLAYER_KEYBOARD_WIDTH_METERS / 2 - local.x;
  if (across < 0 || across >= PLAYER_KEYBOARD_WIDTH_METERS) return false;
  const boundary = Math.round(across / VR_KEYBOARD_WHITE_WIDTH);
  const black = VR_KEYBOARD_BLACK_KEYS[boundary] ?? -1;
  const nearBoundary = Math.abs(across - boundary * VR_KEYBOARD_WHITE_WIDTH) < VR_KEYBOARD_BLACK_HALF_WIDTH;
  const isBlack = black >= 0 && nearBoundary && local.z >= VR_KEYBOARD_BLACK_FRONT_Z;
  const white = VR_KEYBOARD_WHITE_KEYS[Math.floor(across / VR_KEYBOARD_WHITE_WIDTH)];
  if (!isBlack && white === undefined) return false;
  hit.key = isBlack ? black : (white ?? -1);
  hit.top = isBlack ? VR_KEYBOARD_BLACK_TOP : VR_KEYBOARD_WHITE_TOP;
  return true;
}

/**
 * Tells whether a fingertip presses the key under it.
 *
 * @param tipBottom Lowest point of the fingertip (local height).
 * @param top Key top height.
 * @param wasPressing Whether this finger pressed this key last frame (a key
 *   that is down already lets go only once the finger lifts off it).
 * @returns True while pressed.
 */
export function vrKeyboardTipPresses(tipBottom: number, top: number, wasPressing: boolean): boolean {
  if (tipBottom < top - VR_KEYBOARD_REACH_DEPTH) return false;
  return tipBottom < top - (wasPressing ? 0 : VR_KEYBOARD_PRESS_DEPTH);
}
