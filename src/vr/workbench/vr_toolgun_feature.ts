import * as THREE from 'three';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import type { VrHand } from '@/vr/hands/vr_hand.js';
import { VR_HAPTIC_PRESS, VR_HAPTIC_TICK, vrHapticPulse } from '@/vr/input/vr_haptics.js';
import { vrInputSettings, type VrInputSettings } from '@/vr/input/vr_input_settings.js';
import type { VrPointerFeature } from '@/vr/pointer/vr_pointer_feature.js';
import { vrBreadcrumbs } from '@/vr/session/vr_breadcrumbs.js';
import type { VrFeature, VrFrameContext } from '@/vr/vr_feature.js';
import type { VrToolgunLoad } from './vr_toolgun_load.js';
import { VrToolgunModel } from './vr_toolgun_model.js';
import { vrToolgunAimText, vrToolgunIsAimed } from './vr_toolgun_report.js';
import type { VrWorkbenchFeature } from './vr_workbench_feature.js';
import type { VrWorkbenchTool } from './vr_workbench_tool.js';

/** What the toolgun changes on the editing laser. */
export type VrToolgunLaser = Pick<
  VrPointerFeature,
  'emitter' | 'carrier' | 'suppressClicks' | 'clickListener' | 'aimClickRequest'
>;

/** Owner name of the hand holding the toolgun. */
export const VR_TOOLGUN_OWNER = 'toolgun';

/**
 * Where the gun's handle sits in the grip space so the curled fingers of the
 * drawn hand close around it (and the index finger lies on the trigger).
 */
const VR_TOOLGUN_HOLD_OFFSET = new THREE.Vector3(-0.022, 0, -0.021);

/** Reach from the palm to the gun that picks it up (meters). */
const VR_TOOLGUN_REACH = 0.13;

/**
 * The toolgun in the dominant hand: it rests on the bench until that hand's
 * grip picks it up. With the toggle grip (the default) it stays in the hand
 * after the grip opens and the next squeeze puts it back on the bench; with the
 * hold grip it goes back as soon as the grip opens. Held, the editing laser
 * leaves from its muzzle; with an action loaded (Add Cube, Delete, Undo...) the
 * trigger fires that action, with a tool mode loaded (Move, Bounds...) the
 * trigger is the laser's click for that tool. An action that changes the
 * selection (Subtract, Delete, a color...) fired at an object first selects
 * that object, as a laser click would; fired at nothing it acts on the
 * selection as it is. Every shot and click leaves a breadcrumb: the tool, what
 * it hit and the selection it acted on.
 */
export class VrToolgunFeature implements VrFeature {
  private readonly model = new VrToolgunModel();
  private holder: VrHand | null = null;
  private releasing: VrHand | null = null;
  private handClickListener: VrToolgunLaser['clickListener'] = null;
  private isGripOpened = false;
  private version = -1;
  private isTriggerFiring = false;
  private readonly palm = new THREE.Vector3();
  private readonly holdOffset = new THREE.Vector3();
  private readonly rest = new THREE.Vector3();
  private readonly restQuaternion = new THREE.Quaternion();

  /**
   * Creates the gun.
   *
   * @param bench Workbench (holster).
   * @param pointer Editing laser.
   * @param load Loaded tool.
   * @param layer Helper layer.
   * @param showStatusMessage Status bar.
   * @param defer Runs editor work right after the headset frame.
   * @param isEditorBusy Whether an editor tool owns input (an extrude or inset
   *   waiting for its confirming click), so the trigger reaches the laser.
   * @param isEditorWorking Whether the editor is still computing a fired tool
   *   off the main thread (a mesh boolean).
   * @param selectionDescribe Describes the editor's selection (breadcrumbs).
   * @param settings Input choices (toggle or hold grip).
   */
  constructor(
    private readonly bench: VrWorkbenchFeature,
    private readonly pointer: VrToolgunLaser,
    private readonly load: VrToolgunLoad,
    private readonly layer: PlayerHelperLayer,
    private readonly showStatusMessage: (message: string) => void,
    private readonly defer: (run: () => void) => void = (run) => run(),
    private readonly isEditorBusy: () => boolean = () => false,
    private readonly isEditorWorking: () => boolean = () => false,
    private readonly selectionDescribe: () => string = () => 'selection unknown',
    private readonly settings: VrInputSettings = vrInputSettings,
  ) {
    this.model.root.visible = false;
    layer.helperAdd(this.model.root);
  }

