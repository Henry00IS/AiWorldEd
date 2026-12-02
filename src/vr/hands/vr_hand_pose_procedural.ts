import * as THREE from 'three';
import type { VrHandedness } from '@/vr/input/vr_hand_slot.js';
import type { VrInputValues } from '@/vr/input/vr_input_hand.js';
import { VR_HAND_JOINT_COUNT } from './vr_hand_joints.js';
import { type VrHandPose, vrHandAffineWrite } from './vr_hand_pose.js';

/** One finger of the controller hand, in the grip space of a right hand. */
interface VrHandFingerTemplate {
  /** First joint index of the finger (its metacarpal). */
  firstJoint: number;
  /** Metacarpal base. */
  base: readonly [number, number, number];
  /** Knuckle (proximal phalanx joint). */
  knuckle: readonly [number, number, number];
  /** Lengths of the three bones after the knuckle. */
  lengths: readonly [number, number, number];
}

/** Curl a relaxed hand keeps with nothing pressed. */
const VR_HAND_REST_CURL = 0.18;

/** How fast a finger follows its button (per second). */
const VR_HAND_CURL_RATE = 18;

/** Bend of each finger joint at a full curl, knuckle first. */
const VR_HAND_CURL_ANGLES: readonly [number, number, number] = [1.45, 1.6, 1.0];

/** Joint radii: wrist, knuckles and tips. */
const VR_HAND_RADIUS_WRIST = 0.02;
const VR_HAND_RADIUS_JOINT = 0.0095;
const VR_HAND_RADIUS_TIP = 0.0075;

/**
 * The four fingers of a right hand holding a controller like a pistol grip:
 * fingers point along -Z, the palm faces -X and the thumb rests on top (+Y).
 */
const VR_HAND_FINGERS: readonly VrHandFingerTemplate[] = [
  { firstJoint: 5, base: [0.012, 0.012, 0.06], knuckle: [0.004, 0.024, -0.025], lengths: [0.042, 0.026, 0.022] },
  { firstJoint: 10, base: [0.012, 0.0, 0.06], knuckle: [0.004, 0.004, -0.028], lengths: [0.046, 0.029, 0.023] },
  { firstJoint: 15, base: [0.012, -0.012, 0.058], knuckle: [0.004, -0.015, -0.025], lengths: [0.043, 0.027, 0.023] },
  { firstJoint: 20, base: [0.012, -0.022, 0.055], knuckle: [0.004, -0.032, -0.018], lengths: [0.034, 0.02, 0.02] },
];

/** Thumb metacarpal base and bone lengths. */
const VR_HAND_THUMB_BASE: readonly [number, number, number] = [-0.01, 0.012, 0.045];
const VR_HAND_THUMB_LENGTHS: readonly [number, number, number, number] = [0.036, 0.032, 0.026, 0.022];

/** Thumb direction lifted off the controller, and resting on its buttons. */
const VR_HAND_THUMB_OPEN = new THREE.Vector3(-0.3, 0.6, -0.74).normalize();
const VR_HAND_THUMB_REST = new THREE.Vector3(-0.62, 0.2, -0.76).normalize();

/** Wrist position in the grip space. */
const VR_HAND_WRIST_LOCAL: readonly [number, number, number] = [0.02, 0.0, 0.085];

/** Axis the fingers bend around. */
const VR_HAND_CURL_AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Returns the curl a finger moves toward.
 *
 * @param values Controller values.
 * @param finger Finger, thumb first.
 * @returns Curl 0 to 1.
 */
export function vrHandCurlTarget(values: VrInputValues, finger: number): number {
  if (finger === 0) return values.thumbTouching ? 1 : 0;
  if (finger === 1) return Math.max(VR_HAND_REST_CURL, values.trigger);
  return Math.max(VR_HAND_REST_CURL, values.squeeze);
}

/**
 * Builds a hand pose from a controller: the hand holds the controller, the
 * index finger follows the trigger, the other fingers the grip and the thumb
 * rests on the buttons while it touches them. Finger curls ease toward their
 * button so presses look like real finger motion.
 */
export class VrHandPoseProcedural {
  private readonly curls = new Float32Array(5).fill(VR_HAND_REST_CURL);
  private readonly local = new THREE.Vector3();
  private readonly cursor = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private mirror = 1;

