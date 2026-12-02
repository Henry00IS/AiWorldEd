import * as THREE from 'three';
import { VrHandSlot, type VrHandedness } from '@/vr/input/vr_hand_slot.js';
import { VrHandSlots } from '@/vr/input/vr_hand_slots.js';
import type { VrRig } from '@/vr/rig/vr_rig.js';
import type { VrSessionBackend } from '@/vr/session/vr_session_backend.js';
import type { VrSystemHost } from '@/vr/vr_system_host.js';
import { vrSimControllerValues, vrSimControllerValuesCreate } from './vr_sim_controls.js';
import { VrSimInput } from './vr_sim_input.js';
import { VrSimPose, type VrSimPoseInput } from './vr_sim_pose.js';
import { vrSimRender } from './vr_sim_render.js';

/**
 * The desktop VR simulator: the whole VR session (body, hands, laser,
 * workbench, toolgun, toys) without a headset, shown in the perspective
 * viewport. Keyboard and mouse stand in for the head and both controllers.
 */
export class VrSimBackend implements VrSessionBackend {
  readonly kind = 'simulator';
  readonly pose = new VrSimPose();
  private input: VrSimInput | null = null;
  private slots: VrHandSlots | null = null;
  private readonly values = vrSimControllerValuesCreate();
  private readonly poseInput: VrSimPoseInput = {
    lookX: 0,
    lookY: 0,
    mouseX: 0,
    mouseY: 0,
    isReaching: false,
    reachDelta: 0,
  };
  private readonly request: (callback: FrameRequestCallback) => number;
  private readonly cancel: (handle: number) => void;
  private handle: number | null = null;
  private readonly endedListeners: (() => void)[] = [];
  private isRunning = false;
  private visibilityUnbind: (() => void) | null = null;

  /**
   * Prepares the simulator (takes the browser's own frame requests before the
   * frame pump replaces them).
   *
   * @param host Editor host.
   * @param element Perspective viewport element shown and clicked.
   */
  constructor(
    private readonly host: VrSystemHost,
    private readonly element: HTMLElement,
  ) {
    const targetWindow = host.targetWindow;
    this.request = targetWindow.requestAnimationFrame.bind(targetWindow);
    this.cancel = targetWindow.cancelAnimationFrame.bind(targetWindow);
  }

  /** @inheritdoc */
  async start(rig: VrRig, frame: (time: number) => void): Promise<VrHandSlots> {
    this.input = new VrSimInput(this.host.targetWindow, this.element, this.host.renderer().domElement);
    this.slots = new VrHandSlots(this.slotCreate('left', rig), this.slotCreate('right', rig));
    this.isRunning = true;
    const tick = (time: number): void => {
      if (!this.isRunning) return;
      this.handle = this.request(tick);
      frame(time);
    };
    this.handle = this.request(tick);
    return Promise.resolve(this.slots);
  }

  /**
   * Creates a simulated hand slot in the play space.
   *
   * @param handedness Hand.
   * @param rig Play space.
   * @returns Slot.
   */
  private slotCreate(handedness: VrHandedness, rig: VrRig): VrHandSlot {
    const spaces = { ray: new THREE.Group(), grip: new THREE.Group(), hand: new THREE.Group() };
    rig.root.add(spaces.ray, spaces.grip, spaces.hand);
    const slot = new VrHandSlot(handedness, spaces);
    slot.simulate(true);
    return slot;
  }

  /** @inheritdoc */
  posesUpdate(rig: VrRig, deltaSeconds: number): void {
    const input = this.input;
    const slots = this.slots;
    if (!input || !slots) return;
    if (input.isExitRequested) {
      input.isExitRequested = false;
      void this.end();
      return;
    }
    this.poseInputRead(input);
    this.pose.apply(rig, slots.left, slots.right, this.poseInput, deltaSeconds);
    vrSimControllerValues(input, this.values);
    slots.left.simulateValues(this.values.left);
    slots.right.simulateValues(this.values.right);
  }

  /**
   * Collects this frame's look, mouse and reach.
   *
   * @param input Input.
   */
  private poseInputRead(input: VrSimInput): void {
    const poseInput = this.poseInput;
    poseInput.lookX = (input.isHeld('ArrowRight') ? 1 : 0) - (input.isHeld('ArrowLeft') ? 1 : 0);
    poseInput.lookY = (input.isHeld('ArrowUp') ? 1 : 0) - (input.isHeld('ArrowDown') ? 1 : 0);
    poseInput.mouseX = input.mouse.x;
    poseInput.mouseY = input.mouse.y;
    poseInput.isReaching = input.isReaching;
    poseInput.reachDelta = input.reachDelta;
    input.reachDelta = 0;
  }

  /** @inheritdoc */
  renderInFrame(rig: VrRig): void {
    vrSimRender(this.host.renderer(), this.host.scene(), rig.camera, this.element, this.host.clearColor());
  }

  /** @inheritdoc */
  renderAfterFrame(): void {}

  /** @inheritdoc */
  end(): Promise<void> {
    if (!this.isRunning) return Promise.resolve();
    this.stop();
    const listeners = this.endedListeners.splice(0);
    queueMicrotask(() => listeners.forEach((listener) => listener()));
    return Promise.resolve();
  }

  /** @inheritdoc */
  onEnded(listener: () => void): void {
    this.endedListeners.push(listener);
  }

  /**
   * Listens for the editor's tab being hidden or shown (the simulator's
   * stand-in for the headset losing focus).
   *
   * @param listener Called with true when shown again, false when hidden.
   */
  onVisibility(listener: (isVisible: boolean, isHidden: boolean) => void): void {
    const document = this.host.targetWindow.document;
    const onChange = (): void => {
      const isVisible = document.visibilityState === 'visible';
      listener(isVisible, !isVisible);
    };
    document.addEventListener('visibilitychange', onChange);
    this.visibilityUnbind = () => document.removeEventListener('visibilitychange', onChange);
  }

  /** @inheritdoc */
  stop(): void {
    this.isRunning = false;
    if (this.handle !== null) this.cancel(this.handle);
    this.handle = null;
    this.input?.dispose();
    this.input = null;
    this.visibilityUnbind?.();
    this.visibilityUnbind = null;
  }
}