  /**
   * Tells whether a hand holds the gun.
   *
   * @returns True while held.
   */
  isHeld(): boolean {
    return this.holder !== null;
  }

  /**
   * Returns the toolgun's root (for its contact shadow).
   *
   * @returns Root.
   */
  getRoot(): THREE.Object3D {
    return this.model.root;
  }

  /** @inheritdoc */
  update(context: VrFrameContext): void {
    this.displaySync();
    this.workingSync();
    const hand = context.hands.main();
    this.releaseSync();
    if (this.holder && this.isLetGo(this.holder)) this.putBack();
    if (!this.holder) this.restUpdate(hand);
    if (this.holder) this.heldUpdate(this.holder, context.nowSeconds);
    this.model.update(context.deltaSeconds, context.nowSeconds);
  }

  /**
   * Tells whether the holding hand lets the gun go this frame: the grip opens
   * (hold grip), a fresh squeeze after it opened (toggle grip), or the hand was
   * lost.
   *
   * @param hand Holding hand.
   * @returns True to put the gun back.
   */
  private isLetGo(hand: VrHand): boolean {
    if (!hand.slot.isConnected()) return true;
    if (this.settings.getToolgunGrip() === 'hold') return !hand.grab.isHeld();
    if (!hand.grab.isHeld()) this.isGripOpened = true;
    return this.isGripOpened && hand.grab.wasPressed();
  }

  /**
   * Keeps a hand that put the gun back by squeezing from grabbing anything else
   * until that squeeze ends.
   */
  private releaseSync(): void {
    const hand = this.releasing;
    if (!hand || hand.grab.isHeld()) return;
    if (hand.owner === VR_TOOLGUN_OWNER) hand.owner = null;
    this.releasing = null;
  }

  /** Redraws the display when another tool was loaded. */
  private displaySync(): void {
    if (this.load.getVersion() === this.version) return;
    this.version = this.load.getVersion();
    this.model.nameSet(this.load.get()?.label ?? '');
  }

  /**
   * Shows the editor's background work on the display and ticks the holding
   * hand when it is done.
   */
  private workingSync(): void {
    const isWorking = this.isEditorWorking();
    if (isWorking === this.model.isShowingWorking()) return;
    this.model.workingSet(isWorking);
    if (!isWorking && this.holder) vrHapticPulse(this.holder.slot, VR_HAPTIC_TICK);
  }

  /**
   * Keeps the gun in its cradle and lets the right grip take it.
   *
   * @param hand Right hand.
   */
  private restUpdate(hand: VrHand): void {
    const root = this.model.root;
    root.visible = this.bench.isVisible();
    if (!root.visible) return;
    this.bench.holsterWorld(this.rest, this.restQuaternion);
    root.position.copy(this.rest);
    root.quaternion.copy(this.restQuaternion);
    if (hand.owner !== null || !hand.grab.wasPressed()) return;
    if (hand.copyPalmTo(this.palm).distanceTo(this.rest) > VR_TOOLGUN_REACH) return;
    this.take(hand);
  }

  /**
   * Puts the gun in a hand.
   *
   * @param hand Hand.
   */
  private take(hand: VrHand): void {
    this.holder = hand;
    this.isGripOpened = false;
    hand.owner = VR_TOOLGUN_OWNER;
    this.pointer.emitter = this.model.muzzle;
    this.pointer.carrier = VR_TOOLGUN_OWNER;
    this.handClickListener = this.pointer.clickListener;
    this.pointer.clickListener = (hit, onPanel) => this.clickHeard(hit, onPanel);
    vrHapticPulse(hand.slot, VR_HAPTIC_TICK);
    vrBreadcrumbs.add(`toolgun taken (${this.settings.getToolgunGrip()} grip), loaded: ${this.loadedName()}`);
  }

  /**
   * Returns the loaded tool's name for the breadcrumbs.
   *
   * @returns Name, or "nothing".
   */
  private loadedName(): string {
    return this.load.get()?.label ?? 'nothing';
  }

