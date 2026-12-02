import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import type { VrHandSlots } from '@/vr/input/vr_hand_slots.js';
import type { VrHandedness } from '@/vr/input/vr_hand_slot.js';
import { vrInputSettings, type VrInputSettings } from '@/vr/input/vr_input_settings.js';
import * as THREE from 'three';
import { VrHand } from './vr_hand.js';
import { vrHandArmDebug } from './vr_hand_arm_debug.js';
import { vrHandShoulder } from './vr_hand_forearm.js';

/** Where the head is and faces (world), for the arms' shoulders. */
export interface VrHandsHead {
  /** Writes the head position. */
  copyHeadWorldTo(target: THREE.Vector3): THREE.Vector3;
  /** Headset camera, giving the facing. */
  readonly camera: THREE.Object3D;
}

/** The player's two hands. */
export class VrHands {
  readonly left: VrHand;
  readonly right: VrHand;
  readonly both: readonly VrHand[];
  private readonly head = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly leftShoulder = new THREE.Vector3();
  private readonly rightShoulder = new THREE.Vector3();

  /**
   * Creates both hands.
   *
   * @param slots Input slots.
   * @param layer Helper layer.
   * @param settings Input choices (the dominant hand).
   */
  constructor(
    slots: VrHandSlots,
    layer: PlayerHelperLayer,
    private readonly settings: VrInputSettings = vrInputSettings,
  ) {
    this.left = new VrHand(slots.left, layer);
    this.right = new VrHand(slots.right, layer);
    this.both = [this.left, this.right];
  }

  /**
   * Returns a hand.
   *
   * @param handedness Which.
   * @returns Hand.
   */
  get(handedness: VrHandedness): VrHand {
    return handedness === 'left' ? this.left : this.right;
  }

  /**
   * Returns the other hand.
   *
   * @param hand A hand.
   * @returns The other one.
   */
  /**
   * Returns the dominant hand (laser, toolgun, teleport and turn).
   *
   * @returns Hand.
   */
  main(): VrHand {
    return this.get(this.settings.getDominant());
  }

  /**
   * Returns the other hand (walks, jumps, grapples).
   *
   * @returns Hand.
   */
  off(): VrHand {
    return this.settings.getDominant() === 'left' ? this.right : this.left;
  }

  other(hand: VrHand): VrHand {
    return hand === this.left ? this.right : this.left;
  }

  /**
   * Updates both hands, their forearms pointing back toward elbows under
   * shoulders estimated from the head when it is known.
   *
   * @param deltaSeconds Frame time.
   * @param head Head (the rig), or null.
   */
  update(deltaSeconds: number, head: VrHandsHead | null = null): void {
    if (!head) {
      this.left.update(deltaSeconds);
      this.right.update(deltaSeconds);
      return;
    }
    head.copyHeadWorldTo(this.head);
    head.camera.getWorldQuaternion(this.turn);
    const isFullArm = vrHandArmDebug.isFullArm;
    this.left.update(deltaSeconds, vrHandShoulder(this.head, this.turn, 'left', this.leftShoulder), isFullArm);
    this.right.update(deltaSeconds, vrHandShoulder(this.head, this.turn, 'right', this.rightShoulder), isFullArm);
  }

  /**
   * Forgets both hands' smoothing (the first frame after the headset was
   * inactive).
   */
  resume(): void {
    this.left.resume();
    this.right.resume();
  }

  /** Removes both drawn hands. */
  dispose(): void {
    this.left.dispose();
    this.right.dispose();
  }
}
