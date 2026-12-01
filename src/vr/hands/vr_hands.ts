import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import type { VrHandSlots } from '@/vr/input/vr_hand_slots.js';
import type { VrHandedness } from '@/vr/input/vr_hand_slot.js';
import { VrHand } from './vr_hand.js';

/** The player's two hands. */
export class VrHands {
  readonly left: VrHand;
  readonly right: VrHand;
  readonly both: readonly VrHand[];

  /**
   * Creates both hands.
   *
   * @param slots Input slots.
   * @param layer Helper layer.
   */
  constructor(slots: VrHandSlots, layer: PlayerHelperLayer) {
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
  other(hand: VrHand): VrHand {
    return hand === this.left ? this.right : this.left;
  }

  /**
   * Updates both hands.
   *
   * @param deltaSeconds Frame time.
   */
  update(deltaSeconds: number): void {
    this.left.update(deltaSeconds);
    this.right.update(deltaSeconds);
  }

  /** Removes both drawn hands. */
  dispose(): void {
    this.left.dispose();
    this.right.dispose();
  }
}
