import { pointerClientHitUncovered } from '@/utils/pointer_client_hit.js';

/** Pointer id of the VR laser (distinct from the mouse's 1). */
export const VR_POINTER_ID = 41;

/** Which mouse button the laser presses. */
export type VrPointerButton = 0 | 2;

/** Modifier keys held with a laser event. */
export interface VrPointerModifiers {
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

/** No modifier keys. */
export const VR_POINTER_NO_MODIFIERS: Readonly<VrPointerModifiers> = { shiftKey: false, ctrlKey: false, altKey: false };

/**
 * Returns the buttons bit mask of a mouse button.
 *
 * @param button Button.
 * @returns Mask.
 */
function vrPointerButtonMask(button: VrPointerButton): number {
  return button === 0 ? 1 : 2;
}

/**
 * Sends a mouse-like pointer event to an element, the way a real mouse over
 * that spot would (bubbling, cancelable, with client coordinates), so the
 * editor's own pointer path (input bridge, shield, tools, widgets) handles it.
 *
 * @param target Element under the laser.
 * @param type Event type.
 * @param clientX Client X.
 * @param clientY Client Y.
 * @param pressed Button held during the event (null for none).
 * @param modifiers Modifier keys.
 * @returns The dispatched event.
 */
export function vrPointerDispatch(
  target: EventTarget,
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  clientX: number,
  clientY: number,
  pressed: VrPointerButton | null,
  modifiers: Readonly<VrPointerModifiers> = VR_POINTER_NO_MODIFIERS,
): MouseEvent {
  const button = pressed ?? 0;
  const held = type === 'pointerup' || pressed === null ? 0 : vrPointerButtonMask(pressed);
  const init: PointerEventInit = {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX,
    clientY,
    screenX: clientX,
    screenY: clientY,
    button: type === 'pointermove' ? -1 : button,
    buttons: held,
    pointerId: VR_POINTER_ID,
    pointerType: 'mouse',
    isPrimary: true,
    ...modifiers,
  };
  const event = vrPointerEventCreate(type, init);
  pointerClientHitUncovered(() => target.dispatchEvent(event));
  return event;
}

/**
 * Creates a PointerEvent (a MouseEvent carrying the pointer fields where the
 * environment has no PointerEvent).
 *
 * @param type Event type.
 * @param init Event fields.
 * @returns Event.
 */
function vrPointerEventCreate(type: string, init: PointerEventInit): MouseEvent {
  if (typeof PointerEvent === 'function') return new PointerEvent(type, init);
  const event = new MouseEvent(type, init);
  Object.defineProperty(event, 'pointerId', { value: init.pointerId });
  Object.defineProperty(event, 'pointerType', { value: init.pointerType });
  Object.defineProperty(event, 'isPrimary', { value: init.isPrimary });
  return event;
}
