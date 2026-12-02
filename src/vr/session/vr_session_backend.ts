import type { VrHandSlots } from '@/vr/input/vr_hand_slots.js';
import type { VrRig } from '@/vr/rig/vr_rig.js';

/** Where a VR session's frames, poses and pictures come from. */
export type VrSessionBackendKind = 'headset' | 'simulator';

/**
 * The part of a session that differs between a real headset and the desktop
 * simulator: the frame loop, the head and hand poses and where the picture
 * goes. Everything else (body, hands, features, editor frame) is shared.
 */
export interface VrSessionBackend {
  readonly kind: VrSessionBackendKind;
  /**
   * Starts presenting and the frame loop.
   *
   * @param rig Play space (hand spaces are added to it).
   * @param frame Runs one frame (time in milliseconds).
   * @returns Hand input slots.
   */
  start(rig: VrRig, frame: (time: number) => void): Promise<VrHandSlots>;
  /**
   * Applies this frame's head and hand poses.
   *
   * @param rig Play space.
   * @param deltaSeconds Frame time.
   */
  posesUpdate(rig: VrRig, deltaSeconds: number): void;
  /**
   * Draws inside the editor frame (between its viewport pass setup and end).
   *
   * @param rig Play space.
   */
  renderInFrame(rig: VrRig): void;
  /**
   * Draws after the editor frame.
   *
   * @param rig Play space.
   */
  renderAfterFrame(rig: VrRig): void;
  /**
   * Asks the session to end (the ended listener runs once it did).
   *
   * @returns Resolves when asked.
   */
  end(): Promise<void>;
  /**
   * Listens for the session's end.
   *
   * @param listener Called once.
   */
  onEnded(listener: () => void): void;
  /**
   * Listens for a stalled session (no headset frame drawn in time, or every
   * frame failing); the system then ends it and reports the reason.
   *
   * @param listener Called once with the reason.
   */
  onStalled?(listener: (reason: string) => void): void;

  /**
   * Listens for the session gaining or losing focus (a system menu over it, the
   * headset taken off, the simulator's tab hidden); removed by stop.
   *
   * @param listener Called with whether the session is focused and whether it
   *   is hidden (the headset put down; no frames arrive until it is shown).
   */
  onVisibility(listener: (isVisible: boolean, isHidden: boolean) => void): void;

  /**
   * Returns the input sources the session has now, to match the hands to after
   * the headset was inactive (headset sessions only).
   *
   * @returns Live input sources.
   */
  inputSourcesLive?(): readonly XRInputSource[];
  /** Stops the frame loop and frees what start made (teardown). */
  stop(): void;
}
