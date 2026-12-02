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
import { vrRawInputLog } from '@/vr/input/vr_raw_input_log.js';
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

/**
 * Trigger travel (0 to 1) from which a controller's laser holds its aim until
 * the press lands, so the pull's tip of the hand does not move the click.
 */
export const VR_POINTER_STEADY_TRIGGER = 0.08;

/** Longest a half-pulled trigger holds the aim (seconds). */
export const VR_POINTER_STEADY_SECONDS = 0.35;

/**
 * Hears where a laser click landed.
 *
 * @param hit Distance to what the laser hit (meters), or null for a miss.
 * @param onPanel True when a key panel (the bench) took the laser.
 */
export type VrPointerClickListener = (hit: number | null, onPanel: boolean) => void;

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
  /** Hears each finished left click, after the editor got its events. */
  clickListener: VrPointerClickListener | null = null;
  private aimRequest: VrPointerClickListener | null = null;
  private steadySince: number | null = null;
  private pressHit: number | null = null;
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
    this.aimUpdate(hand, context);
    const { origin, direction } = this.smoothing;
    const hit = this.driver.getIsPressed()
      ? this.driver.getPressDistance()
      : (context.world.raycastNearestDistance(origin, direction, VR_POINTER_RANGE_METERS) ?? null);
    if (this.panelAim(context, hand, hit)) return this.aimAnswer(null, true);
    this.aimClick(context, hit);
    const pressed = this.pressedButton(hand);
    if (pressed === null && !this.driver.getIsPressed()) this.widgetHover(hand, origin, direction);
    this.pressLog(hand, pressed, hit);
    const isLeftRelease = this.isLeftRelease(pressed, hit);
    if (this.driver.update(origin, direction, pressed, hit, context.nowSeconds, this.modifiers))
      this.host.claimCamera();
    if (isLeftRelease) this.clickHeard();
    this.ownerSync(hand, pressed);
    this.snapFeel(hand, pressed);
    this.viewShow(context, pressed, hit);
  }

  /**
   * Draws the laser.
   *
   * @param context Frame context.
   * @param pressed Held button.
   * @param hit Hit distance, or null.
   */
  private viewShow(context: VrFrameContext, pressed: VrPointerButton | null, hit: number | null): void {
    const { origin, direction } = this.smoothing;
    context.rig.copyHeadWorldTo(this.head);
    this.view.show(origin, direction, hit ?? VR_POINTER_MISS_LENGTH_METERS, this.head, this.lookOf(pressed, hit));
  }

  /**
   * Asks for one left click where the laser points next frame (the toolgun
   * picks what it is fired at). A click on a key panel or with the laser off
   * does not happen; the listener still hears it.
   *
   * @param listener Hears where it landed, after the editor got the click.
   */
  aimClickRequest(listener: VrPointerClickListener): void {
    this.aimRequest = listener;
  }

  /**
   * Reads the aim and smooths it, except while a controller's trigger is on its
   * way down: then the aim holds still so the press lands where the laser
   * pointed when the pull began.
   *
   * @param hand Laser hand.
   * @param context Frame context.
   */
  private aimUpdate(hand: VrHand, context: VrFrameContext): void {
    if (this.isSteadying(hand, context.nowSeconds)) return;
    this.aimRead(hand);
    this.smoothing.update(this.rawOrigin, this.rawDirection, context.deltaSeconds);
  }

  /**
   * Tells whether the aim holds for a trigger pull this frame.
   *
   * @param hand Laser hand.
   * @param now Time in seconds.
   * @returns True while holding.
   */
  private isSteadying(hand: VrHand, now: number): boolean {
    const trigger = hand.slot.input.values.trigger;
    const isPulling = hand.slot.isController() && !this.driver.getIsPressed() && trigger > VR_POINTER_STEADY_TRIGGER;
    if (!isPulling || !this.smoothing.hasAim()) {
      this.steadySince = null;
      return false;
    }
    this.steadySince ??= now;
    return now - this.steadySince < VR_POINTER_STEADY_SECONDS;
  }

  /**
   * Clicks for a pending request (when the laser hits something) and tells its
   * listener where it landed.
   *
   * @param context Frame context.
   * @param hit Hit distance, or null.
   */
  private aimClick(context: VrFrameContext, hit: number | null): void {
    const listener = this.aimRequest;
    if (!listener) return;
    this.aimRequest = null;
    const { origin, direction } = this.smoothing;
    const after = (): void => listener(hit, false);
    if (hit === null || !this.driver.click(origin, direction, hit, context.nowSeconds, after, this.modifiers))
      listener(hit, false);
  }

  /**
   * Answers a pending click request without clicking.
   *
   * @param hit Hit distance, or null.
   * @param onPanel Whether a key panel took the laser.
   */
  private aimAnswer(hit: number | null, onPanel: boolean): void {
    const listener = this.aimRequest;
    this.aimRequest = null;
    listener?.(hit, onPanel);
  }

  /**
   * Logs where a trigger or A press of the laser hand went (Raw Input Log).
   *
   * @param hand Laser hand.
   * @param pressed Button the laser holds this frame.
   * @param hit Hit distance, or null.
   */
  private pressLog(hand: VrHand, pressed: VrPointerButton | null, hit: number | null): void {
    if (!vrRawInputLog.isRecording()) return;
    const at = hit === null ? 'at nothing' : `at ${hit.toFixed(2)} m`;
    if (hand.select.wasPressed())
      vrRawInputLog.add(`trigger -> ${pressed === 0 ? `laser click ${at}` : 'toolgun fire (no laser click)'}`);
    if (hand.slot.input.wasPressed('primary'))
      vrRawInputLog.add(`A -> ${pressed === 2 ? `laser right click ${at}` : 'held back (toolgun or trigger)'}`);
  }

  /**
   * Names why the laser is off for a hand.
   *
   * @param hand Laser hand.
   * @returns Reason.
   */
  private offReason(hand: VrHand): string {
    if (!hand.slot.isConnected()) return 'hand not tracked';
    if (this.host.isTeleportAiming()) return 'aiming a teleport';
    return `hand busy: ${hand.owner ?? 'unknown'}`;
  }

  /**
   * Notes where a left press began and tells whether this frame lets one go.
   *
   * @param pressed Button held this frame.
   * @param hit Hit distance, or null.
   * @returns True when a left press ends this frame.
   */
  private isLeftRelease(pressed: VrPointerButton | null, hit: number | null): boolean {
    if (!this.driver.getIsPressed()) {
      if (pressed === 0) this.pressHit = hit;
      return false;
    }
    return pressed === null && this.driver.getButton() === 0;
  }

  /**
   * Tells the click listener about a finished left click, after the release
   * reached the editor.
   */
  private clickHeard(): void {
    const listener = this.clickListener;
    const pressHit = this.pressHit;
    if (listener) this.driver.later(() => listener(pressHit, false));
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
    if (hand.select.wasPressed())
      vrRawInputLog.add(`trigger -> ${this.suppressClicks ? 'toolgun fire' : 'bench or pad key'}`);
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
    if (hand.select.wasPressed()) vrRawInputLog.add(`trigger -> no laser (${this.offReason(hand)})`);
    this.aimAnswer(null, false);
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
