import type { SolidCompiledPolygon } from '@/solid/algorithm/compile/solid_compiled_polygon.js';
import { seamCellKey } from './seam_corner_grid.js';
import { SEAM_CORNER_CELL_ORIGIN, SEAM_CORNER_CELL_SIZE } from './seam_constants.js';

/** Fewest corners for which the grid cell size is worth tuning. */
const SEAM_GRID_TUNE_MINIMUM_CORNERS = 8192;

/** Most corners per occupied cell the grid aims for. */
const SEAM_GRID_TARGET_CORNERS_PER_CELL = 16;

/** Smallest cell the tuning goes down to, in model units. */
const SEAM_GRID_MINIMUM_CELL_SIZE = SEAM_CORNER_CELL_SIZE / 64;

/**
 * Picks the corner grid cell size for a whole model. The default cell is sized
 * for editor geometry on round coordinates; a dense model packs hundreds of
 * corners into one cell, so every snap and edge query scans them all. The cell
 * is halved until the corners average at most a few per occupied cell. The size
 * never changes what a query finds, only how many entries it scans.
 *
 * @param polygonLists Output polygons of every brush about to be filed.
 * @returns Cell edge length for the grid.
 */
export function seamCornerGridCellSizeFor(polygonLists: Iterable<readonly SolidCompiledPolygon[]>): number {
  let corners = 0;
  for (const polygons of polygonLists) for (const polygon of polygons) corners += polygon.vertices.length;
  if (corners < SEAM_GRID_TUNE_MINIMUM_CORNERS) return SEAM_CORNER_CELL_SIZE;
  let size = SEAM_CORNER_CELL_SIZE;
  while (size > SEAM_GRID_MINIMUM_CELL_SIZE) {
    const occupied = seamOccupiedCellCount(polygonLists, size);
    if (corners / occupied <= SEAM_GRID_TARGET_CORNERS_PER_CELL) break;
    size /= 2;
  }
  return size;
}

/**
 * Counts the cells holding at least one corner at a given cell size.
 *
 * @param polygonLists Output polygons.
 * @param size Cell edge length.
 * @returns Number of occupied cells (hash collisions count as one cell).
 */
function seamOccupiedCellCount(polygonLists: Iterable<readonly SolidCompiledPolygon[]>, size: number): number {
  const cells = new Set<number>();
  for (const polygons of polygonLists) {
    for (const polygon of polygons) {
      for (const vertex of polygon.vertices) {
        cells.add(
          seamCellKey(
            Math.floor((vertex.x - SEAM_CORNER_CELL_ORIGIN) / size),
            Math.floor((vertex.y - SEAM_CORNER_CELL_ORIGIN) / size),
            Math.floor((vertex.z - SEAM_CORNER_CELL_ORIGIN) / size),
          ),
        );
      }
    }
  }
  return Math.max(1, cells.size);
}
