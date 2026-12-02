import type * as THREE from 'three';
import type { VrRig } from '@/vr/rig/vr_rig.js';
import { vrBreadcrumbs } from '@/vr/session/vr_breadcrumbs.js';
import { VrHandSlot, type VrHandedness } from './vr_hand_slot.js';
import { vrInputSettings, type VrInputSettings } from './vr_input_settings.js';

/** Controller indices the renderer offers (two hands). */
const VR_HAND_SLOT_INDICES = [0, 1] as const;

/** Connection events of a renderer controller space. */
interface VrHandSlotConnectionEvent {
  data: XRInputSource;
}

/**
 * The player's two hands, bound to the renderer's WebXR controller spaces by
 * handedness (the renderer numbers controllers in connection order, which can
 * change when switching between controllers and hand tracking).
 */
export class VrHandSlots {
  readonly left: VrHandSlot;
  readonly right: VrHandSlot;
  private readonly unbinders: (() => void)[] = [];
  private readonly pair: readonly VrHandSlot[];

  /**
   * Creates both hands on plain spaces; bind() moves them to the renderer's.
   *
   * @param left Left hand.
   * @param right Right hand.
   * @param settings Input choices (the dominant hand).
   */
  constructor(
    left: VrHandSlot,
    right: VrHandSlot,
    private readonly settings: VrInputSettings = vrInputSettings,
  ) {
    this.left = left;
    this.right = right;
    this.pair = [left, right];
  }

  /**
   * Returns a hand.
   *
   * @param handedness Hand.
   * @returns Slot.
   */
  get(handedness: VrHandedness): VrHandSlot {
    return handedness === 'left' ? this.left : this.right;
  }

  /**
   * Returns both hands.
   *
   * @returns Left and right.
   */
  /**
   * Returns the dominant hand (laser, toolgun, teleport and turn).
   *
   * @returns Slot.
   */
  main(): VrHandSlot {
    return this.get(this.settings.getDominant());
  }

  /**
   * Returns the other hand (walks, jumps, grapples).
   *
   * @returns Slot.
   */
  off(): VrHandSlot {
    return this.settings.getDominant() === 'left' ? this.right : this.left;
  }

  both(): readonly VrHandSlot[] {
    return this.pair;
  }

  /**
   * Builds hands on the renderer's controller spaces, added to the play space.
   *
   * @param xr Renderer XR manager.
   * @param rig Play space.
   * @returns Bound hands.
   */
  static fromRenderer(xr: THREE.WebXRManager, rig: VrRig): VrHandSlots {
    const spaces = VR_HAND_SLOT_INDICES.map((index) => ({
      ray: xr.getController(index),
      grip: xr.getControllerGrip(index),
      hand: xr.getHand(index),
    }));
    spaces.forEach((space) => rig.root.add(space.ray, space.grip, space.hand));
    const slots = new VrHandSlots(new VrHandSlot('left', spaces[0]!), new VrHandSlot('right', spaces[1]!));
    spaces.forEach((space) => slots.connectionListen(space.ray, space));
    return slots;
  }

  /**
   * Follows connect and disconnect events of one renderer controller so the
   * hand with the same handedness uses its spaces.
   *
   * @param emitter Controller aim space (raises the events).
   * @param spaces Spaces of that controller.
   * @param spaces.ray Aim space.
   * @param spaces.grip Grip space.
   * @param spaces.hand Hand space.
   */
  private connectionListen(
    dispatcher: THREE.XRTargetRaySpace,
    spaces: { ray: THREE.Object3D; grip: THREE.Object3D; hand: THREE.Object3D },
  ): void {
    const onConnected = (event: VrHandSlotConnectionEvent) => this.slotConnect(event.data, spaces);
    const onDisconnected = (event: VrHandSlotConnectionEvent) => this.slotDisconnect(event.data);
    dispatcher.addEventListener('connected', onConnected);
    dispatcher.addEventListener('disconnected', onDisconnected);
    this.unbinders.push(() => dispatcher.removeEventListener('connected', onConnected));
    this.unbinders.push(() => dispatcher.removeEventListener('disconnected', onDisconnected));
  }

  /**
   * Gives a connected input source and its spaces to the hand of its
   * handedness.
   *
   * @param source Input source.
   * @param spaces Its spaces.
   * @param spaces.ray Aim space.
   * @param spaces.grip Grip space.
   * @param spaces.hand Hand space.
   */
  private slotConnect(
    source: XRInputSource,
    spaces: { ray: THREE.Object3D; grip: THREE.Object3D; hand: THREE.Object3D },
  ): void {
    vrBreadcrumbs.add(`input connected: ${vrHandSlotsDescribe(source)}`);
    if (source.handedness !== 'left' && source.handedness !== 'right') return;
    this.get(source.handedness).bind(source, spaces);
  }

  /**
   * Forgets a disconnected input source.
   *
   * @param source Input source.
   */
  private slotDisconnect(source: XRInputSource): void {
    for (const slot of this.both()) {
      if (slot.source === source) slot.bind(null, null);
    }
  }

  /**
   * Unbinds hands whose input source the session no longer has (the runtime may
   * drop and re-add controllers while the headset was inactive; re-added ones
   * arrive through the renderer's connect events).
   *
   * @param live The session's input sources now.
   * @returns How many hands were unbound.
   */
  sourcesPrune(live: readonly XRInputSource[]): number {
    let count = 0;
    for (const slot of this.both()) {
      if (!slot.source || live.includes(slot.source)) continue;
      slot.bind(null, null);
      count++;
    }
    return count;
  }

  /**
   * Blocks or unblocks both hands' input (see {@link VrHandSlot.blurSet}).
   *
   * @param isBlurred True while the session is not focused.
   */
  blurSet(isBlurred: boolean): void {
    for (let index = 0; index < this.pair.length; index++) this.pair[index]?.blurSet(isBlurred);
  }

  /** Reads every connected hand's buttons. */
  sample(): void {
    for (let index = 0; index < this.pair.length; index++) this.pair[index]?.sampleFromSource();
  }

  /** Stops listening to the renderer's controllers. */
  dispose(): void {
    this.unbinders.forEach((unbind) => unbind());
    this.unbinders.length = 0;
  }
}

/**
 * Describes an input source for the breadcrumbs: handedness, profiles, finger
 * joints and the gamepad's buttons and axes.
 *
 * @param source Input source.
 * @returns E.g. "right, profiles valve-index
 *   generic-trigger-squeeze-touchpad-thumbstick, finger joints yes, gamepad
 *   xr-standard 5 buttons 4 axes".
 */
export function vrHandSlotsDescribe(source: XRInputSource): string {
  const profiles = [...(source.profiles ?? [])].join(' ') || 'none';
  const joints = source.hand ? 'yes' : 'no';
  const pad = source.gamepad;
  const gamepad = pad ? `${pad.mapping || 'no mapping'} ${pad.buttons.length} buttons ${pad.axes.length} axes` : 'none';
  return `${source.handedness}, profiles ${profiles}, finger joints ${joints}, gamepad ${gamepad}`;
}
