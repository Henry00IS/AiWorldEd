import * as THREE from 'three';
import type { VrHandedness } from '@/vr/input/vr_hand_slot.js';
import { VR_HAND_INDEX_TIP, VR_HAND_MIDDLE_PROXIMAL, VR_HAND_THUMB_TIP, VR_HAND_WRIST } from './vr_hand_joints.js';
import type { VrHandPose } from './vr_hand_pose.js';

/** Thumb to index tip distance that starts and ends a pinch (meters). */
export const VR_HAND_PINCH_ON_METERS = 0.018;
export const VR_HAND_PINCH_OFF_METERS = 0.032;

/** Mean middle, ring and pinky tip to wrist distance of a fist (meters). */
export const VR_HAND_FIST_ON_METERS = 0.105;
export const VR_HAND_FIST_OFF_METERS = 0.125;

/**
 * Pinky-to-index knuckle line to world up (cosine) at which a hand counts as on
 * its edge, thumb side up (a handshake), and below which it stops.
 */
export const VR_HAND_EDGE_UP_ON = 0.75;
export const VR_HAND_EDGE_UP_OFF = 0.5;

/** Index and pinky knuckles. */
const VR_HAND_INDEX_PROXIMAL = 6;
const VR_HAND_PINKY_PROXIMAL = 21;

const VR_HAND_UP = new THREE.Vector3(0, 1, 0);
const vrHandAlong = new THREE.Vector3();
const vrHandAcross = new THREE.Vector3();
const vrHandScratch = new THREE.Vector3();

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

/**
 * Direction out of the palm (away from the back of the hand).
 *
 * @param pose Hand pose.
 * @param handedness Which hand.
 * @param target Receives the unit normal.
 * @returns The target.
 */
export function vrHandPalmNormal(pose: VrHandPose, handedness: VrHandedness, target: THREE.Vector3): THREE.Vector3 {
  pose.copyJointTo(VR_HAND_MIDDLE_PROXIMAL, vrHandAlong).sub(pose.copyJointTo(VR_HAND_WRIST, vrHandScratch));
  pose.copyJointTo(VR_HAND_INDEX_PROXIMAL, vrHandAcross).sub(pose.copyJointTo(VR_HAND_PINKY_PROXIMAL, vrHandScratch));
  if (handedness === 'left') return target.crossVectors(vrHandAlong, vrHandAcross).normalize();
  return target.crossVectors(vrHandAcross, vrHandAlong).normalize();
}

/**
 * Tells whether a tracked hand stands on its edge with the thumb side up (a
 * handshake), with hysteresis. Unlike palm up, this never faces the palm at the
 * eyes, which is the headset's own menu gesture.
 *
 * @param pose Hand pose.
 * @param wasUp Whether it stood on its edge last frame.
 * @returns True while on its edge.
 */
export function vrHandGestureEdgeUp(pose: VrHandPose, wasUp: boolean): boolean {
  pose.copyJointTo(VR_HAND_INDEX_PROXIMAL, vrHandAcross).sub(pose.copyJointTo(VR_HAND_PINKY_PROXIMAL, vrHandScratch));
  const up = vrHandAcross.normalize().dot(VR_HAND_UP);
  return up > (wasUp ? VR_HAND_EDGE_UP_OFF : VR_HAND_EDGE_UP_ON);
}
