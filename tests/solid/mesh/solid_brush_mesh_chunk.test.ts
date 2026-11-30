import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { SolidBrushMeshChunkBuilder } from '@/solid/mesh/solid_brush_mesh_chunk.js';
import type { SolidCompiledPolygon } from '@/solid/algorithm/compile/solid_compiled_polygon.js';
import { SurfaceCategory } from '@/solid/types/surface_category.js';
import { createDefaultFaceSurface } from '@/texture/uv_matrix/face_surface_description.js';

/**
 * Builds a unit square polygon in the y = 0 plane with a chosen triangle order.
 *
 * @param triangleCorners Triangle order, or undefined for a fan.
 * @returns Polygon.
 */
function square(triangleCorners?: number[]): SolidCompiledPolygon {
  return {
    vertices: [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(1, 0, 1),
      new THREE.Vector3(1, 0, 0),
    ],
    normal: new THREE.Vector3(0, 1, 0),
    surfaceIndex: 0,
    brushId: 'square',
    textureId: 'floor',
    category: SurfaceCategory.SelfAligned,
    ...(triangleCorners ? { triangleCorners } : {}),
  };
}

describe('Solid brush mesh chunk', () => {
  it('sizes its buffers by the triangles written, also for a polygon whose seam outline keeps none', () => {
    const builder = new SolidBrushMeshChunkBuilder();
    const chunk = builder.build([square([]), square()], () => createDefaultFaceSurface());
    expect(chunk.triangleCount).toBe(2);
    expect(chunk.vertexCount).toBe(6);
    expect(chunk.positions.length).toBe(18);
    expect(chunk.uvs.length).toBe(12);
  });
});
