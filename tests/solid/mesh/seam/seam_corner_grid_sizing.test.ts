import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import type { SolidCompiledPolygon } from '@/solid/algorithm/compile/solid_compiled_polygon.js';
import { SeamCornerGrid } from '@/solid/mesh/seam/seam_corner_grid.js';
import { seamCornerGridCellSizeFor } from '@/solid/mesh/seam/seam_corner_grid_sizing.js';
import { SeamCornerSnapper } from '@/solid/mesh/seam/seam_corner_snapper.js';
import { SeamEdgeCornerCollector } from '@/solid/mesh/seam/seam_edge_corner_collector.js';
import { SEAM_CORNER_CELL_SIZE } from '@/solid/mesh/seam/seam_constants.js';

/**
 * Makes polygons that are triangles at random places.
 *
 * @param count Number of triangles.
 * @param extent Edge length of the cube the corners fall in.
 * @returns Polygons carrying only vertices.
 */
function randomTriangles(count: number, extent: number): SolidCompiledPolygon[] {
  let seed = 7;
  const random = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * extent;
  const polygons: SolidCompiledPolygon[] = [];
  for (let index = 0; index < count; index++) {
    const vertices = [0, 1, 2].map(() => new THREE.Vector3(random(), random(), random()));
    polygons.push({ vertices } as unknown as SolidCompiledPolygon);
  }
  return polygons;
}

describe('Seam corner grid cell size', () => {
  it('keeps the default cell for small models and sparse large ones', () => {
    expect(seamCornerGridCellSizeFor([randomTriangles(100, 5)])).toBe(SEAM_CORNER_CELL_SIZE);
    expect(seamCornerGridCellSizeFor([randomTriangles(20000, 4000)])).toBe(SEAM_CORNER_CELL_SIZE);
  });

  it('shrinks the cell for a dense model and not below the floor', () => {
    const size = seamCornerGridCellSizeFor([randomTriangles(20000, 6)]);
    expect(size).toBeLessThan(SEAM_CORNER_CELL_SIZE);
    expect(size).toBeGreaterThanOrEqual(SEAM_CORNER_CELL_SIZE / 64);
  });

  it('only changes size while empty', () => {
    const grid = new SeamCornerGrid();
    grid.setCellSize(0.125);
    expect(grid.getCellSize()).toBe(0.125);
    grid.addCorner(1, 2, 3, 0);
    expect(() => grid.setCellSize(0.25)).toThrow();
    grid.clear();
    grid.setCellSize(0.25);
    expect(grid.getCellSize()).toBe(0.25);
  });

  it('snaps corners and finds edge corners the same at every cell size', () => {
    const polygons = randomTriangles(400, 0.05);
    const corners = polygons.flatMap((polygon) => polygon.vertices);
    const edges: Array<[THREE.Vector3, THREE.Vector3]> = polygons.map((polygon) => [
      polygon.vertices[0]!,
      polygon.vertices[1]!,
    ]);
    const answers = [0.5, 0.0625, 0.01].map((size) => {
      const grid = new SeamCornerGrid();
      grid.setCellSize(size);
      corners.forEach((corner, owner) => grid.addCorner(corner.x, corner.y, corner.z, owner));
      const snapper = new SeamCornerSnapper(grid);
      const collector = new SeamEdgeCornerCollector(grid);
      return {
        snapped: corners.map((corner) => snapper.snap(corner).toArray()),
        inserted: edges.map(([start, end]) => collector.collect(start, end, []).map((corner) => corner.toArray())),
      };
    });
    expect(answers[1]).toEqual(answers[0]);
    expect(answers[2]).toEqual(answers[0]);
    expect(answers[0]!.inserted.some((list) => list.length > 0)).toBe(true);
  });
});
