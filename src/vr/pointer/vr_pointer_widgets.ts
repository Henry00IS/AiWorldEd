import type * as THREE from 'three';

/** A widget under the laser (a gizmo handle, a bounds grip). */
export interface VrPointerWidgetPick {
  /** Identity of the widget (the same object while the same widget is hit). */
  readonly key: unknown;
  /**
   * Lights the widget up or puts it back.
   *
   * @param isOn True to highlight.
   */
  highlight(isOn: boolean): void;
  /**
   * Tells whether the widget is lit (an editor drag may have reset it).
   *
   * @returns True while highlighted.
   */
  isHighlighted(): boolean;
}

/** Finds the widget a laser ray hits, or null. */
export type VrPointerWidgetFinder = (origin: THREE.Vector3, direction: THREE.Vector3) => VrPointerWidgetPick | null;

/** What the laser is over this frame. */
export type VrPointerWidgetChange = 'entered' | 'over' | 'none';

/**
 * Hover highlight of the editor's widgets under the laser: the widget lights up
 * as the laser comes onto it and goes back when it leaves, so a headset user
 * sees what a press would grab before pressing.
 */
export class VrPointerWidgetHover {
  private current: VrPointerWidgetPick | null = null;

  /**
   * Creates the hover.
   *
   * @param find Widget finder, or null when the editor has none.
   */
  constructor(private readonly find: VrPointerWidgetFinder | null) {}

  /**
   * Finds and lights the widget under the laser.
   *
   * @param origin Laser origin.
   * @param direction Laser unit direction.
   * @returns Whether the laser just came onto a widget, stays over one, or is
   *   over none.
   */
  update(origin: THREE.Vector3, direction: THREE.Vector3): VrPointerWidgetChange {
    const pick = this.find?.(origin, direction) ?? null;
    if (pick && this.current && pick.key === this.current.key) return this.keepLit(pick);
    this.clear();
    if (!pick) return 'none';
    this.current = pick;
    pick.highlight(true);
    return 'entered';
  }

  /**
   * Relights the widget the laser stays on when the editor reset it.
   *
   * @param pick Widget.
   * @returns 'over'.
   */
  private keepLit(pick: VrPointerWidgetPick): VrPointerWidgetChange {
    this.current = pick;
    if (!pick.isHighlighted()) pick.highlight(true);
    return 'over';
  }

  /**
   * Tells whether the laser is on a widget.
   *
   * @returns True while over one.
   */
  isOver(): boolean {
    return this.current !== null;
  }

  /** Puts the lit widget back. */
  clear(): void {
    this.current?.highlight(false);
    this.current = null;
  }
}
