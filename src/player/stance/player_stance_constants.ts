/** Lowest ledge top (above the feet) the player grabs while airborne. */
export const PLAYER_STANCE_GRAB_MIN_RISE_METERS = 1.2;

/**
 * Lowest ledge top (above the feet) pulled up onto at once while airborne; tops
 * between this and the hanging range are climbed over without hanging first.
 */
export const PLAYER_STANCE_MANTLE_MIN_RISE_METERS = 0.5;

/**
 * Highest ledge top (above the feet) the player grabs while airborne: just over
 * the hanging height, so a falling body grabs as its hands come down onto the
 * edge and never pulls itself up into the hang.
 */
export const PLAYER_STANCE_GRAB_MAX_RISE_METERS = 1.95;

/** Largest tilt of the body's up from world up at which ledges are grabbed. */
export const PLAYER_STANCE_GRAB_MAX_TILT_RADIANS = 0.35;

/**
 * How far below the ledge top the feet hang: the character's shoulders plus a
 * straight arm reaching up to the edge (hands on the edge, arms straight).
 */
export const PLAYER_STANCE_HANG_BELOW_TOP_METERS = 1.85;

/** Rate (per second) at which a fresh grab settles into the hanging spot. */
export const PLAYER_STANCE_HANG_SETTLE_RATE_PER_SECOND = 18;

/** Sideways speed while shimmying along a ledge. */
export const PLAYER_STANCE_SHIMMY_SPEED_METERS_PER_SECOND = 1.4;

/** Seconds a pull-up onto a ledge takes. */
export const PLAYER_STANCE_PULL_UP_SECONDS = 0.6;

/** Part of the pull-up spent lifting the body before it moves over the edge. */
export const PLAYER_STANCE_PULL_UP_LIFT_PART = 0.6;

/** Seconds after letting go before the player grabs or climbs again. */
export const PLAYER_STANCE_REGRAB_SECONDS = 0.35;

/**
 * Least steepness of a climbable wall in degrees (angle between the wall and
 * the floor plane).
 */
export const PLAYER_STANCE_CLIMB_MIN_STEEPNESS_DEGREES = 70;

/** Most a climbable wall may hang over, as the lowest up part of its normal. */
export const PLAYER_STANCE_CLIMB_MIN_NORMAL_UP = -0.5;

/** Speed climbing up or down a wall. */
export const PLAYER_STANCE_CLIMB_SPEED_METERS_PER_SECOND = 1.8;

/** Speed climbing sideways along a wall. */
export const PLAYER_STANCE_CLIMB_SIDE_SPEED_METERS_PER_SECOND = 1.5;

/** Gap kept between the body and a climbed wall. */
export const PLAYER_STANCE_WALL_GAP_METERS = 0.04;

/** Speed away from the wall when jumping off a climbed wall. */
export const PLAYER_STANCE_CLIMB_JUMP_OUT_METERS_PER_SECOND = 4;

/** Speed upward when jumping off a climbed wall. */
export const PLAYER_STANCE_CLIMB_JUMP_UP_METERS_PER_SECOND = 4.5;

/**
 * Fewest seconds a right-angle turn around a corner of a ledge takes while
 * hanging; smaller bends take proportionally less.
 */
export const PLAYER_STANCE_CORNER_SECONDS = 0.45;

/** Average speed of the feet swinging around a wide (outside) corner. */
export const PLAYER_STANCE_CORNER_SPEED_METERS_PER_SECOND = 2;
