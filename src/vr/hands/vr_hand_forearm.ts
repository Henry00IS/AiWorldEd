import * as THREE from 'three';
import type { VrHandedness } from '@/vr/input/vr_hand_slot.js';

/** Upper arm and forearm lengths of an adult (meters, joint to joint). */
export const VR_HAND_UPPER_ARM_LENGTH = 0.3;
export const VR_HAND_FOREARM_LENGTH = 0.27;

/**
 * Largest angle between the hand and the forearm the drawn wrist bends to (a
 * real wrist bends about 70 to 80 degrees; less keeps the skin seamless).
 */
export const VR_HAND_WRIST_BEND_MAX = THREE.MathUtils.degToRad(60);

/** Shoulder joint below, beside and behind the eyes (meters). */
const VR_HAND_SHOULDER_DROP = 0.2;
const VR_HAND_SHOULDER_SIDE = 0.18;
const VR_HAND_SHOULDER_BACK = 0.06;

const VR_HAND_UP = new THREE.Vector3(0, 1, 0);
const vrHandFlat = new THREE.Vector3();
const vrHandSide = new THREE.Vector3();
const vrHandReach = new THREE.Vector3();
const vrHandPole = new THREE.Vector3();
const vrHandAxis = new THREE.Vector3();

/**
 * Estimates a shoulder joint from the head: below the eyes, to the hand's side
 * of the body and a little behind the face, turned with the head's yaw.
 *
 * @param head Head position (world).
 * @param forward Head forward direction (world; only its yaw counts).
 * @param handedness Which arm.
 * @param target Receives the shoulder.
 * @returns The target.
 */
export function vrHandShoulder(
  head: THREE.Vector3,
  forward: THREE.Vector3,
  handedness: VrHandedness,
  target: THREE.Vector3,
): THREE.Vector3 {
  vrHandFlat.set(forward.x, 0, forward.z);
  if (vrHandFlat.lengthSq() < 1e-8) vrHandFlat.set(0, 0, -1);
  vrHandFlat.normalize();
  vrHandSide.crossVectors(vrHandFlat, VR_HAND_UP).multiplyScalar(handedness === 'right' ? 1 : -1);
  return target
    .copy(head)
    .addScaledVector(VR_HAND_UP, -VR_HAND_SHOULDER_DROP)
    .addScaledVector(vrHandSide, VR_HAND_SHOULDER_SIDE)
    .addScaledVector(vrHandFlat, -VR_HAND_SHOULDER_BACK);
}

/**
 * Places the elbow of a two-bone arm reaching from the shoulder to the wrist:
 * on the circle where both bones meet, at its lowest point (an arm out of reach
 * stays straight toward the hand).
 *
 * @param shoulder Shoulder joint.
 * @param wrist Wrist joint.
 * @param target Receives the elbow.
 * @returns The target.
 */
export function vrHandElbow(shoulder: THREE.Vector3, wrist: THREE.Vector3, target: THREE.Vector3): THREE.Vector3 {
  const upper = VR_HAND_UPPER_ARM_LENGTH;
  const fore = VR_HAND_FOREARM_LENGTH;
  vrHandReach.subVectors(wrist, shoulder);
  const distance = THREE.MathUtils.clamp(vrHandReach.length(), 0.05, upper + fore - 1e-4);
  if (vrHandReach.lengthSq() < 1e-8) vrHandReach.set(0, -1, 0);
  vrHandReach.normalize();
  const along = (upper * upper - fore * fore + distance * distance) / (2 * distance);
  const radius = Math.sqrt(Math.max(0, upper * upper - along * along));
  vrHandPole.set(0, -1, 0);
  vrHandPole.addScaledVector(vrHandReach, -vrHandPole.dot(vrHandReach));
  if (vrHandPole.lengthSq() < 1e-8) vrHandPole.set(1, 0, 0).addScaledVector(vrHandReach, -vrHandReach.x);
  vrHandPole.normalize();
  return target.copy(shoulder).addScaledVector(vrHandReach, along).addScaledVector(vrHandPole, radius);
}

/**
 * Turns the hand's own backward axis toward the elbow, as far as a wrist bends:
 * the drawn forearm follows the real arm instead of sticking straight out of
 * the palm, whatever the controller's grip angle.
 *
 * @param along Unit direction from the wrist back along the hand.
 * @param wrist Wrist joint.
 * @param elbow Elbow joint.
 * @param target Receives the unit forearm direction (wrist toward elbow).
 * @returns The target.
 */
export function vrHandForearmAxis(
  along: THREE.Vector3,
  wrist: THREE.Vector3,
  elbow: THREE.Vector3,
  target: THREE.Vector3,
): THREE.Vector3 {
  target.subVectors(elbow, wrist);
  if (target.lengthSq() < 1e-8) return target.copy(along);
  target.normalize();
  const angle = along.angleTo(target);
  if (angle <= VR_HAND_WRIST_BEND_MAX) return target;
  vrHandAxis.crossVectors(along, target);
  if (vrHandAxis.lengthSq() < 1e-10) return target.copy(along);
  return target.copy(along).applyAxisAngle(vrHandAxis.normalize(), VR_HAND_WRIST_BEND_MAX);
}
