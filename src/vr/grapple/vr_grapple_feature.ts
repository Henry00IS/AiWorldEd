import * as THREE from 'three';
import type { PlayerBallSystem } from '@/player/ball/player_ball_system.js';
import type { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import { PlayerGrapple } from '@/player/grapple/player_grapple.js';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import type { VrHand } from '@/vr/hands/vr_hand.js';
import { VR_HAPTIC_THUMP, VR_HAPTIC_TICK, vrHapticPulse } from '@/vr/input/vr_haptics.js';
import type { VrLocomotionBody } from '@/vr/locomotion/vr_locomotion_body.js';
import type { VrFeature, VrFrameContext } from '@/vr/vr_feature.js';

/** Owner name of a hand firing the grapple beam. */
export const VR_GRAPPLE_OWNER = 'grapple';

/**
 * The play mode's grapple beam on the left hand: pull the trigger (or pinch) to
 * fire along the hand's aim, hold to be pulled in, let go to release. The same
 * beam, pull physics, sounds and network announcements as on the desktop.
 */
export class VrGrappleFeature implements VrFeature {
  private readonly grapple: PlayerGrapple;
  private readonly origin = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();

  /**
   * Creates the beam, hooks its pull into the body and gets the first shot
   * ready (sound path, room and a collision query), so firing it does not stall
   * a headset frame.
   *
   * @param world Level collision.
   * @param body VR body.
   * @param layer Helper layer.
   * @param balls Toy system (announces the beam to the others).
   */
  constructor(
    world: PlayerCollisionWorld,
    private readonly body: VrLocomotionBody,
    layer: PlayerHelperLayer,
    private readonly balls: PlayerBallSystem,
  ) {
    this.grapple = new PlayerGrapple(world, body.look, layer, (anchor, missEnd) =>
      missEnd ? balls.grappleMiss(missEnd) : balls.setGrapple(anchor),
    );
    body.body.setPull(this.grapple);
    this.grapple.warm(this.origin, this.direction.set(0, 0, -1));
  }

  /** @inheritdoc */
  update(context: VrFrameContext): void {
    const hand = context.hands.left;
    if (hand.slot.isConnected()) this.handUpdate(hand, context.nowSeconds);
    else this.grapple.release(context.nowSeconds);
    const muzzle = hand.slot.isConnected() ? hand.slot.copyRayOriginTo(this.origin) : null;
    this.grapple.update(context.rig.camera, muzzle, this.body.getSpeed(), context.deltaSeconds);
  }

  /**
   * Fires, holds or releases the beam from a hand.
   *
   * @param hand Left hand.
   * @param now Time in seconds.
   */
  private handUpdate(hand: VrHand, now: number): void {
    if (hand.select.wasPressed() && hand.owner === null) this.fire(hand, now);
    if (hand.owner !== VR_GRAPPLE_OWNER || hand.select.isHeld()) return;
    this.grapple.release(now);
    this.balls.setGrappling(false);
    hand.owner = null;
  }

  /**
   * Fires the beam along the hand's aim.
   *
   * @param hand Hand.
   * @param now Time in seconds.
   */
  private fire(hand: VrHand, now: number): void {
    hand.slot.copyRayOriginTo(this.origin);
    hand.slot.copyRayDirectionTo(this.direction);
    hand.owner = VR_GRAPPLE_OWNER;
    this.balls.setGrappling(true);
    const hooked = this.grapple.press(this.origin, this.direction, now);
    vrHapticPulse(hand.slot, hooked ? VR_HAPTIC_THUMP : VR_HAPTIC_TICK);
  }

  /** @inheritdoc */
  dispose(): void {
    this.grapple.reset(null);
    this.balls.setGrappling(false);
    this.body.body.setPull(null);
    this.grapple.dispose();
  }
}
