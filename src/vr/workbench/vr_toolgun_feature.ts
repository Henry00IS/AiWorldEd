import * as THREE from 'three';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import type { VrHand } from '@/vr/hands/vr_hand.js';
import { VR_HAPTIC_PRESS, VR_HAPTIC_TICK, vrHapticPulse } from '@/vr/input/vr_haptics.js';
import type { VrPointerFeature } from '@/vr/pointer/vr_pointer_feature.js';
import type { VrFeature, VrFrameContext } from '@/vr/vr_feature.js';
import type { VrToolgunLoad } from './vr_toolgun_load.js';
import { VrToolgunModel } from './vr_toolgun_model.js';
import type { VrWorkbenchFeature } from './vr_workbench_feature.js';

/** What the toolgun changes on the editing laser. */
export type VrToolgunLaser = Pick<VrPointerFeature, 'emitter' | 'carrier' | 'suppressClicks'>;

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
 * The toolgun in the right hand: it rests on the bench until the right grip
 * picks it up and returns there when let go. Held, the editing laser leaves
 * from its muzzle; with an action loaded (Add Cube, Delete, Undo...) the
 * trigger fires that action, with a tool mode loaded (Move, Bounds...) the
 * trigger is the laser's click for that tool.
 */
export class VrToolgunFeature implements VrFeature {
  private readonly model = new VrToolgunModel();
  private holder: VrHand | null = null;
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
  ) {
    this.model.root.visible = false;
    layer.helperAdd(this.model.root);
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
    if (this.holder && !this.holder.grab.isHeld()) this.putBack();
    if (!this.holder) this.restUpdate(hand);
    if (this.holder) this.heldUpdate(this.holder, context.nowSeconds);
    this.model.update(context.deltaSeconds, context.nowSeconds);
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
    this.holder = hand;
    hand.owner = VR_TOOLGUN_OWNER;
    this.pointer.emitter = this.model.muzzle;
    this.pointer.carrier = VR_TOOLGUN_OWNER;
    vrHapticPulse(hand.slot, VR_HAPTIC_TICK);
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
    if (!tool || !isFiring || !hand.select.wasPressed()) return;
    this.isTriggerFiring = true;
    this.model.fire(now);
    vrHapticPulse(hand.slot, VR_HAPTIC_PRESS);
    if (!tool.isEnabled()) return this.showStatusMessage(`${tool.label} is not available right now`);
    this.defer(tool.run);
    this.showStatusMessage(`VR: ${tool.label}`);
  }

  /** Lets go of the gun; it returns to the bench. */
  private putBack(): void {
    if (this.holder?.owner === VR_TOOLGUN_OWNER) this.holder.owner = null;
    this.holder = null;
    this.pointer.emitter = null;
    this.pointer.carrier = null;
    this.pointer.suppressClicks = false;
  }

  /** @inheritdoc */
  dispose(): void {
    this.putBack();
    this.layer.helperRemove(this.model.root);
    this.model.dispose();
  }
}
