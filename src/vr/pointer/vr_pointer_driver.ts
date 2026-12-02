import * as THREE from 'three';
import { vrPointerDispatch, type VrPointerButton, type VrPointerModifiers } from './vr_pointer_events.js';
import {
  vrPointerProject,
  vrPointerRectCenter,
  type VrPointerClientPoint,
  type VrPointerRect,
} from './vr_pointer_projector.js';

/** Field of view of the laser camera (degrees); narrow enough for precise drags. */
export const VR_POINTER_CAMERA_FOV = 70;

/**
 * Cursor travel (CSS pixels) a press may always wobble before it counts as a
 * drag.
 */
export const VR_POINTER_CLICK_SLOP_PIXELS = 6;

/**
 * Laser turn (degrees) a press may wobble before it counts as a drag. Pulling a
 * trigger tips a controller a degree or two; a desktop viewport turns that into
 * many pixels, and the editor would see a tiny drag (a box select of nothing)
 * instead of a click.
 */
export const VR_POINTER_CLICK_SLOP_DEGREES = 2;

/**
 * Returns the cursor travel (CSS pixels) a press may wobble on a viewport of a
 * given height before it counts as a drag.
 *
 * @param height Viewport height (CSS pixels).
 * @param fov Vertical field of view (degrees).
 * @returns Pixels.
 */
export function vrPointerClickSlopPixels(height: number, fov: number = VR_POINTER_CAMERA_FOV): number {
  const focal = height / 2 / Math.tan(THREE.MathUtils.degToRad(fov) / 2);
  const angular = focal * Math.tan(THREE.MathUtils.degToRad(VR_POINTER_CLICK_SLOP_DEGREES));
  return Math.max(VR_POINTER_CLICK_SLOP_PIXELS, angular);
}

/** Distance a press without a hit drags at (meters). */
export const VR_POINTER_DEFAULT_DISTANCE = 3;

/** Aim changes below these send no hover move. */
const VR_POINTER_STILL_METERS_SQUARED = 0.0003 * 0.0003;
const VR_POINTER_STILL_DOT = Math.cos(0.0003);

/** How often the viewport rectangle is read again (seconds). */
const VR_POINTER_RECT_REFRESH_SECONDS = 0.5;

/** The editor viewport the laser drives. */
export interface VrPointerSurface {
  /**
   * Returns the viewport's content element (the pointer target).
   *
   * @returns Element, or null.
   */
  element(): HTMLElement | null;
  /**
   * Returns the editor's mounted exclusive mouse shield (it takes the pointer
   * during drags), or null.
   *
   * @returns Element, or null.
   */
  shield(): HTMLElement | null;
  /**
   * Returns the viewport camera.
   *
   * @returns Camera.
   */
  camera(): THREE.PerspectiveCamera;
  /**
   * Places the viewport camera.
   *
   * @param position World position.
   * @param quaternion Orientation.
   * @param fov Vertical field of view in degrees.
   */
  place(position: THREE.Vector3, quaternion: THREE.Quaternion, fov: number): void;
  /**
   * Runs a pointer event dispatch later (right after the headset frame, so a
   * click's editor work such as a CSG commit never runs inside the frame);
   * without it events are dispatched at once.
   *
   * @param run Dispatch.
   */
  defer?: (run: () => void) => void;
}

/**
 * Drives the editor's viewport like a mouse from a 3D laser. While hovering,
 * the viewport camera sits on the hand looking down the laser, so the screen
 * center is exactly what the laser points at, and a mouse move there gives
 * every tool and widget its normal hover. A press freezes that camera and moves
 * the cursor to where the laser point (at the press distance) projects, so
 * gizmo, bounds and selection drags work through their usual screen-space code.
 * The editor sees nothing but mouse events.
 */
export class VrPointerDriver {
  private isPressed = false;
  private button: VrPointerButton = 0;
  private pressDistance = VR_POINTER_DEFAULT_DISTANCE;
  private isDragging = false;
  private rect: VrPointerRect = { left: 0, top: 0, width: 0, height: 0 };
  private rectReadAt = Number.NEGATIVE_INFINITY;
  private readonly client: VrPointerClientPoint = { x: 0, y: 0 };
  private readonly pressClient: VrPointerClientPoint = { x: 0, y: 0 };
  private readonly lastClient: VrPointerClientPoint = { x: Number.NaN, y: Number.NaN };
  private readonly lookMatrix = new THREE.Matrix4();
  private readonly quaternion = new THREE.Quaternion();
  private readonly target = new THREE.Vector3();
  private readonly scratch = new THREE.Vector3();
  private readonly hoverOrigin = new THREE.Vector3(Number.NaN, 0, 0);
  private readonly hoverDirection = new THREE.Vector3();

