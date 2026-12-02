import * as THREE from 'three';
import type { VrHand } from '@/vr/hands/vr_hand.js';
import {
  VR_HAPTIC_COMMIT,
  VR_HAPTIC_HOVER,
  VR_HAPTIC_PRESS,
  VR_HAPTIC_SNAP,
  VR_HAPTIC_TICK,
  vrHapticPulse,
} from '@/vr/input/vr_haptics.js';
import type { VrFeature, VrFrameContext } from '@/vr/vr_feature.js';
import { VrPointerDriver, type VrPointerSurface } from './vr_pointer_driver.js';
import { VR_POINTER_NO_MODIFIERS, type VrPointerButton, type VrPointerModifiers } from './vr_pointer_events.js';
import { VrPointerSmoothing } from './vr_pointer_smoothing.js';
import { VrPointerView, type VrPointerLook } from './vr_pointer_view.js';
import { VrPointerWidgetHover, type VrPointerWidgetFinder } from './vr_pointer_widgets.js';
import { vrPointerPanelNearest, type VrPointerPanel } from './vr_pointer_panel.js';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';

/** Owner name of a hand pressing with the laser. */
export const VR_POINTER_OWNER = 'pointer';

/** Longest laser (meters). */
const VR_POINTER_RANGE_METERS = 60;

/** Laser length when it points at nothing. */
const VR_POINTER_MISS_LENGTH_METERS = 6;

/** What the laser needs from the session besides the frame. */
export interface VrPointerHost {
  /** Surface the laser drives. */
  surface: VrPointerSurface;
  /** Tells the session the viewport camera stays where the laser put it. */
  claimCamera(): void;
  /**
   * Tells whether the laser hand is busy aiming a teleport.
   *
   * @returns True while aiming.
   */
  isTeleportAiming(): boolean;
  /** Finds the editor widget under the laser (hover highlight), when any. */
  widgetAt?: VrPointerWidgetFinder | null;
  /**
   * Hears the snap steps of a dragged selection.
   *
   * @param listener Called once per step.
   * @returns Stops listening.
   */
  snapStepListen?: (listener: () => void) => () => void;
}

/**
 * The editing laser on the right hand. Trigger (or pinch) is the left mouse
 * button, A the right one; the laser drives the editor's own viewport input, so
 * selection, gizmos, the bounds tool and every other widget work as with a
 * mouse. Hands holding something else, and a teleport aim, switch it off.
 */
export class VrPointerFeature implements VrFeature {
  /** Modifier keys sent with laser events (set by the workbench). */
  modifiers: VrPointerModifiers = { ...VR_POINTER_NO_MODIFIERS };
  /**
   * Object the laser leaves from instead of the hand (the held toolgun's
   * muzzle).
   */
  emitter: THREE.Object3D | null = null;
  /** Name of a hand owner whose hand still carries the laser (the toolgun). */
  carrier: string | null = null;
  /** True while the trigger fires the toolgun instead of clicking. */
  suppressClicks = false;
  /** Key panels the laser presses (the number pad, the bench); first wins a tie. */
  panels: VrPointerPanel[] = [];
  private readonly driver: VrPointerDriver;
  private readonly smoothing = new VrPointerSmoothing();
  private readonly view: VrPointerView;
  private readonly rawOrigin = new THREE.Vector3();
  private readonly rawDirection = new THREE.Vector3();
  private readonly head = new THREE.Vector3();
  private readonly widgets: VrPointerWidgetHover;
  private readonly snapStopListening: () => void;
  private snapSteps = 0;
  private isPressOnWidget = false;
  private isPanelPress = false;

  /**
   * Creates the laser.
   *
   * @param host Session host.
   * @param layer Helper layer.
   */
  constructor(
    private readonly host: VrPointerHost,
    layer: PlayerHelperLayer,
  ) {
    this.driver = new VrPointerDriver(host.surface);
    this.view = new VrPointerView(layer);
    this.widgets = new VrPointerWidgetHover(host.widgetAt ?? null);
    this.snapStopListening = host.snapStepListen?.(() => this.snapSteps++) ?? (() => undefined);
  }

  /** @inheritdoc */
  update(context: VrFrameContext): void {
    const hand = context.hands.main();
    if (!this.isAvailable(hand)) return this.off(hand);
    this.aimRead(hand);
    this.smoothing.update(this.rawOrigin, this.rawDirection, context.deltaSeconds);
    const { origin, direction } = this.smoothing;
    const hit = this.driver.getIsPressed()
      ? this.driver.getPressDistance()
      : (context.world.raycastNearestDistance(origin, direction, VR_POINTER_RANGE_METERS) ?? null);
    if (this.panelAim(context, hand, hit)) return;
    const pressed = this.pressedButton(hand);
    if (pressed === null && !this.driver.getIsPressed()) this.widgetHover(hand, origin, direction);
    if (this.driver.update(origin, direction, pressed, hit, context.nowSeconds, this.modifiers))
      this.host.claimCamera();
    this.ownerSync(hand, pressed);
    this.snapFeel(hand, pressed);
    context.rig.copyHeadWorldTo(this.head);
    this.view.show(origin, direction, hit ?? VR_POINTER_MISS_LENGTH_METERS, this.head, this.lookOf(pressed, hit));
  }

