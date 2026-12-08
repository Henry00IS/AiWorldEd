import { FloatingPanelStack } from '@/ui/floating_panel/panel_floating_stack.js';
import { isClientPointInsideElementBounds } from '@/utils/pointer_client_hit.js';

/** Selector for overlay controls that activate on a click. */
const CLICKABLE_SELECTOR = 'button, a[href], input, select, textarea, [role="button"], [role="menuitem"]';

/**
 * Finds the registered overlay surface (tool chrome such as the options bar or
 * tool rail, an open menu, or a floating window) under a client point. The
 * exclusive shield covers these surfaces, so the shield's own pointer handlers
 * use this to hand presses back to the overlay instead of the busy tool.
 *
 * @param clientX Pointer client X in the shield document.
 * @param clientY Pointer client Y in the shield document.
 * @param ownerDocument Document that owns the shield.
 * @returns Overlay surface under the point, or null.
 */
export function findOverlaySurfaceAtClientPoint(
  clientX: number,
  clientY: number,
  ownerDocument: Document,
): HTMLElement | null {
  let best: HTMLElement | null = null;
  let bestArea = Number.POSITIVE_INFINITY;
  for (const surface of FloatingPanelStack.getOverlaySurfaces()) {
    if (surface.ownerDocument !== ownerDocument || !surface.isConnected) {
      continue;
    }
    if (!isOverlaySurfaceVisible(surface)) {
      continue;
    }
    if (!isClientPointInsideElementBounds(clientX, clientY, surface)) {
      continue;
    }
    const rect = surface.getBoundingClientRect();
    const area = rect.width * rect.height;
    if (area < bestArea) {
      best = surface;
      bestArea = area;
    }
  }
  return best;
}

/**
 * Finds the clickable control inside an overlay surface at a client point.
 *
 * @param surface Overlay surface that contains the point.
 * @param clientX Pointer client X.
 * @param clientY Pointer client Y.
 * @returns Clickable element, or null when the point is on the surface itself.
 */
export function findClickableInOverlaySurface(
  surface: HTMLElement,
  clientX: number,
  clientY: number,
): HTMLElement | null {
  const candidates = surface.querySelectorAll<HTMLElement>(CLICKABLE_SELECTOR);
  for (const candidate of candidates) {
    if (isClientPointInsideElementBounds(clientX, clientY, candidate) && isOverlaySurfaceVisible(candidate)) {
      return candidate;
    }
  }
  return null;
}

/**
 * Returns whether an element is rendered (not display:none / visibility:hidden
 * and has a non-empty box).
 *
 * @param element Element to test.
 * @returns True when visible.
 */
function isOverlaySurfaceVisible(element: HTMLElement): boolean {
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

/**
 * Tracks a left press that started on an overlay surface above the exclusive
 * shield and activates the pressed control on release, like a normal click.
 */
export class EditorExclusiveShieldOverlayClick {
  private pressedControl: HTMLElement | null;
  private pressActive: boolean;

  /** Creates an idle overlay click tracker. */
  constructor() {
    this.pressedControl = null;
    this.pressActive = false;
  }

  /**
   * Starts an overlay press when a left shield pointerdown lands on a
   * registered overlay surface.
   *
   * @param event Shield pointerdown event.
   * @param ownerDocument Document that owns the shield.
   * @returns True when the press belongs to an overlay and must not reach the
   *   busy tool.
   */
  beginPress(event: PointerEvent, ownerDocument: Document | null): boolean {
    this.reset();
    if (event.button !== 0 || !ownerDocument) {
      return false;
    }
    const surface = findOverlaySurfaceAtClientPoint(event.clientX, event.clientY, ownerDocument);
    if (!surface) {
      return false;
    }
    this.pressActive = true;
    this.pressedControl = findClickableInOverlaySurface(surface, event.clientX, event.clientY);
    return true;
  }

  /**
   * Completes an overlay press on shield pointerup. Activates the pressed
   * control when the release is still over it.
   *
   * @param event Shield pointerup event.
   * @returns True when the release belonged to an overlay press.
   */
  endPress(event: PointerEvent): boolean {
    if (!this.pressActive) {
      return false;
    }
    const control = this.pressedControl;
    this.reset();
    if (event.button !== 0 || !control || !control.isConnected) {
      return true;
    }
    if (!isClientPointInsideElementBounds(event.clientX, event.clientY, control)) {
      return true;
    }
    control.click();
    return true;
  }

  /** Clears the tracked overlay press. */
  reset(): void {
    this.pressedControl = null;
    this.pressActive = false;
  }
}