  /**
   * Writes the pose of this frame.
   *
   * @param handedness Which hand (the left one is mirrored).
   * @param values Controller values.
   * @param grip Grip space matrix in world space.
   * @param deltaSeconds Frame time.
   * @param pose Destination.
   */
  build(
    handedness: VrHandedness,
    values: VrInputValues,
    grip: THREE.Matrix4,
    deltaSeconds: number,
    pose: VrHandPose,
  ): void {
    this.mirror = handedness === 'left' ? -1 : 1;
    this.curlsFollow(values, deltaSeconds);
    this.jointWrite(pose, grip, 0, this.local.fromArray(VR_HAND_WRIST_LOCAL), VR_HAND_RADIUS_WRIST);
    this.thumbBuild(pose, grip);
    for (let index = 0; index < VR_HAND_FINGERS.length; index++) {
      const finger = VR_HAND_FINGERS[index];
      if (finger) this.fingerBuild(pose, grip, finger, this.curls[index + 1] ?? 0);
    }
    pose.source = 'procedural';
  }

  /**
   * Eases every finger's curl toward its button.
   *
   * @param values Controller values.
   * @param deltaSeconds Frame time.
   */
  private curlsFollow(values: VrInputValues, deltaSeconds: number): void {
    const blend = 1 - Math.exp(-VR_HAND_CURL_RATE * deltaSeconds);
    for (let index = 0; index < this.curls.length; index++) {
      const current = this.curls[index] ?? 0;
      this.curls[index] = current + (vrHandCurlTarget(values, index) - current) * blend;
    }
  }

  /**
   * Writes the four fingers' joints along their curled bones.
   *
   * @param pose Destination.
   * @param grip Grip matrix.
   * @param finger Finger template.
   * @param curl Curl 0 to 1.
   */
  private fingerBuild(pose: VrHandPose, grip: THREE.Matrix4, finger: VrHandFingerTemplate, curl: number): void {
    this.jointWrite(pose, grip, finger.firstJoint, this.local.fromArray(finger.base), VR_HAND_RADIUS_JOINT);
    this.cursor.fromArray(finger.knuckle);
    this.jointWrite(pose, grip, finger.firstJoint + 1, this.cursor, VR_HAND_RADIUS_JOINT);
    let angle = 0;
    for (let bone = 0; bone < finger.lengths.length; bone++) {
      angle += (VR_HAND_CURL_ANGLES[bone] ?? 0) * curl;
      this.direction.set(0, 0, -1).applyAxisAngle(VR_HAND_CURL_AXIS, angle);
      this.cursor.addScaledVector(this.direction, finger.lengths[bone] ?? 0);
      const radius = bone === 2 ? VR_HAND_RADIUS_TIP : VR_HAND_RADIUS_JOINT;
      this.jointWrite(pose, grip, finger.firstJoint + 2 + bone, this.cursor, radius);
    }
  }

  /**
   * Writes the thumb, lifted or resting on the buttons.
   *
   * @param pose Destination.
   * @param grip Grip matrix.
   */
  private thumbBuild(pose: VrHandPose, grip: THREE.Matrix4): void {
    const curl = this.curls[0] ?? 0;
    this.cursor.fromArray(VR_HAND_THUMB_BASE);
    this.jointWrite(pose, grip, 1, this.cursor, VR_HAND_RADIUS_JOINT);
    for (let bone = 1; bone < VR_HAND_THUMB_LENGTHS.length; bone++) {
      this.direction.copy(VR_HAND_THUMB_OPEN).lerp(VR_HAND_THUMB_REST, curl).normalize();
      this.direction.applyAxisAngle(VR_HAND_CURL_AXIS, 0.25 * bone * curl);
      this.cursor.addScaledVector(this.direction, VR_HAND_THUMB_LENGTHS[bone - 1] ?? 0);
      const radius = bone === VR_HAND_THUMB_LENGTHS.length - 1 ? VR_HAND_RADIUS_TIP : VR_HAND_RADIUS_JOINT;
      this.jointWrite(pose, grip, 1 + bone, this.cursor, radius);
    }
  }

  /**
   * Writes one joint from the grip space into the pose.
   *
   * @param pose Destination.
   * @param grip Grip matrix.
   * @param joint Joint index.
   * @param local Position in a right hand's grip space.
   * @param radius Joint radius.
   */
  private jointWrite(pose: VrHandPose, grip: THREE.Matrix4, joint: number, local: THREE.Vector3, radius: number): void {
    if (joint >= VR_HAND_JOINT_COUNT) return;
    vrHandAffineWrite(grip.elements, local.x * this.mirror, local.y, local.z, pose.positions, joint * 3);
    pose.radii[joint] = radius;
  }
}
