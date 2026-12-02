import type * as THREE from 'three';

/** Keys the simulator takes from the editor while it runs (KeyboardEvent.code). */
export const VR_SIM_KEYS: ReadonlySet<string> = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyQ',
  'KeyE',
  'KeyT',
  'KeyY',
  'KeyB',
  'KeyG',
  'KeyF',
  'KeyV',
  'KeyH',
  'KeyZ',
  'KeyX',
  'Space',
  'ShiftLeft',
  'ShiftRight',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Escape',
]);

/**
 * Attribute of the editor's exclusive mouse shield (covers the page while a
 * tool holds the mouse).
 */
const VR_SIM_SHIELD_ATTRIBUTE = 'data-editor-exclusive-mouse-shield';

/** Wheel distance (pixels) that moves the reaching hand one centimeter. */
const VR_SIM_WHEEL_PIXELS_PER_CM = 40;

/**
 * Tells whether an event belongs to the window itself (a capturing window
 * listener also sees every element's blur).
 *
 * @param event Event.
 * @returns True when the target is not an element or document node.
 */
function vrSimIsWindowEvent(event: Event): boolean {
  const target = event.target as { nodeType?: unknown } | null;
  return !target || typeof target.nodeType !== 'number';
}

/**
 * Tells whether a key event belongs to a text field (left to the page).
 *
 * @param event Event.
 * @returns True for inputs, text areas and editable elements.
 */
function vrSimIsTyping(event: Event): boolean {
  const target = event.target as HTMLElement | null;
  if (!target || typeof target.tagName !== 'string') return false;
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable === true;
}

/**
 * Keyboard and mouse of the desktop VR simulator. Real (trusted) events over
 * the simulated viewport, and the mapped keys, are caught on the window before
 * the editor sees them; the laser's own synthetic events pass untouched.
 */
export class VrSimInput {
  readonly keys = new Set<string>();
  /** Mouse in normalized device coordinates of the viewport (-1..1, y up). */
  readonly mouse = { x: 0, y: 0 };
  isLeftDown = false;
  isRightDown = false;
  /** Hand reach toggled with H: the right hand goes out to the mouse ray. */
  isReaching = false;
  /** Reach distance change waiting to be applied (meters). */
  reachDelta = 0;
  /** Escape was pressed (the simulator stops). */
  isExitRequested = false;
  private isDragging = false;
  private readonly unbinders: (() => void)[] = [];

  /**
   * Starts listening.
   *
   * @param targetWindow Window.
   * @param element Simulated viewport element.
   * @param canvas Shared canvas (may lie under the viewport element).
   * @param isTrustRequired Only real input counts (tests turn this off).
   */
  constructor(
    private readonly targetWindow: Window,
    private readonly element: HTMLElement,
    private readonly canvas: HTMLElement | null = null,
    private readonly isTrustRequired = true,
  ) {
    this.listen('keydown', (event) => this.keyChange(event as KeyboardEvent, true));
    this.listen('keyup', (event) => this.keyChange(event as KeyboardEvent, false));
    this.listen('pointerdown', (event) => this.pointerDown(event as PointerEvent));
    this.listen('pointermove', (event) => this.pointerMove(event as PointerEvent));
    this.listen('pointerup', (event) => this.pointerUp(event as PointerEvent));
    this.listen('wheel', (event) => this.wheel(event as WheelEvent));
    this.listen('contextmenu', (event) => this.isOver(event as MouseEvent) && this.swallow(event));
    this.listen('blur', (event) => vrSimIsWindowEvent(event) && this.release());
  }

  /**
   * Adds a capturing window listener.
   *
   * @param type Event type.
   * @param handler Handler.
   */
  private listen(type: string, handler: (event: Event) => unknown): void {
    const listener = (event: Event): void => {
      if (event.isTrusted || !this.isTrustRequired) handler(event);
    };
    this.targetWindow.addEventListener(type, listener, { capture: true });
    this.unbinders.push(() => this.targetWindow.removeEventListener(type, listener, { capture: true }));
  }

