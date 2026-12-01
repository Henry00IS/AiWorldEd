import * as THREE from 'three';
import type { VrHandSlot } from '@/vr/input/vr_hand_slot.js';
import type { VrRig } from '@/vr/rig/vr_rig.js';

/** Standing eye height of the simulated player (meters above the floor). */
export const VR_SIM_EYE_HEIGHT = 1.6;

/** Look speed of the arrow keys (radians per second). */
const VR_SIM_LOOK_SPEED = 1.8;

/** Highest and lowest look pitch. */
const VR_SIM_PITCH_LIMIT = 1.35;

/** Reach of the right hand along the mouse ray in reach mode (meters). */
const VR_SIM_REACH_MIN = 0.2;
const VR_SIM_REACH_MAX = 0.95;

/** Resting hands relative to the head (meters, head space). */
const VR_SIM_RIGHT_REST = new THREE.Vector3(0.2, -0.32, -0.32);
const VR_SIM_LEFT_REST = new THREE.Vector3(-0.2, -0.32, -0.32);

/** How far ahead the resting right hand aims at the mouse ray (meters). */
const VR_SIM_AIM_DISTANCE = 4;

/** Origin for direction-only lookAt. */
const VR_SIM_ORIGIN = new THREE.Vector3();

/** Inputs of one simulated pose step. */
export interface VrSimPoseInput {
  /** Look keys: yaw right and pitch up, each -1..1. */
  lookX: number;
  lookY: number;
  /** Mouse in viewport device coordinates. */
  mouseX: number;
  mouseY: number;
  /** Right hand out on the mouse ray instead of resting. */
  isReaching: boolean;
  /** Change of the reach distance (meters). */
  reachDelta: number;
}

/**
 * Poses the simulated head and hands in the play space: the head stands at eye
 * height and looks with the arrow keys, the left hand rests low, the right hand
 * rests low and aims its laser through the mouse, or reaches out along the
 * mouse ray (mouse wheel sets how far) to poke buttons and grab things.
 */
export class VrSimPose {
  yaw = 0;
  pitch = 0;
  reach = 0.55;
  private readonly head = new THREE.Vector3();
  private readonly ray = new THREE.Vector3();
  private readonly position = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private readonly look = new THREE.Matrix4();
  private readonly quaternion = new THREE.Quaternion();
  private static readonly UP = new THREE.Vector3(0, 1, 0);

  /**
   * Applies one step.
   *
   * @param rig Play space.
   * @param left Left hand slot.
   * @param right Right hand slot.
   * @param input Inputs.
   * @param deltaSeconds Frame time.
   */
  apply(rig: VrRig, left: VrHandSlot, right: VrHandSlot, input: VrSimPoseInput, deltaSeconds: number): void {
    this.headUpdate(rig.camera, input, deltaSeconds);
    this.reach = THREE.MathUtils.clamp(this.reach + input.reachDelta, VR_SIM_REACH_MIN, VR_SIM_REACH_MAX);
    this.mouseRay(rig.camera, input.mouseX, input.mouseY);
    this.restPlace(left, VR_SIM_LEFT_REST, rig.camera.quaternion);
    if (input.isReaching) this.reachPlace(right);
    else this.aimPlace(right);
    rig.root.updateMatrixWorld(true);
  }

  /**
   * Turns and places the head.
   *
   * @param camera Head camera (rig space).
   * @param input Inputs.
   * @param deltaSeconds Frame time.
   */
  private headUpdate(camera: THREE.PerspectiveCamera, input: VrSimPoseInput, deltaSeconds: number): void {
    this.yaw -= input.lookX * VR_SIM_LOOK_SPEED * deltaSeconds;
    this.pitch += input.lookY * VR_SIM_LOOK_SPEED * deltaSeconds;
    this.pitch = THREE.MathUtils.clamp(this.pitch, -VR_SIM_PITCH_LIMIT, VR_SIM_PITCH_LIMIT);
    camera.position.set(0, VR_SIM_EYE_HEIGHT, 0);
    camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    camera.updateMatrix();
    this.head.copy(camera.position);
  }

  /**
   * Computes the mouse ray direction in rig space.
   *
   * @param camera Head camera.
   * @param x Mouse x.
   * @param y Mouse y.
   */
  private mouseRay(camera: THREE.PerspectiveCamera, x: number, y: number): void {
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    this.ray
      .set(x * tan * camera.aspect, y * tan, -1)
      .normalize()
      .applyQuaternion(camera.quaternion);
  }

  /**
   * Places a resting hand under the head, aiming where the head looks.
   *
   * @param slot Slot.
   * @param rest Offset in head space.
   * @param headQuaternion Head orientation.
   */
  private restPlace(slot: VrHandSlot, rest: THREE.Vector3, headQuaternion: THREE.Quaternion): void {
    this.position.copy(rest).applyQuaternion(headQuaternion).add(this.head);
    this.spacesSet(slot, this.position, headQuaternion);
  }

  /**
   * Rests the right hand low and aims it at the point under the mouse.
   *
   * @param slot Right slot.
   */
  private aimPlace(slot: VrHandSlot): void {
    this.position.copy(VR_SIM_RIGHT_REST).applyQuaternion(this.headQuaternionFlat()).add(this.head);
    this.direction.copy(this.head).addScaledVector(this.ray, VR_SIM_AIM_DISTANCE).sub(this.position);
    this.spacesSet(slot, this.position, this.quaternionOf(this.direction));
  }

  /**
   * Puts the right hand out on the mouse ray, pointing along it.
   *
   * @param slot Right slot.
   */
  private reachPlace(slot: VrHandSlot): void {
    this.position.copy(this.head).addScaledVector(this.ray, this.reach);
    this.spacesSet(slot, this.position, this.quaternionOf(this.ray));
  }

  /**
   * Returns the head's turn without pitch (hands stay low when looking down).
   *
   * @returns Shared quaternion.
   */
  private headQuaternionFlat(): THREE.Quaternion {
    return this.quaternion.setFromAxisAngle(VrSimPose.UP, this.yaw);
  }

  /**
   * Returns an orientation whose -Z points along a direction.
   *
   * @param direction Direction (not changed).
   * @returns Shared quaternion.
   */
  private quaternionOf(direction: THREE.Vector3): THREE.Quaternion {
    this.look.lookAt(VR_SIM_ORIGIN, direction, VrSimPose.UP);
    return this.quaternion.setFromRotationMatrix(this.look);
  }

  /**
   * Writes a pose into a slot's ray and grip spaces.
   *
   * @param slot Slot.
   * @param position Rig-space position.
   * @param quaternion Rig-space orientation.
   */
  private spacesSet(slot: VrHandSlot, position: THREE.Vector3, quaternion: THREE.Quaternion): void {
    slot.ray.position.copy(position);
    slot.ray.quaternion.copy(quaternion);
    slot.grip.position.copy(position);
    slot.grip.quaternion.copy(quaternion);
  }
}
