import { VR_HAND_INDEX_TIP, VR_HAND_THUMB_TIP, VR_HAND_WRIST } from './vr_hand_joints.js';
import type { VrHandPose } from './vr_hand_pose.js';

/** Thumb to index tip distance that starts and ends a pinch (meters). */
export const VR_HAND_PINCH_ON_METERS = 0.018;
export const VR_HAND_PINCH_OFF_METERS = 0.032;

/** Mean middle, ring and pinky tip to wrist distance of a fist (meters). */
export const VR_HAND_FIST_ON_METERS = 0.105;
export const VR_HAND_FIST_OFF_METERS = 0.125;

/** Middle, ring and pinky tips. */
const VR_HAND_FIST_TIPS: readonly number[] = [14, 19, 24];

/**
 * Tells whether a tracked hand pinches, with hysteresis.
 *
 * @param pose Hand pose.
 * @param wasPinching Whether it pinched last frame.
 * @returns True while pinching.
 */
export function vrHandGesturePinch(pose: VrHandPose, wasPinching: boolean): boolean {
  const distance = pose.jointDistance(VR_HAND_THUMB_TIP, VR_HAND_INDEX_TIP);
  return distance < (wasPinching ? VR_HAND_PINCH_OFF_METERS : VR_HAND_PINCH_ON_METERS);
}

/**
 * Tells whether a tracked hand makes a fist (to grab), with hysteresis.
 *
 * @param pose Hand pose.
 * @param wasFist Whether it was a fist last frame.
 * @returns True while a fist.
 */
export function vrHandGestureFist(pose: VrHandPose, wasFist: boolean): boolean {
  let sum = 0;
  for (let index = 0; index < VR_HAND_FIST_TIPS.length; index++)
    sum += pose.jointDistance(VR_HAND_FIST_TIPS[index] ?? 0, VR_HAND_WRIST);
  const mean = sum / VR_HAND_FIST_TIPS.length;
  return mean < (wasFist ? VR_HAND_FIST_OFF_METERS : VR_HAND_FIST_ON_METERS);
}
