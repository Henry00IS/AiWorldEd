import { Vector2 } from 'three';
import { Tool } from '@/editor/tools/tool.js';
import { managerPointerLock } from '@/input/manager_pointer_lock.js';
import type { PlayerPlaySession } from '@/player/session/player_play_session.js';
import { nativeContextMenuAllowed } from '@/ui/input/native_browser_defaults.js';
import { PLAYER_PLAY_GEAR_KEY_DEFAULT } from './player_play_gear_key.js';
import type { PlayerToyKind } from '@/player/toy/player_toy_kind.js';

/**
 * Keys that pick a toy directly (like the picker's slot numbers; 1 empties the
 * hands).
 */
const PLAYER_PLAY_TOY_KEYS: Readonly<Record<string, PlayerToyKind | null>> = {
  Digit1: null,
  Digit2: 'tennis',
  Digit3: 'soccer',
  Digit4: 'plane',
  Digit5: 'keyboard',
  Digit6: 'grapple',
};

/**
 * Keys that switch a placed keyboard's instrument (the number keys play notes
 * then).
 */
const PLAYER_PLAY_INSTRUMENT_KEYS: Readonly<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1 };

/** Keys that shift a placed keyboard's octave. */
const PLAYER_PLAY_OCTAVE_KEYS: Readonly<Record<string, number>> = { ArrowDown: -1, ArrowUp: 1 };

/**
 * Single-use exclusive play tool. Pointer lock uses the shared counter; Escape
 * or browser unlock ends play mode.
 */
export class PlayerPlayTool extends Tool {
  private readonly session: PlayerPlaySession;
  private readonly getGearKeyCode: () => string;
  private isExiting: boolean;
  private holdsPointerLock: boolean;
  private pickElement: HTMLElement | null;
  private lastViewToggleTimeMs: number;
  private lastThrowTimeMs: number;
  private readonly boundPointerMove: (event: PointerEvent) => void;
  private readonly boundPointerDown: (event: PointerEvent) => void;
  private readonly boundPointerUp: (event: PointerEvent) => void;
  private readonly boundWheel: (event: WheelEvent) => void;
  private readonly boundContextMenu: (event: Event) => void;
  private readonly boundPointerLockChange: () => void;