  /**
   * Creates a driver.
   *
   * @param surface Viewport surface.
   */
  constructor(private readonly surface: VrPointerSurface) {}

  /**
   * Runs one frame of the laser.
   *
   * @param origin Laser origin.
   * @param direction Laser unit direction.
   * @param pressed Button held this frame (null for none).
   * @param hitDistance Distance to what the laser hits (null for nothing).
   * @param seconds Time in seconds.
   * @param modifiers Modifier keys.
   * @returns True when the viewport camera was placed.
   */
  update(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    pressed: VrPointerButton | null,
    hitDistance: number | null,
    seconds: number,
    modifiers?: VrPointerModifiers,
  ): boolean {
    if (!this.rectRead(seconds)) return false;
    if (this.isPressed && pressed === null) return this.release(modifiers);
    if (!this.isPressed) this.hover(origin, direction, modifiers);
    if (!this.isPressed && pressed !== null) this.down(pressed, hitDistance, modifiers);
    else if (this.isPressed) this.drag(origin, direction, modifiers);
    return true;
  }

  /**
   * Clicks once where the laser points (a press and release at the screen
   * center), then runs a callback after the click's events reached the editor.
   *
   * @param origin Laser origin.
   * @param direction Laser unit direction.
   * @param hitDistance Hit distance, or null.
   * @param seconds Time in seconds.
   * @param after Runs after the click.
   * @param modifiers Modifier keys.
   * @returns False when the viewport has no size (nothing was clicked).
   */
  click(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    hitDistance: number | null,
    seconds: number,
    after: () => void,
    modifiers?: VrPointerModifiers,
  ): boolean {
    if (this.isPressed || !this.rectRead(seconds)) return false;
    this.hoverOrigin.x = Number.NaN;
    this.hover(origin, direction, modifiers);
    this.down(0, hitDistance, modifiers);
    this.up(modifiers);
    this.later(after);
    return true;
  }

  /**
   * Runs work after the events sent so far (in the same deferred queue).
   *
   * @param run Work.
   */
  later(run: () => void): void {
    const defer = this.surface.defer;
    if (defer) defer(run);
    else run();
  }

  /**
   * Releases the button and leaves the camera where the press froze it for this
   * frame: the release reaches the editor after the frame, and the editor picks
   * what a click selects with the camera as it is then. Moving the camera to
   * the hand's new aim in the same frame made a release after the slightest
   * wobble pick past the object, so the click selected nothing.
   *
   * @param modifiers Modifier keys.
   * @returns True (the camera stays placed by the laser).
   */
  private release(modifiers?: VrPointerModifiers): boolean {
    this.up(modifiers);
    return true;
  }

  /**
   * Lets go of a held button (the hand was taken or the session ends).
   *
   * @param modifiers Modifier keys.
   */
  cancel(modifiers?: VrPointerModifiers): void {
    if (this.isPressed) this.up(modifiers);
  }

  /**
   * Tells whether a button is held.
   *
   * @returns True while pressed.
   */
  getIsPressed(): boolean {
    return this.isPressed;
  }

  /**
   * Returns the held (or last) button.
   *
   * @returns Button.
   */
  getButton(): VrPointerButton {
    return this.button;
  }

  /**
   * Returns the distance a press drags at.
   *
   * @returns Meters.
   */
  getPressDistance(): number {
    return this.pressDistance;
  }

  /**
   * Reads the viewport rectangle now and then.
   *
   * @param seconds Time.
   * @returns False when the viewport has no size.
   */
  private rectRead(seconds: number): boolean {
    if (seconds - this.rectReadAt >= VR_POINTER_RECT_REFRESH_SECONDS || this.rect.width <= 0) {
      const element = this.surface.element();
      if (!element) return false;
      const rect = element.getBoundingClientRect();
      this.rect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
      this.rectReadAt = seconds;
    }
    return this.rect.width > 0 && this.rect.height > 0;
  }

  /**
   * Puts the camera on the laser and hovers the screen center.
   *
   * @param origin Laser origin.
   * @param direction Laser direction.
   * @param modifiers Modifier keys.
   */
  private hover(origin: THREE.Vector3, direction: THREE.Vector3, modifiers?: VrPointerModifiers): void {
    if (this.isAimUnchanged(origin, direction)) return;
    this.hoverOrigin.copy(origin);
    this.hoverDirection.copy(direction);
    this.target.copy(origin).add(direction);
    this.lookMatrix.lookAt(origin, this.target, THREE.Object3D.DEFAULT_UP);
    this.quaternion.setFromRotationMatrix(this.lookMatrix);
    this.surface.place(origin, this.quaternion, VR_POINTER_CAMERA_FOV);
    vrPointerRectCenter(this.rect, this.client);
    this.send('pointermove', null, modifiers);
  }

