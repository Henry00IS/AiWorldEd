import type { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import type { VrHandSlots } from '@/vr/input/vr_hand_slots.js';
import type { VrRig } from '@/vr/rig/vr_rig.js';

/** Everything a VR feature reads in one headset frame. */
export interface VrFrameContext {
  /** Play space with this frame's head and hand poses. */
  rig: VrRig;
  /** Hands with this frame's buttons. */
  hands: VrHandSlots;
  /** Level collision. */
  world: PlayerCollisionWorld;
  /** Frame time in seconds. */
  deltaSeconds: number;
  /** Current time in seconds. */
  nowSeconds: number;
}

/** One part of the VR experience updated every headset frame. */
export interface VrFeature {
  /**
   * Advances one headset frame.
   *
   * @param context Frame context.
   */
  update(context: VrFrameContext): void;

  /** Removes everything the feature added. */
  dispose(): void;
}
