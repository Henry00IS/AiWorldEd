import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  dragSourceBegin,
  dragSourceBind,
  dragSourceEnd,
  dragSourceHolds,
  dragSourceRemove,
} from '@/ui/drag_source/drag_source_keeper.js';

/**
 * Dispatches a drag event with a fake transfer.
 *
 * @param target Event target.
 * @param type Event type.
 * @returns The event.
 */
function dragEvent(target: EventTarget, type: string): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const data = new Map<string, string>();
  Object.defineProperty(event, 'dataTransfer', {
    value: { setData: (key: string, value: string) => data.set(key, value), effectAllowed: 'none', data },
  });
  target.dispatchEvent(event);
  return event;
}

/**
 * Makes a draggable tile in a grid.
 *
 * @param fill Drag data filler.
 * @returns The grid and the tile.
 */
function tileCreate(fill: (transfer: DataTransfer) => void = () => undefined): {
  grid: HTMLElement;
  tile: HTMLElement;
} {
  const grid = document.createElement('div');
  const tile = document.createElement('div');
  grid.appendChild(tile);
  document.body.appendChild(grid);
  dragSourceBind(tile, fill);
  return { grid, tile };
}

describe('drag source keeper', () => {
  afterEach(() => {
    dragSourceEnd();
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it('makes the element draggable and fills the transfer on dragstart', () => {
    const { tile } = tileCreate((transfer) => transfer.setData('x', 'y'));
    expect(tile.draggable).toBe(true);
    const event = dragEvent(tile, 'dragstart');
    expect((event as unknown as { dataTransfer: { data: Map<string, string> } }).dataTransfer.data.get('x')).toBe('y');
    expect(event.defaultPrevented).toBe(false);
    expect(dragSourceHolds(tile)).toBe(true);
  });

  it('removes a tile at once when no drag runs', () => {
    const { grid, tile } = tileCreate();
    dragSourceRemove(tile);
    expect(grid.contains(tile)).toBe(false);
    expect(tile.isConnected).toBe(false);
  });

  it('keeps the tile of a running drag in the document, out of the grid, until dragend', () => {
    const { grid, tile } = tileCreate();
    dragEvent(tile, 'dragstart');
    dragSourceRemove(tile);
    expect(tile.isConnected).toBe(true);
    expect(grid.contains(tile)).toBe(false);
    // The parked tile still reports dragend to the page.
    const ended = vi.fn();
    document.addEventListener('dragend', ended);
    dragEvent(tile, 'dragend');
    document.removeEventListener('dragend', ended);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(tile.isConnected).toBe(false);
    expect(document.querySelector('[data-drag-source-parking]')).toBeNull();
    expect(dragSourceHolds(tile)).toBe(false);
  });

  it('removes the parked tile after a drop even when dragend never comes', () => {
    vi.useFakeTimers();
    const { tile } = tileCreate();
    dragEvent(tile, 'dragstart');
    dragSourceRemove(tile);
    dragEvent(document.body, 'drop');
    expect(tile.isConnected).toBe(true);
    vi.runAllTimers();
    vi.useRealTimers();
    expect(tile.isConnected).toBe(false);
  });

  it('lets a new pointer press or key press end a drag that never reported its end', () => {
    for (const type of ['pointerdown', 'keydown']) {
      const { tile } = tileCreate();
      dragEvent(tile, 'dragstart');
      dragSourceRemove(tile);
      dragEvent(document.body, type);
      expect(tile.isConnected).toBe(false);
      expect(dragSourceHolds(tile)).toBe(false);
    }
  });

  it('ends a stale drag when a new one begins', () => {
    const first = tileCreate();
    const second = tileCreate();
    dragEvent(first.tile, 'dragstart');
    dragSourceRemove(first.tile);
    dragEvent(second.tile, 'dragstart');
    expect(first.tile.isConnected).toBe(false);
    expect(dragSourceHolds(second.tile)).toBe(true);
    expect(dragSourceHolds(first.tile)).toBe(false);
  });

  it('keeps a source that sits inside a removed container', () => {
    const { grid, tile } = tileCreate();
    dragEvent(tile, 'dragstart');
    dragSourceRemove(grid);
    expect(grid.isConnected).toBe(false);
    expect(tile.isConnected).toBe(true);
  });

  it('cancels the drag and keeps no state when filling the transfer throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { tile } = tileCreate(() => {
      throw new Error('boom');
    });
    const event = dragEvent(tile, 'dragstart');
    expect(event.defaultPrevented).toBe(true);
    expect(dragSourceHolds(tile)).toBe(false);
  });

  it('stops listening after the drag ends', () => {
    const { tile } = tileCreate();
    const add = vi.spyOn(document, 'removeEventListener');
    dragSourceBegin(tile);
    dragSourceEnd();
    expect(add).toHaveBeenCalled();
    dragSourceRemove(tile);
    expect(tile.isConnected).toBe(false);
  });
});
