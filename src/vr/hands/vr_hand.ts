import * as THREE from 'three';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import type { VrHandSlot } from '@/vr/input/vr_hand_slot.js';
import { VrInputLatch } from '@/vr/input/vr_input_latch.js';
import { vrHandGestureFist, vrHandGesturePinch } from './vr_hand_gestures.js';
import { VR_HAND_MIDDLE_PROXIMAL, VR_HAND_WRIST } from './vr_hand_joints.js';
import { VrHandPose } from './vr_hand_pose.js';
import { VrHandPoseProcedural } from './vr_hand_pose_procedural.js';
import { vrHandPoseTrackedRead } from './vr_hand_pose_tracked.js';
import { VrHandView } from './vr_hand_view.js';

/**
 * One of the player's hands: its joints (finger tracking, or a hand built
 * around the controller), the drawn hand, and two button-like actions every VR
 * feature uses: select (trigger or pinch) and grab (grip or fist). A feature
 * holding something in the hand claims it so others leave it alone.
 */
export class VrHand {
  readonly pose = new VrHandPose();
  readonly select = new VrInputLatch();
  readonly grab = new VrInputLatch();
  readonly view: VrHandView;
  /** Name of the feature holding something in this hand, or null. */
  owner: string | null = null;
  private readonly procedural = new VrHandPoseProcedural();
  private readonly scratch = new THREE.Vector3();
  private readonly palmScratch = new THREE.Vector3();
  private isPinching = false;
  private isFist = false;

  /**
   * Creates a hand.
   *
   * @param slot Input slot of the hand.
   * @param layer Helper layer for the drawn hand.
   */
  constructor(
    readonly slot: VrHandSlot,
    layer: PlayerHelperLayer,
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
    this.view.update(this.pose, shoulder, isFullArm);
  }

  /**
   * Reads the joints from tracking or builds them from the controller.
   *
   * @param deltaSeconds Frame time.
   */
  private poseUpdate(deltaSeconds: number): void {
    if (!this.slot.isConnected()) return this.pose.clear();
    if (this.slot.isHandTracked() && vrHandPoseTrackedRead(this.slot.hand, this.pose, this.scratch)) return;
    if (this.slot.isHandTracked()) return this.pose.clear();
    const space = this.slot.grip.visible || this.slot.isSimulated ? this.slot.grip : this.slot.ray;
    this.procedural.build(this.slot.handedness, this.slot.input.values, space.matrixWorld, deltaSeconds, this.pose);
  }

  /** Merges buttons and gestures into select and grab. */
  private actionsUpdate(): void {
    const tracked = this.pose.source === 'tracked';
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

  /** Lets go of everything (session end). */
  reset(): void {
    this.select.reset();
    this.grab.reset();
    this.owner = null;
    this.pose.clear();
  }

  /** Removes the drawn hand. */
  dispose(): void {
    this.view.dispose();
  }
}
