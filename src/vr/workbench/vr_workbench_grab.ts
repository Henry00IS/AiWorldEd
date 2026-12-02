import * as THREE from 'three';
import type { VrHand } from '@/vr/hands/vr_hand.js';
import { VR_HAPTIC_TICK, vrHapticPulse } from '@/vr/input/vr_haptics.js';
import { VR_WORKBENCH_TOP_HEIGHT, VR_WORKBENCH_WIDTH } from './vr_workbench_layout.js';
import { VR_WORKBENCH_HANDLE_OFFSET, type VrWorkbenchModel } from './vr_workbench_model.js';

/** Owner name of a hand carrying the bench. */
export const VR_WORKBENCH_OWNER = 'workbench';

/** Reach from the palm to a handle that grabs it (meters). */
const VR_WORKBENCH_HANDLE_REACH = 0.13;

/**
 * Carrying the bench by a side handle: it slides with the hand over the floor,
 * rises and sinks with it inside the comfortable height range (the legs stretch
 * to the floor), and turns with the hand's heading, staying upright.
 */
export class VrWorkbenchGrab {
  private hand: VrHand | null = null;
  private readonly palm = new THREE.Vector3();
  private readonly handle = new THREE.Vector3();
  private readonly startPalm = new THREE.Vector3();
  private readonly startPosition = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private startYaw = 0;
  private startHandYaw = 0;
  private startLift = 0;
  private isLiftChosen = false;

  /**
   * Creates the grab for a bench.
   *
   * @param model Bench model (its root moves, its legs stretch).
   */
  constructor(private readonly model: VrWorkbenchModel) {}

  /**
   * Tells whether the player set the height by carrying the bench.
   *
   * @returns True after a carry.
   */
  getIsLiftChosen(): boolean {
    return this.isLiftChosen;
  }

  /**
   * Picks the bench up, carries it or puts it down.
   *
   * @param hands Both hands.
   */
  update(hands: readonly VrHand[]): void {
    if (this.hand && !this.hand.grab.isHeld()) this.cancel();
    if (!this.hand) for (const hand of hands) if (this.tryPickUp(hand)) break;
    if (this.hand) this.carry(this.hand);
  }

  /** Lets go of the bench. */
  /**
   * Returns the bench root.
   *
   * @returns Root.
   */
  private get root(): THREE.Object3D {
    return this.model.root;
  }

  cancel(): void {
    if (this.hand?.owner === VR_WORKBENCH_OWNER) this.hand.owner = null;
    this.hand = null;
  }

  /**
   * Takes hold of a handle within reach of a hand that just squeezed.
   *
   * @param hand Hand.
   * @returns True when it took hold.
   */
  private tryPickUp(hand: VrHand): boolean {
    if (hand.owner !== null || !hand.grab.wasPressed() || !this.isNearHandle(hand.copyPalmTo(this.palm))) return false;
    this.hand = hand;
    hand.owner = VR_WORKBENCH_OWNER;
    this.startPalm.copy(this.palm);
    this.startPosition.copy(this.root.position);
    this.startYaw = this.root.rotation.y;
    this.startLift = this.model.getLift();
    this.startHandYaw = this.handYaw(hand);
    vrHapticPulse(hand.slot, VR_HAPTIC_TICK);
    return true;
  }

  /**
   * Tells whether a point is near either handle.
   *
   * @param point World point.
   * @returns True when within reach.
   */
  private isNearHandle(point: THREE.Vector3): boolean {
    for (let side = -1; side <= 1; side += 2) {
      this.handle.set(side * (VR_WORKBENCH_WIDTH / 2 + VR_WORKBENCH_HANDLE_OFFSET), VR_WORKBENCH_TOP_HEIGHT - 0.02, 0);
      if (this.handle.applyMatrix4(this.root.matrixWorld).distanceTo(point) < VR_WORKBENCH_HANDLE_REACH) return true;
    }
    return false;
  }

  /**
   * Moves the bench with the hand.
   *
   * @param hand Carrying hand.
   */
  private carry(hand: VrHand): void {
    hand.copyPalmTo(this.palm);
    const lift = this.model.liftSet(this.startLift + this.palm.y - this.startPalm.y);
    if (lift !== this.startLift) this.isLiftChosen = true;
    this.root.position.set(
      this.startPosition.x + this.palm.x - this.startPalm.x,
      this.startPosition.y - this.startLift + lift,
      this.startPosition.z + this.palm.z - this.startPalm.z,
    );
    this.root.rotation.y = this.startYaw + this.handYaw(hand) - this.startHandYaw;
  }

  /**
   * Returns the heading of a hand's aim.
   *
   * @param hand Hand.
   * @returns Yaw in radians.
   */
  private handYaw(hand: VrHand): number {
    hand.slot.copyRayDirectionTo(this.aim);
    return Math.atan2(this.aim.x, this.aim.z);
  }
}
