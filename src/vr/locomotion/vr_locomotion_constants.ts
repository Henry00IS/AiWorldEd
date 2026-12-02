import { PLAYER_WALK_SPEED_METERS_PER_SECOND } from '@/player/player_constants.js';

/** One snap turn step: 45 degrees. */
export const VR_LOCOMOTION_SNAP_TURN_RADIANS = Math.PI / 4;

/** Thumbstick sideways travel that fires a snap turn. */
export const VR_LOCOMOTION_SNAP_TURN_ENGAGE = 0.7;

/** Thumbstick sideways travel below which the next snap turn is armed again. */
export const VR_LOCOMOTION_SNAP_TURN_REARM = 0.35;

/** Thumbstick travel ignored around the center (worn sticks drift). */
export const VR_LOCOMOTION_STICK_DEADZONE = 0.15;

/**
 * Response curve past the deadzone: above 1 gives fine, slow steps on a light
 * push and full speed at the rim.
 */
export const VR_LOCOMOTION_STICK_CURVE = 1.6;

/**
 * Comfortable walking speed with the stick fully pushed (slower than desktop
 * play, which is uncomfortable in a headset).
 */
export const VR_LOCOMOTION_WALK_SPEED_METERS_PER_SECOND = 2.6;

/** Speed while the stick is clicked in (the desktop walk speed). */
export const VR_LOCOMOTION_RUN_SPEED_METERS_PER_SECOND = PLAYER_WALK_SPEED_METERS_PER_SECOND;

/** Thumbstick forward travel that starts aiming a teleport. */
export const VR_LOCOMOTION_TELEPORT_ENGAGE = 0.7;

/** Thumbstick forward travel below which an aimed teleport is taken. */
export const VR_LOCOMOTION_TELEPORT_RELEASE = 0.25;

/** Launch speed of the teleport arc. */
export const VR_LOCOMOTION_TELEPORT_ARC_SPEED_METERS_PER_SECOND = 9;

/** Gravity bending the teleport arc. */
export const VR_LOCOMOTION_TELEPORT_ARC_GRAVITY = 9.81;

/** Time step between teleport arc points. */
export const VR_LOCOMOTION_TELEPORT_ARC_STEP_SECONDS = 1 / 30;

/** Most points on the teleport arc. */
export const VR_LOCOMOTION_TELEPORT_ARC_MAX_POINTS = 96;

/**
 * Largest play-space step followed in one frame; a bigger jump of the head is a
 * tracking glitch or a recenter and only moves the rig.
 */
export const VR_LOCOMOTION_ROOM_STEP_MAX_METERS = 1;

/**
 * Height of the floor the VR player stands on where the level has nothing
 * underneath (the editor's grid plane): an empty or half-built level is never
 * an endless fall in a headset.
 */
export const VR_LOCOMOTION_VOID_FLOOR_Y = 0;

/** How far below the void floor real level geometry still counts as ground. */
export const VR_LOCOMOTION_VOID_PROBE_METERS = 500;
