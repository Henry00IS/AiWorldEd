import * as THREE from 'three';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import type { VrHandSlot } from '@/vr/input/vr_hand_slot.js';
import { VrInputLatch } from '@/vr/input/vr_input_latch.js';
import { vrInputSettings, type VrInputSettings } from '@/vr/input/vr_input_settings.js';
import { vrHandGestureFist, vrHandGesturePinch } from './vr_hand_gestures.js';
import { VR_HAND_MIDDLE_PROXIMAL, VR_HAND_WRIST } from './vr_hand_joints.js';
import { VrHandPose, vrHandAffineWrite } from './vr_hand_pose.js';
import { VR_HAND_JOINT_COUNT } from './vr_hand_joints.js';
import { VrHandPoseProcedural } from './vr_hand_pose_procedural.js';
import { vrHandPoseTrackedLocal } from './vr_hand_pose_tracked.js';
import { VR_HAND_FILTER_DISPLAY, VR_HAND_FILTER_INPUT, VrHandFilter } from './vr_hand_filter.js';
import { VrHandView } from './vr_hand_view.js';

/**
 * One of the player's hands: its joints (finger tracking, or a hand built
 * around the controller), the drawn hand, and two button-like actions every VR
 * feature uses: select (trigger or pinch) and grab (grip or fist). A feature
 * holding something in the hand claims it so others leave it alone.
 */
export class VrHand {
  /** Joints features read: lightly smoothed, so pinches land quickly. */
  readonly pose = new VrHandPose();
  /** Joints the drawn hand follows: calmer, so still hands skip the rebuild. */
  readonly displayPose = new VrHandPose();
  readonly select = new VrInputLatch();
  readonly grab = new VrInputLatch();
  readonly view: VrHandView;
  /** Name of the feature holding something in this hand, or null. */
  owner: string | null = null;
  private readonly procedural = new VrHandPoseProcedural();
  private readonly raw = new Float32Array(VR_HAND_JOINT_COUNT * 3);
  private readonly smoothed = new Float32Array(VR_HAND_JOINT_COUNT * 3);
  private readonly inputFilter = new VrHandFilter(VR_HAND_FILTER_INPUT);
  private readonly displayFilter = new VrHandFilter(VR_HAND_FILTER_DISPLAY);
  private readonly palmScratch = new THREE.Vector3();
  private isPinching = false;
  private isFist = false;

  /**
   * Creates a hand.
   *
   * @param slot Input slot of the hand.
   * @param layer Helper layer for the drawn hand.
   * @param settings Input choices (finger gestures on controllers).
   */
  constructor(
    readonly slot: VrHandSlot,
    layer: PlayerHelperLayer,
    private readonly settings: VrInputSettings = vrInputSettings,
  ) {
    this.view = new VrHandView(layer, slot.handedness);
  }

  /**
   * Updates the pose, the actions and the drawn hand (rig matrices current).
   *
   * @param deltaSeconds Frame time.
   * @param shoulder Estimated shoulder joint (world) for the drawn forearm, or
   *   null.
   * @param isFullArm Whether to draw the guessed full arm (debug).
   */
  update(deltaSeconds: number, shoulder: THREE.Vector3 | null = null, isFullArm = false): void {
    this.poseUpdate(deltaSeconds);
    this.actionsUpdate();
    this.view.update(this.displayPose, shoulder, isFullArm);
  }

  /**
   * Reads the joints from tracking or builds them from the controller.
   *
   * @param deltaSeconds Frame time.
   */
  private poseUpdate(deltaSeconds: number): void {
    if (!this.slot.isConnected()) return this.lost();
    const isTracked = this.slot.isHandTracked();
    if (isTracked && vrHandPoseTrackedLocal(this.slot.hand, this.raw, this.pose.radii))
      return this.trackedSmooth(deltaSeconds);
    if (isTracked) return this.lost();
    this.inputFilter.reset();
    this.displayFilter.reset();
    const space = this.slot.grip.visible || this.slot.isSimulated ? this.slot.grip : this.slot.ray;
    this.procedural.build(this.slot.handedness, this.slot.input.values, space.matrixWorld, deltaSeconds, this.pose);
    this.displayCopy();
  }

