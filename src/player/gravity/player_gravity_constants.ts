import { PLAYER_GRAVITY_METERS_PER_SECOND_SQUARED } from '@/player/player_constants.js';

/**
 * Pull of a gravity boots surface field in meters per second squared (as strong
 * as world gravity, so jumps feel the same on every surface).
 */
export const PLAYER_GRAVITY_FIELD_PULL_METERS_PER_SECOND_SQUARED = PLAYER_GRAVITY_METERS_PER_SECOND_SQUARED;

/**
 * Farthest surface that still attracts the boots; beyond it world gravity takes
 * over (short, so surfaces merely flown over do not tilt the player).
 */
export const PLAYER_GRAVITY_FIELD_RANGE_METERS = 1.5;

/**
 * How much farther than the range the surface already pulling keeps pulling, so
 * a jump off it or a low orbit around it does not drop the pull.
 */
export const PLAYER_GRAVITY_FIELD_HOLD_METERS = 1;

/**
 * How much closer another surface must be than the one attracting the boots
 * before it takes over (keeps the pull from flickering between two surfaces at
 * about the same distance).
 */
export const PLAYER_GRAVITY_FIELD_SWITCH_MARGIN_METERS = 0.25;

/**
 * Height above the feet from which the nearest surface is measured (a little up
 * the shins, so the floor being stood on does not count as zero distance).
 */
export const PLAYER_GRAVITY_FIELD_PROBE_HEIGHT_METERS = 0.1;

/** Fastest turn of the body's up while airborne, in radians per second. */
export const PLAYER_GRAVITY_AIR_TURN_RADIANS_PER_SECOND = 5;

/** Fastest turn of the body's up while walking over curves and slopes. */
export const PLAYER_GRAVITY_GROUND_TURN_RADIANS_PER_SECOND = 9;

/**
 * Steepest surface (angle between the surface normal and the body's up) the
 * boots walk onto when walking into it; the body turns onto it.
 */
export const PLAYER_GRAVITY_WALL_STEP_MAX_DEGREES = 135;

/**
 * Reach below the feet within which the boots wrap around an outer edge instead
 * of letting go (walking off the top of a box onto its side).
 */
export const PLAYER_GRAVITY_WRAP_REACH_METERS = 0.6;

/** Rate (per second) at which the camera's frame eases onto the body's up. */
export const PLAYER_GRAVITY_VIEW_RATE_PER_SECOND = 8;

/**
 * Rate (per second) at which the camera's frame eases onto the body's up while
 * airborne, where the body only turns smoothly (so the camera is right side up
 * by the time a righting fall lands).
 */
export const PLAYER_GRAVITY_VIEW_AIR_RATE_PER_SECOND = 16;

/**
 * Part of the predicted time to the landing in which the camera finishes
 * righting itself (so it is upright before the feet touch down).
 */
export const PLAYER_GRAVITY_RIGHTING_LEAD = 0.4;

/** Slowest righting of the body while falling, in radians per second. */
export const PLAYER_GRAVITY_RIGHTING_MIN_RADIANS_PER_SECOND = 2.5;

/** Fastest righting of the body while falling, in radians per second. */
export const PLAYER_GRAVITY_RIGHTING_MAX_RADIANS_PER_SECOND = 14;

/** Longest fall looked ahead when predicting the landing, in seconds. */
export const PLAYER_GRAVITY_LANDING_LOOKAHEAD_SECONDS = 1.5;

/** Time steps of the landing prediction. */
export const PLAYER_GRAVITY_LANDING_STEPS = 10;

/** Angle below which a body counts as standing upright, in radians. */
export const PLAYER_GRAVITY_UPRIGHT_RADIANS = 1e-3;
