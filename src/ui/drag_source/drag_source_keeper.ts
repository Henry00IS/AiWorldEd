/**
 * Keeps the element a native drag started from alive until the drag is over.
 *
 * A browser (and the operating system behind it) runs a drag as a session that
 * only ends when the source element reports `dragend`. When the source is taken
 * out of the document while the drag runs, that report never reaches the page
 * (or the session is left half-closed in the webview): the pointer then shows
 * the forbidden cursor, sometimes even after the page reloaded. Virtual grids
 * remove tiles whenever the list is rebuilt or scrolled, which is exactly that
 * case, so they remove tiles through dragSourceRemove: the tile of a running
 * drag is only parked out of sight and removed when the drag ends.
 */

/** Events that tell that no drag runs any more, besides `dragend` of the source. */
const DRAG_SOURCE_END_EVENTS = ['dragend', 'pointerdown', 'keydown'] as const;

/** The running drag: its source and where it is parked, if it was removed. */
interface DragSourceSession {
  source: HTMLElement;
  document: Document;
  parking: HTMLElement | null;
  end: (event: Event) => void;
}

/** The drag that runs now, or null. */
let dragSourceSession: DragSourceSession | null = null;

/**
 * Makes an element draggable. Its data is filled in by the caller; the drag is
 * cancelled (instead of left half-made) when that throws.
 *
 * @param source Element to drag.
 * @param fill Puts the drag data into the transfer.
 */
export function dragSourceBind(source: HTMLElement, fill: (transfer: DataTransfer) => void): void {
  source.draggable = true;
  source.addEventListener('dragstart', (event) => {
    if (event.dataTransfer === null) return;
    try {
      fill(event.dataTransfer);
      dragSourceBegin(source);
    } catch (error) {
      event.preventDefault();
      dragSourceEnd();
      console.error('Drag could not start', error);
    }
  });
}

/**
 * Starts tracking a drag. A drag still tracked (one whose end was never seen)
 * is ended first, so nothing stale survives into the new one.
 *
 * @param source Element the drag started from.
 */
export function dragSourceBegin(source: HTMLElement): void {
  dragSourceEnd();
  const end = (event: Event): void => {
    // A drop is followed by `dragend` on the source; give it the chance to arrive first.
    if (event.type === 'drop') setTimeout(dragSourceEnd, 0);
    else dragSourceEnd();
  };
  const doc = source.ownerDocument;
  dragSourceSession = { source, document: doc, parking: null, end };
  for (const type of DRAG_SOURCE_END_EVENTS) doc.addEventListener(type, end, true);
  doc.addEventListener('drop', end, true);
  source.addEventListener('dragend', end);
}

/**
 * Tells whether a drag started from an element (or from inside it) is running.
 *
 * @param element Element to test.
 * @returns True while the drag runs.
 */
export function dragSourceHolds(element: Element): boolean {
  return dragSourceSession !== null && element.contains(dragSourceSession.source);
}

/** Ends the tracked drag, if any, and removes its source when it was parked. */
export function dragSourceEnd(): void {
  const session = dragSourceSession;
  if (session === null) return;
  dragSourceSession = null;
  for (const type of DRAG_SOURCE_END_EVENTS) session.document.removeEventListener(type, session.end, true);
  session.document.removeEventListener('drop', session.end, true);
  session.source.removeEventListener('dragend', session.end);
  if (session.parking === null) return;
  session.source.remove();
  session.parking.remove();
}

/**
 * Moves the source of the running drag out of sight when it is, or sits inside,
 * an element about to be removed or emptied. It stays in the document so the
 * drag can finish normally.
 *
 * @param container Element about to be removed or emptied.
 */
export function dragSourceRescue(container: Element): void {
  const session = dragSourceSession;
  if (session === null || !container.contains(session.source)) return;
  if (session.parking === null) {
    const parking = session.document.createElement('div');
    parking.setAttribute('aria-hidden', 'true');
    parking.dataset['dragSourceParking'] = 'true';
    parking.style.cssText =
      'position:fixed;left:-10000px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
    session.document.body.appendChild(parking);
    session.parking = parking;
  }
  session.parking.appendChild(session.source);
}

/**
 * Removes an element from the document, except the source of a running drag,
 * which is parked until the drag ends (see dragSourceRescue).
 *
 * @param element Element to remove.
 */
export function dragSourceRemove(element: HTMLElement): void {
  dragSourceRescue(element);
  if (!dragSourceHolds(element)) element.remove();
}
