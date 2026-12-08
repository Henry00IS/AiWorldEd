import { isClientPointInsideElementBounds } from '@/utils/pointer_client_hit.js';

/** Actions the active busy tool exposes on its own options-bar buttons. */
export type BusyToolOptionAction = 'clip_flip' | 'clip_commit' | 'clip_split';

/** Options-bar buttons owned by a busy tool, mapped to the action they run. */
const ownedControls = new Map<HTMLElement, BusyToolOptionAction>();

/**
 * Marks an options-bar button as owned by a busy tool. While that tool is busy
 * and the exclusive shield covers the button, a press on it is delivered to the
 * tool as this action instead of reaching the viewport.
 *
 * @param element Options-bar button.
 * @param action Action the owning tool runs for the button.
 */
export function registerBusyToolOptionControl(element: HTMLElement, action: BusyToolOptionAction): void {
  ownedControls.set(element, action);
}

/**
 * Removes a busy-tool option button from the registry.
 *
 * @param element Previously registered button.
 */
export function unregisterBusyToolOptionControl(element: HTMLElement): void {
  ownedControls.delete(element);
}

/**
 * Finds the owned option button under a client point in one document.
 *
 * @param clientX Pointer client X.
 * @param clientY Pointer client Y.
 * @param ownerDocument Document that owns the pointer coordinates.
 * @returns Button and its action, or null.
 */
export function findBusyToolOptionControlAtClientPoint(
  clientX: number,
  clientY: number,
  ownerDocument: Document,
): { element: HTMLElement; action: BusyToolOptionAction } | null {
  for (const [element, action] of ownedControls) {
    if (element.ownerDocument !== ownerDocument || !element.isConnected) {
      continue;
    }
    if (!isRendered(element) || !isClientPointInsideElementBounds(clientX, clientY, element)) {
      continue;
    }
    return { element, action };
  }
  return null;
}

/**
 * Returns whether an element is rendered with a non-empty box.
 *
 * @param element Element to test.
 * @returns True when visible.
 */
function isRendered(element: HTMLElement): boolean {
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return false;
  }
  const view = element.ownerDocument.defaultView;
  if (!view) {
    return true;
  }
  const style = view.getComputedStyle(element);
  return style.display !== 'none' && style.visibility !== 'hidden';
}

/** One owned option button press that started on the exclusive shield. */
interface OwnedOptionPress {
  element: HTMLElement;
  action: BusyToolOptionAction;
}

/**
 * Tracks a left press on the exclusive shield that landed on an option button
 * owned by the active busy tool, and hands the action to that tool on release.
 */
export class EditorBusyToolOptionPress {
  private press: OwnedOptionPress | null;

  /** Creates an idle tracker. */
  constructor() {
    this.press = null;
  }

  /**
   * Starts tracking when a left shield pointerdown lands on an owned option
   * button while the active receiver is busy.
   *
   * @param event Shield pointerdown event.
   * @param ownerDocument Document that owns the shield.
   * @param activeReceiverBusy Whether the active event receiver is busy.
   * @returns True when the press belongs to an owned option button and must not
   *   reach the viewport.
   */
  beginPress(event: PointerEvent, ownerDocument: Document | null, activeReceiverBusy: boolean): boolean {
    this.press = null;
    if (event.button !== 0 || !ownerDocument || !activeReceiverBusy) {
      return false;
    }
    const control = findBusyToolOptionControlAtClientPoint(event.clientX, event.clientY, ownerDocument);
    if (!control) {
      return false;
    }
    this.press = control;
    return true;
  }

  /**
   * Completes a tracked press on shield pointerup and delivers its action.
   *
   * @param event Shield pointerup event.
   * @param deliver Receives the action of the pressed button.
   * @returns True when the release belonged to an owned option press.
   */
  endPress(event: PointerEvent, deliver: (action: BusyToolOptionAction) => void): boolean {
    const press = this.press;
    this.press = null;
    if (!press) {
      return false;
    }
    if (event.button !== 0 || !press.element.isConnected) {
      return true;
    }
    if (!isClientPointInsideElementBounds(event.clientX, event.clientY, press.element)) {
      return true;
    }
    if (press.element instanceof HTMLButtonElement && press.element.disabled) {
      return true;
    }
    deliver(press.action);
    return true;
  }
}

/** Clears all registered owned option buttons (tests only). */
export function resetBusyToolOptionControlsForTests(): void {
  ownedControls.clear();
}
