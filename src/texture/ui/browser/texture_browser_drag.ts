import { dragSourceBind } from '@/ui/drag_source/drag_source_keeper.js';

/** Drag data type carrying the id of a texture dragged from the browser. */
export const TEXTURE_BROWSER_DRAG_TYPE = 'application/x-aiworlded-texture-id';

/**
 * Lets a browser tile be dragged onto faces in the viewports.
 *
 * @param tile Texture tile.
 * @param textureId Texture the tile shows.
 */
export function textureBrowserTileDragBind(tile: HTMLElement, textureId: string): void {
  dragSourceBind(tile, (transfer) => {
    transfer.setData(TEXTURE_BROWSER_DRAG_TYPE, textureId);
    transfer.effectAllowed = 'copy';
  });
}

/**
 * Tells whether a drag carries a browser texture.
 *
 * @param data Drag data, or null.
 * @returns True for texture drags.
 */
export function textureBrowserDragHas(data: DataTransfer | null): data is DataTransfer {
  return data !== null && Array.from(data.types).includes(TEXTURE_BROWSER_DRAG_TYPE);
}
