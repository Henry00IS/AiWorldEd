import type * as THREE from 'three';
import type { VrPointerPanelRect } from '@/vr/pointer/vr_pointer_panel.js';

/** Depth a fingertip must sink into a button top to press it (meters). */
export const VR_WORKBENCH_POKE_DEPTH = 0.004;

/**
 * Below this the fingertip went past the button (or reaches from under the
 * bench).
 */
const VR_WORKBENCH_POKE_REACH = 0.045;

/** Lift above the top that releases a pressed button. */
const VR_WORKBENCH_POKE_RELEASE = 0.003;

/**
 * Tells whether a fingertip is over a button's footprint.
 *
 * @param button Button.
 * @param local Fingertip in bench space.
 * @returns True when over it.
 */
function vrWorkbenchPokeOver(button: VrPointerPanelRect, local: THREE.Vector3): boolean {
  return Math.abs(local.x - button.x) <= button.width / 2 && Math.abs(local.z - button.z) <= button.depth / 2;
}

/**
 * Poke buttons on the bench top: a fingertip pushed into a button presses it
 * once; it presses again only after the finger lifted off. Fingertips are given
 * in bench space with their radius.
 */
export class VrWorkbenchPoke {
  private readonly held: Int8Array;
  private readonly touched: Int8Array;

  /**
   * Creates the poke buttons.
   *
   * @param buttons Buttons.
   * @param top Height of the button tops in bench space.
   */
  constructor(
    private readonly buttons: readonly VrPointerPanelRect[],
    private readonly top: number,
  ) {
    this.held = new Int8Array(buttons.length);
    this.touched = new Int8Array(buttons.length);
  }

  /** Starts a frame (call before the fingertips). */
  begin(): void {
    this.touched.fill(0);
  }

  /**
   * Feeds one fingertip.
   *
   * @param local Tip center in bench space.
   * @param radius Tip radius.
   * @returns Index of a button pressed by this tip now, or -1.
   */
  tip(local: THREE.Vector3, radius: number): number {
    const bottom = local.y - radius;
    for (let index = 0; index < this.buttons.length; index++) {
      const button = this.buttons[index];
      if (!button || !vrWorkbenchPokeOver(button, local)) continue;
      const wasHeld = this.held[index] === 1;
      const limit = wasHeld ? this.top + VR_WORKBENCH_POKE_RELEASE : this.top - VR_WORKBENCH_POKE_DEPTH;
      if (bottom > limit || bottom < this.top - VR_WORKBENCH_POKE_REACH) continue;
      this.touched[index] = 1;
      if (wasHeld) continue;
      this.held[index] = 1;
      return index;
    }
    return -1;
  }

  /** Ends a frame: buttons no tip touched come back up. */
  end(): void {
    for (let index = 0; index < this.held.length; index++) if (this.touched[index] === 0) this.held[index] = 0;
  }

  /**
   * Tells whether a button is held down.
   *
   * @param index Button index.
   * @returns True while pressed.
   */
  isHeld(index: number): boolean {
    return this.held[index] === 1;
  }
}
