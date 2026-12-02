import type { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import type { VrHandSlots } from '@/vr/input/vr_hand_slots.js';
import type { VrHands } from '@/vr/hands/vr_hands.js';
import type { VrRig } from '@/vr/rig/vr_rig.js';

/** Everything a VR feature reads in one headset frame. */
export interface VrFrameContext {
  /** Play space with this frame's head and hand poses. */
  rig: VrRig;
  /** Hand input slots with this frame's buttons. */
  slots: VrHandSlots;
  /** Hands with this frame's joints, select and grab. */
  hands: VrHands;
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

  /**
   * Called on the first frame after the headset was inactive (the session was
   * hidden): forget smoothing and tracked velocities so nothing is flung.
   */
  resume?(): void;
}