  /**
   * Smooths this frame's tracked joints twice, lightly for input and calmly for
   * the drawn hand, in tracking space, then places both in the world.
   *
   * @param deltaSeconds Frame time.
   */
  private trackedSmooth(deltaSeconds: number): void {
    const toWorld = this.slot.hand.matrixWorld.elements;
    this.inputFilter.filter(this.raw, this.smoothed, deltaSeconds);
    vrHandPoseWorldWrite(toWorld, this.smoothed, this.pose);
    this.displayFilter.filter(this.raw, this.smoothed, deltaSeconds);
    vrHandPoseWorldWrite(toWorld, this.smoothed, this.displayPose);
    this.displayPose.radii.set(this.pose.radii);
    this.pose.source = 'tracked';
    this.displayPose.source = 'tracked';
  }

  /** Makes the drawn pose the input pose (a controller hand needs no smoothing). */
  private displayCopy(): void {
    this.displayPose.positions.set(this.pose.positions);
    this.displayPose.radii.set(this.pose.radii);
    this.displayPose.source = this.pose.source;
  }

  /** Clears both poses and the smoothing (hand lost). */
  private lost(): void {
    this.pose.clear();
    this.displayPose.clear();
    this.inputFilter.reset();
    this.displayFilter.reset();
  }

  /**
   * Merges buttons and gestures into select and grab. Gestures act only for
   * bare hands (or on controllers when switched on), so a curled hand on a
   * finger-tracking controller does not grab. They are also ignored while the
   * session is not focused (a pinch then belongs to the system).
   */
  private actionsUpdate(): void {
    const tracked = this.isGestureInput() && !this.slot.isInputBlurred();
    this.isPinching = tracked && vrHandGesturePinch(this.pose, this.isPinching);
    this.isFist = tracked && !this.isPinching && vrHandGestureFist(this.pose, this.isFist);
    this.select.set(this.isPinching || this.slot.input.isHeld('trigger'));
    this.grab.set(this.isFist || this.slot.input.isHeld('squeeze'));
  }

  /**
   * Tells whether finger tracking drives this hand.
   *
   * @returns True with tracked joints this frame.
   */
  isTracked(): boolean {
    return this.pose.source === 'tracked';
  }

  /**
   * Tells whether finger gestures act for this hand: tracked fingers of a bare
   * hand, or of a controller when gestures on controllers are switched on.
   *
   * @returns True when gestures act.
   */
  isGestureInput(): boolean {
    if (!this.isTracked()) return false;
    return !this.slot.isController() || this.settings.isControllerGesturesOn();
  }

  /**
   * Copies the palm center (between the wrist and the middle knuckle).
   *
   * @param target Destination.
   * @returns The target.
   */
  copyPalmTo(target: THREE.Vector3): THREE.Vector3 {
    if (!this.pose.isValid()) return this.slot.copyGripPositionTo(target);
    this.pose.copyJointTo(VR_HAND_WRIST, target);
    return target.add(this.pose.copyJointTo(VR_HAND_MIDDLE_PROXIMAL, this.palmScratch)).multiplyScalar(0.5);
  }

  /** Forgets the smoothing (the first frame after the headset was inactive). */
  resume(): void {
    this.inputFilter.reset();
    this.displayFilter.reset();
  }

  /** Lets go of everything (session end). */
  reset(): void {
    this.select.reset();
    this.grab.reset();
    this.owner = null;
    this.lost();
  }

  /** Removes the drawn hand. */
  dispose(): void {
    this.view.dispose();
  }
}

/**
 * Places tracking-space joints in the world.
 *
 * @param toWorld Hand space world matrix elements.
 * @param local Joint positions in tracking space.
 * @param target Pose to write.
 */
function vrHandPoseWorldWrite(toWorld: ArrayLike<number>, local: Float32Array, target: VrHandPose): void {
  for (let index = 0; index < VR_HAND_JOINT_COUNT * 3; index += 3) {
    vrHandAffineWrite(
      toWorld,
      local[index] ?? 0,
      local[index + 1] ?? 0,
      local[index + 2] ?? 0,
      target.positions,
      index,
    );
  }
}