  /**
   * Notes a laser click from the muzzle (a tool mode or an empty gun).
   *
   * @param hit Hit distance, or null.
   * @param onPanel Whether a key panel took it.
   */
  private clickHeard(hit: number | null, onPanel: boolean): void {
    const aim = vrToolgunAimText(hit, onPanel);
    vrBreadcrumbs.add(`toolgun click with ${this.loadedName()} ${aim}: ${this.selectionDescribe()}`);
  }

  /**
   * Follows the hand and fires a loaded action on the trigger.
   *
   * @param hand Holding hand.
   * @param now Time in seconds.
   */
  private heldUpdate(hand: VrHand, now: number): void {
    const root = this.model.root;
    root.visible = true;
    const space = hand.slot.grip.visible || hand.slot.isSimulated ? hand.slot.grip : hand.slot.ray;
    space.getWorldPosition(root.position);
    space.getWorldQuaternion(root.quaternion);
    root.position.add(this.holdOffset.copy(VR_TOOLGUN_HOLD_OFFSET).applyQuaternion(root.quaternion));
    const tool = this.load.get();
    if (!hand.select.isHeld()) this.isTriggerFiring = false;
    const isFiring = tool?.kind === 'action' && !this.isEditorBusy();
    this.pointer.suppressClicks = isFiring || this.isTriggerFiring;
    if (tool && isFiring && hand.select.wasPressed()) this.fire(hand, tool, now);
  }

  /**
   * Fires a loaded action: at an object first selects it when the action works
   * on the selection, then runs the action after the headset frame.
   *
   * @param hand Holding hand.
   * @param tool Loaded action.
   * @param now Time in seconds.
   */
  private fire(hand: VrHand, tool: VrWorkbenchTool, now: number): void {
    this.isTriggerFiring = true;
    this.model.fire(now);
    vrHapticPulse(hand.slot, VR_HAPTIC_PRESS);
    if (!tool.isEnabled()) {
      vrBreadcrumbs.add(`toolgun fired ${tool.label}: not available right now`);
      return this.showStatusMessage(`${tool.label} is not available right now`);
    }
    this.showStatusMessage(`VR: ${tool.label}`);
    if (!vrToolgunIsAimed(tool)) return this.defer(() => this.shot(tool, null, false, false));
    this.pointer.aimClickRequest((hit, onPanel) => this.defer(() => this.shot(tool, hit, onPanel, true)));
  }

  /**
   * Runs a fired action and leaves a breadcrumb: the tool, where it was aimed
   * and the selection it acted on.
   *
   * @param tool Action.
   * @param hit Hit distance, or null.
   * @param onPanel Whether a key panel took the laser.
   * @param isAimed Whether a hit picked what it acts on.
   */
  private shot(tool: VrWorkbenchTool, hit: number | null, onPanel: boolean, isAimed: boolean): void {
    const target = this.selectionDescribe();
    const aim = isAimed ? `${vrToolgunAimText(hit, onPanel)}${hit !== null && !onPanel ? ' (picked it)' : ''}` : '';
    try {
      tool.run();
      vrBreadcrumbs.add(`toolgun fired ${tool.label}${aim ? ` ${aim}` : ''} on ${target}: ran`);
    } catch (error) {
      vrBreadcrumbs.add(`toolgun fired ${tool.label} on ${target}: failed (${String(error)})`);
      throw error;
    }
  }

  /**
   * Lets go of the gun; it returns to the bench. A hand that still squeezes
   * stays claimed until the squeeze ends, so the same squeeze grabs nothing
   * else.
   */
  private putBack(): void {
    const hand = this.holder;
    if (hand?.owner === VR_TOOLGUN_OWNER) {
      if (hand.grab.isHeld() && hand.slot.isConnected()) this.releasing = hand;
      else hand.owner = null;
    }
    this.holder = null;
    this.pointer.emitter = null;
    this.pointer.carrier = null;
    this.pointer.suppressClicks = false;
    if (!hand) return;
    this.pointer.clickListener = this.handClickListener;
    vrBreadcrumbs.add('toolgun put back');
  }

  /** @inheritdoc */
  dispose(): void {
    this.putBack();
    if (this.releasing?.owner === VR_TOOLGUN_OWNER) this.releasing.owner = null;
    this.releasing = null;
    this.layer.helperRemove(this.model.root);
    this.model.dispose();
  }
}