  /**
   * Tells whether the aim is where the last hover put the camera (a still hand
   * sends no moves).
   *
   * @param origin Laser origin.
   * @param direction Laser direction.
   * @returns True when unchanged.
   */
  private isAimUnchanged(origin: THREE.Vector3, direction: THREE.Vector3): boolean {
    return (
      this.hoverOrigin.distanceToSquared(origin) < VR_POINTER_STILL_METERS_SQUARED &&
      this.hoverDirection.dot(direction) > VR_POINTER_STILL_DOT
    );
  }

  /**
   * Presses at the screen center and freezes the camera.
   *
   * @param button Button.
   * @param hitDistance Hit distance, or null.
   * @param modifiers Modifier keys.
   */
  private down(button: VrPointerButton, hitDistance: number | null, modifiers?: VrPointerModifiers): void {
    this.isPressed = true;
    this.isDragging = false;
    this.button = button;
    this.pressDistance = hitDistance ?? VR_POINTER_DEFAULT_DISTANCE;
    this.pressClient.x = this.client.x;
    this.pressClient.y = this.client.y;
    this.lastClient.x = Number.NaN;
    this.send('pointerdown', button, modifiers);
  }

  /**
   * Moves the cursor to where the laser point projects in the frozen camera.
   *
   * @param origin Laser origin.
   * @param direction Laser direction.
   * @param modifiers Modifier keys.
   */
  private drag(origin: THREE.Vector3, direction: THREE.Vector3, modifiers?: VrPointerModifiers): void {
    this.target.copy(origin).addScaledVector(direction, this.pressDistance);
    if (!vrPointerProject(this.surface.camera(), this.rect, this.target, this.scratch, this.client)) return;
    const wobble = Math.hypot(this.client.x - this.pressClient.x, this.client.y - this.pressClient.y);
    if (!this.isDragging && wobble < vrPointerClickSlopPixels(this.rect.height)) return;
    this.isDragging = true;
    this.send('pointermove', this.button, modifiers);
  }

  /**
   * Releases the button at the last cursor position.
   *
   * @param modifiers Modifier keys.
   */
  private up(modifiers?: VrPointerModifiers): void {
    if (!this.isDragging) {
      this.client.x = this.pressClient.x;
      this.client.y = this.pressClient.y;
    }
    this.isPressed = false;
    this.isDragging = false;
    this.hoverOrigin.x = Number.NaN;
    this.send('pointerup', this.button, modifiers, true);
  }

  /**
   * Sends one pointer event at the current client point to the shield (while
   * mounted) or the content element, now or right after the headset frame.
   * Moves to the point the last event went to are skipped.
   *
   * @param type Event type.
   * @param pressed Held button, or null for a hover move.
   * @param modifiers Modifier keys (copied when deferred).
   * @param force Sends even when the point did not change.
   */
  private send(
    type: 'pointerdown' | 'pointermove' | 'pointerup',
    pressed: VrPointerButton | null,
    modifiers?: VrPointerModifiers,
    force = false,
  ): void {
    const isMove = type === 'pointermove' && !force;
    const still = this.client.x === this.lastClient.x && this.client.y === this.lastClient.y;
    if (isMove && still && pressed !== null) return;
    const { x, y } = this.client;
    this.lastClient.x = x;
    this.lastClient.y = y;
    const defer = this.surface.defer;
    if (!defer) return this.dispatch(type, x, y, pressed, modifiers);
    const held = modifiers ? { ...modifiers } : undefined;
    defer(() => this.dispatch(type, x, y, pressed, held));
  }

  /**
   * Dispatches one pointer event to the shield or the content element.
   *
   * @param type Event type.
   * @param x Client X.
   * @param y Client Y.
   * @param pressed Held button, or null.
   * @param modifiers Modifier keys.
   */
  private dispatch(
    type: 'pointerdown' | 'pointermove' | 'pointerup',
    x: number,
    y: number,
    pressed: VrPointerButton | null,
    modifiers?: VrPointerModifiers,
  ): void {
    const target = this.surface.shield() ?? this.surface.element();
    if (target) vrPointerDispatch(target, type, x, y, pressed, modifiers);
  }
}