  /**
   * Creates a play tool bound to a session.
   *
   * @param session Play session that owns simulation state.
   * @param getGearKeyCode Physical KeyboardEvent.code of the gear key, read on
   *   each press so a rebinding takes effect at once.
   */
  constructor(session: PlayerPlaySession, getGearKeyCode: () => string = () => PLAYER_PLAY_GEAR_KEY_DEFAULT) {
    super();
    this.session = session;
    this.getGearKeyCode = getGearKeyCode;
    this.isExiting = false;
    this.holdsPointerLock = false;
    this.pickElement = null;
    this.lastViewToggleTimeMs = 0;
    this.lastThrowTimeMs = 0;
    this.boundPointerMove = (event) => this.onPointerMoveLocked(event);
    this.boundPointerDown = (event) => this.onPointerDown(event);
    this.boundPointerUp = (event) => {
      if (event.button === 0) this.session.releaseToy();
    };
    this.boundWheel = (event) => this.onWheelLocked(event);
    this.boundContextMenu = (event) => {
      if (nativeContextMenuAllowed(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    this.boundPointerLockChange = () => this.onPointerLockChange();
  }

  /**
   * Play mode never edits the scene, so viewers can play and playing takes no
   * edit lease.
   *
   * @returns False.
   */
  override changesScene(): boolean {
    return false;
  }

  /** Activates sticky pointer lock and begins exclusive play input. */
  override onActivate(): void {
    this.isExiting = false;
    const viewport = this.session.getActiveViewport();
    this.pickElement = viewport?.getContentElement() ?? null;
    this.attachInputListeners();
    this.takePointerLock();
    this.pinExclusiveDomain();
  }

  /** Releases sticky pointer lock and detaches play listeners. */
  override onDeactivate(): void {
    this.detachInputListeners();
    this.dropPointerLock();
    if (this.session.getIsActive()) {
      this.session.exit();
    }
    this.pickElement = null;
  }

  /**
   * Returns whether the tool must keep exclusive focus.
   *
   * @returns True while play mode is active.
   */
  override isBusy(): boolean {
    return this.session.getIsActive() && !this.isExiting;
  }

  /**
   * Keeps RMB/MMB with this tool so the exclusive shield never starts fly/pan.
   *
   * @returns Always true for the play tool.
   */
  override suppressesViewportNavigation(): boolean {
    return true;
  }

  /** Advances the play session once per editor repaint. */
  override onRender(): void {
    if (!this.session.getIsActive()) {
      return;
    }
    this.session.updateFromRender();
  }

  /**
   * Handles Escape to leave play mode and consumes gameplay keys.
   *
   * @param keyCode Layout-stable key code.
   * @param event Optional keyboard event, whose physical code picks the gear.
   * @returns True when consumed.
   */
  override onKeyDown(keyCode: string, event?: KeyboardEvent): boolean {
    if (keyCode === 'Escape') {
      this.exitToParent();
      return true;
    }
    const keyboard = this.session.getKeyboard();
    const step = PLAYER_PLAY_INSTRUMENT_KEYS[keyCode];
    const octave = PLAYER_PLAY_OCTAVE_KEYS[keyCode];
    if (keyboard.isPlaced()) {
      if (step !== undefined) this.session.stepKeyboardInstrument(step);
      if (octave !== undefined) this.session.stepKeyboardOctave(octave);
      return true;
    }
    const toy = PLAYER_PLAY_TOY_KEYS[keyCode];
    if (toy !== undefined) this.session.selectToy(toy);
    if (this.isGearKey(keyCode, event)) this.session.cycleGear();
    return true;
  }

  /**
   * Returns whether a press is the gear key. The key is a physical position, so
   * it is matched by the event's code and not by the character it produces (the
   * key left of W prints A on AZERTY). Key repeat and a held modifier, such as
   * Shift for running, do not matter.
   *
   * @param keyCode Layout-stable key code, used when there is no event.
   * @param event Optional keyboard event.
   * @returns True when the press puts on the next gear.
   */
  private isGearKey(keyCode: string, event?: KeyboardEvent): boolean {
    if (event?.repeat) return false;
    return (event?.code || keyCode) === this.getGearKeyCode();
  }

  /**
   * Toggles first/third person on right-click and throws a ball on left-click.
   *
   * @param button Mouse button index.
   */
  override onMouseDown(button: number): void {
    if (button === 2) {
      this.toggleViewModeOnce();
    } else if (button === 0) {
      this.throwBallOnce();
    }
  }

  /**
   * Ignores tool mouse-move routing; look uses pointer-lock movement.
   *
   * @param _screenDelta Unused screen delta.
   * @param _gridDelta Unused grid delta.
   */
  override onMouseMove(_screenDelta: Vector2, _gridDelta: Vector2): void {}

  /** Pins the active viewport as the exclusive interaction domain. */
  private pinExclusiveDomain(): void {
    const pickElement = this.pickElement;
    if (!pickElement) {
      return;
    }
    this.editor?.getServices()?.pinExclusiveViewport(pickElement);
  }

  /** Takes one shared pointer-lock ref for play look capture. */
  private takePointerLock(): void {
    if (!this.pickElement || this.holdsPointerLock) {
      return;
    }
    managerPointerLock.lock(this.pickElement);
    this.holdsPointerLock = true;
  }

  /** Drops this tool's shared pointer-lock ref when held. */
  private dropPointerLock(): void {
    if (!this.holdsPointerLock) {
      return;
    }
    this.holdsPointerLock = false;
    managerPointerLock.unlock();
  }

  /**
   * Ends play mode when the browser unlocks capture while play still holds a
   * ref.
   */
  private onPointerLockChange(): void {
    if (!this.holdsPointerLock || this.isExiting) {
      return;
    }
    if (managerPointerLock.isBrowserLocked()) {
      return;
    }
    this.exitToParent();
  }

  /**
   * Attaches look, click, wheel, and pointer-lock listeners on the play
   * viewport.
   */
  private attachInputListeners(): void {
    if (!this.pickElement) {
      return;
    }
    this.pickElement.addEventListener('pointermove', this.boundPointerMove);
    this.pickElement.addEventListener('pointerdown', this.boundPointerDown);
    this.pickElement.ownerDocument.addEventListener('pointerup', this.boundPointerUp);
    this.pickElement.addEventListener('wheel', this.boundWheel, { passive: false });
    this.pickElement.addEventListener('contextmenu', this.boundContextMenu);
    this.pickElement.ownerDocument.addEventListener('contextmenu', this.boundContextMenu, true);
    this.pickElement.ownerDocument.addEventListener('pointerlockchange', this.boundPointerLockChange);
  }

  /** Removes look, click, wheel, and pointer-lock listeners. */
  private detachInputListeners(): void {
    if (!this.pickElement) {
      return;
    }
    this.pickElement.removeEventListener('pointermove', this.boundPointerMove);
    this.pickElement.removeEventListener('pointerdown', this.boundPointerDown);
    this.pickElement.ownerDocument.removeEventListener('pointerup', this.boundPointerUp);
    this.pickElement.removeEventListener('wheel', this.boundWheel);
    this.pickElement.removeEventListener('contextmenu', this.boundContextMenu);
    this.pickElement.ownerDocument.removeEventListener('contextmenu', this.boundContextMenu, true);
    this.pickElement.ownerDocument.removeEventListener('pointerlockchange', this.boundPointerLockChange);
  }

  /**
   * Applies look from pointer-lock movement deltas.
   *
   * @param event Pointer move event.
   */
  private onPointerMoveLocked(event: PointerEvent): void {
    if (!this.session.getIsActive() || this.isExiting) {
      return;
    }
    if (!this.holdsPointerLock) {
      return;
    }
    this.session.applyLookDelta(event.movementX, event.movementY);
  }

  /**
   * Handles clicks on the locked element: left starts a throw (thrown when the
   * button comes up), right toggles the view mode.
   *
   * @param event Pointer down event.
   */
  private onPointerDown(event: PointerEvent): void {
    if (!this.session.getIsActive() || this.isExiting) {
      return;
    }
    if (event.button === 0) {
      event.preventDefault();
      this.throwBallOnce();
      return;
    }
    if (event.button !== 2) {
      return;
    }
    event.preventDefault();
    this.toggleViewModeOnce();
  }

  /** Throws one ball per click even when both click routes report it. */
  private throwBallOnce(): void {
    const now = performance.now();
    if (now - this.lastThrowTimeMs < 80) {
      return;
    }
    this.lastThrowTimeMs = now;
    this.session.pressToy();
  }

  /** Toggles first/third person at most once per short interval. */
  private toggleViewModeOnce(): void {
    const now = performance.now();
    if (now - this.lastViewToggleTimeMs < 80) {
      return;
    }
    this.lastViewToggleTimeMs = now;
    this.session.toggleViewMode();
  }

  /**
   * Zooms the third-person camera or picks the first-person toy from the mouse
   * wheel.
   *
   * @param event Wheel event.
   */
  private onWheelLocked(event: WheelEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.session.applyWheel(event.deltaY);
  }

  /** Ends play mode and restores the parent editor tool. */
  private exitToParent(): void {
    if (this.isExiting) {
      return;
    }
    this.isExiting = true;
    this.detachInputListeners();
    this.dropPointerLock();
    this.session.exit();
    const parent = this.parent;
    if (parent && this.editor) {
      this.editor.switchTool(parent);
      return;
    }
    this.editor?.getServices()?.clearExclusiveViewport();
  }
}