  /**
   * Tracks a mapped key.
   *
   * @param event Key event.
   * @param isDown Pressed or released.
   */
  private keyChange(event: KeyboardEvent, isDown: boolean): void {
    if (!VR_SIM_KEYS.has(event.code) || vrSimIsTyping(event)) return;
    this.swallow(event);
    if (isDown && !event.repeat && event.code === 'KeyH') this.isReaching = !this.isReaching;
    if (isDown && event.code === 'Escape') this.isExitRequested = true;
    if (isDown) this.keys.add(event.code);
    else this.keys.delete(event.code);
  }

  /**
   * Presses a simulated trigger (left) or A (right) over the viewport.
   *
   * @param event Pointer event.
   */
  private pointerDown(event: PointerEvent): void {
    if (!this.isOver(event)) return;
    this.swallow(event);
    this.mouseSet(event);
    this.isDragging = true;
    if (event.button === 0) this.isLeftDown = true;
    if (event.button === 2) this.isRightDown = true;
  }

  /**
   * Follows the mouse over the viewport (and anywhere while a button is down).
   *
   * @param event Pointer event.
   */
  private pointerMove(event: PointerEvent): void {
    if (!this.isDragging && !this.isOver(event)) return;
    this.swallow(event);
    this.mouseSet(event);
  }

  /**
   * Releases a simulated button.
   *
   * @param event Pointer event.
   */
  private pointerUp(event: PointerEvent): void {
    if (!this.isDragging && !this.isOver(event)) return;
    this.swallow(event);
    if (event.button === 0) this.isLeftDown = false;
    if (event.button === 2) this.isRightDown = false;
    this.isDragging = this.isLeftDown || this.isRightDown;
  }

  /**
   * Moves the reaching hand nearer or farther.
   *
   * @param event Wheel event.
   */
  private wheel(event: WheelEvent): void {
    if (!this.isOver(event)) return;
    this.swallow(event);
    this.reachDelta -= event.deltaY / VR_SIM_WHEEL_PIXELS_PER_CM / 100;
  }

  /**
   * Stores the mouse position in viewport coordinates.
   *
   * @param event Mouse event.
   */
  private mouseSet(event: MouseEvent): void {
    const rect = this.element.getBoundingClientRect();
    this.mouse.x = rect.width > 0 ? ((event.clientX - rect.left) / rect.width) * 2 - 1 : 0;
    this.mouse.y = rect.height > 0 ? 1 - ((event.clientY - rect.top) / rect.height) * 2 : 0;
  }

  /**
   * Tells whether a mouse event is over the simulated viewport itself (not a
   * panel floating above it).
   *
   * @param event Mouse event.
   * @returns True when inside.
   */
  private isOver(event: MouseEvent): boolean {
    const rect = this.element.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return false;
    const target = event.target as Node | null;
    if (!target || target === this.canvas || this.element.contains(target)) return true;
    return target instanceof Element && target.getAttribute(VR_SIM_SHIELD_ATTRIBUTE) === 'true';
  }

  /**
   * Keeps an event from the editor.
   *
   * @param event Event.
   * @returns True.
   */
  private swallow(event: Event): boolean {
    event.preventDefault();
    event.stopImmediatePropagation();
    return true;
  }

  /** Lets go of every key and button (window lost focus). */
  release(): void {
    this.keys.clear();
    this.isLeftDown = false;
    this.isRightDown = false;
    this.isDragging = false;
  }

  /**
   * Tells whether a key is held.
   *
   * @param code KeyboardEvent.code.
   * @returns True while held.
   */
  isHeld(code: string): boolean {
    return this.keys.has(code);
  }

  /**
   * Writes the mouse into a vector (z untouched).
   *
   * @param target Destination.
   * @returns Target.
   */
  copyMouseTo(target: THREE.Vector3): THREE.Vector3 {
    target.x = this.mouse.x;
    target.y = this.mouse.y;
    return target;
  }

  /** Stops listening. */
  dispose(): void {
    this.unbinders.forEach((unbind) => unbind());
    this.unbinders.length = 0;
    this.release();
  }
}
