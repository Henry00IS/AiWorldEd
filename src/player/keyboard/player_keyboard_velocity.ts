/** Loudness of the softest playable touch, relative to a full strike. */
export const PLAYER_KEYBOARD_VELOCITY_SOFTEST_GAIN = 0.22;

/** Curve of loudness over strike strength (above 1: soft touches stay soft). */
const PLAYER_KEYBOARD_VELOCITY_CURVE = 1.6;

/**
 * Turns a strike strength into a note's loudness: a full strike (1) plays at
 * the instrument's level, a feather touch (0) at the softest gain.
 *
 * @param velocity Strike strength from 0 to 1 (clamped; non-finite is full).
 * @returns Gain from the softest gain to 1.
 */
export function playerKeyboardVelocityGain(velocity: number): number {
  const strength = Number.isFinite(velocity) ? Math.min(1, Math.max(0, velocity)) : 1;
  const curved = Math.pow(strength, PLAYER_KEYBOARD_VELOCITY_CURVE);
  return PLAYER_KEYBOARD_VELOCITY_SOFTEST_GAIN + (1 - PLAYER_KEYBOARD_VELOCITY_SOFTEST_GAIN) * curved;
}