  /**
   * Points the laser at the nearest key panel in front of the scene: the
   * trigger presses its key, and the scene behind gets no click. A press that
   * started on a panel stays off the scene until it is let go.
   *
   * @param context Frame context.
   * @param hand Laser hand.
   * @param sceneHit Scene hit distance, or null.
   * @returns True when a panel took the laser this frame.
   */
  private panelAim(context: VrFrameContext, hand: VrHand, sceneHit: number | null): boolean {
    if (this.isPanelPress && !hand.select.isHeld()) this.isPanelPress = false;
    if (this.driver.getIsPressed()) return false;
    const { origin, direction } = this.smoothing;
    const found = vrPointerPanelNearest(this.panels, origin, direction, sceneHit);
    if (!found) return false;
    if (hand.select.wasPressed() && !this.suppressClicks) {
      this.isPanelPress = true;
      found.panel.rayPress(origin, direction, hand);
    }
    this.widgets.clear();
    context.rig.copyHeadWorldTo(this.head);
    this.view.show(origin, direction, found.distance, this.head, hand.select.isHeld() ? 'pressed' : 'widget');
    return true;
  }

  /**
   * Picks the laser look: pressed, on a widget, on a surface or on nothing.
   *
   * @param pressed Held button.
   * @param hit Hit distance, or null.
   * @returns Look.
   */
  private lookOf(pressed: VrPointerButton | null, hit: number | null): VrPointerLook {
    if (pressed !== null) return 'pressed';
    if (this.widgets.isOver()) return 'widget';
    return hit !== null ? 'hit' : 'idle';
  }

  /**
   * Lights the widget under the laser and ticks the hand as it comes onto one.
   *
   * @param hand Laser hand.
   * @param origin Laser origin.
   * @param direction Laser direction.
   */
  private widgetHover(hand: VrHand, origin: THREE.Vector3, direction: THREE.Vector3): void {
    if (this.widgets.update(origin, direction) === 'entered') vrHapticPulse(hand.slot, VR_HAPTIC_HOVER);
  }

  /**
   * Clicks the hand at each snap step of a drag.
   *
   * @param hand Laser hand.
   * @param pressed Held button.
   */
  private snapFeel(hand: VrHand, pressed: VrPointerButton | null): void {
    if (pressed !== null && this.snapSteps > 0) vrHapticPulse(hand.slot, VR_HAPTIC_SNAP);
    this.snapSteps = 0;
  }

  /**
   * Reads the raw aim from the emitter or the hand.
   *
   * @param hand Right hand.
   */
  private aimRead(hand: VrHand): void {
    const emitter = this.emitter;
    if (!emitter) {
      hand.slot.copyRayOriginTo(this.rawOrigin);
      hand.slot.copyRayDirectionTo(this.rawDirection);
      return;
    }
    emitter.updateWorldMatrix(true, false);
    this.rawOrigin.setFromMatrixPosition(emitter.matrixWorld);
    this.rawDirection.set(0, 0, -1).transformDirection(emitter.matrixWorld);
  }

  /**
   * Tells whether the laser can run on a hand this frame.
   *
   * @param hand Right hand.
   * @returns True when free (or already pressing).
   */
  private isAvailable(hand: VrHand): boolean {
    if (!hand.slot.isConnected() || this.host.isTeleportAiming()) return false;
    return (
      hand.owner === null || hand.owner === VR_POINTER_OWNER || (this.carrier !== null && hand.owner === this.carrier)
    );
  }

  /**
   * Returns the mouse button the hand holds.
   *
   * @param hand Hand.
   * @returns Button, or null.
   */
  private pressedButton(hand: VrHand): VrPointerButton | null {
    if (this.suppressClicks || this.isPanelPress) return null;
    if (hand.select.isHeld()) return 0;
    return hand.slot.input.isHeld('primary') ? 2 : null;
  }

  /**
   * Claims the hand while a button is held so grabs leave it alone.
   *
   * @param hand Hand.
   * @param pressed Held button.
   */
  private ownerSync(hand: VrHand, pressed: VrPointerButton | null): void {
    if (pressed !== null && hand.owner === null) {
      hand.owner = VR_POINTER_OWNER;
      this.isPressOnWidget = this.widgets.isOver();
      vrHapticPulse(hand.slot, this.isPressOnWidget ? VR_HAPTIC_PRESS : VR_HAPTIC_TICK);
    }
    if (pressed !== null || hand.owner !== VR_POINTER_OWNER) return;
    hand.owner = null;
    if (this.isPressOnWidget) vrHapticPulse(hand.slot, VR_HAPTIC_COMMIT);
    this.isPressOnWidget = false;
  }

  /**
   * Switches the laser off for the frame (letting go of a held button).
   *
   * @param hand Right hand.
   */
  private off(hand: VrHand): void {
    this.driver.cancel(this.modifiers);
    if (hand.owner === VR_POINTER_OWNER) hand.owner = null;
    this.isPressOnWidget = false;
    this.widgets.clear();
    this.smoothing.reset();
    this.view.hide();
  }

  /** @inheritdoc */
  resume(): void {
    this.smoothing.reset();
  }

  /** @inheritdoc */
  dispose(): void {
    this.driver.cancel(this.modifiers);
    this.widgets.clear();
    this.snapStopListening();
    this.view.dispose();
  }
}
