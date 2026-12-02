import * as THREE from 'three';
import { CsgPolygon } from './csg_polygon.js';
import { csgPolygonFanTriangulate } from './csg_polygon_fan.js';
import { createContentMaterial } from '@/materials/factory_content_material.js';
import {
  FaceTextureMapEntry,
  FaceTextureMapping,
  cloneFaceTextureMapping,
  createDefaultFaceTextureMapping,
} from '@/texture/uv/face_texture_mapping.js';
import { setFaceTextureMaps } from '@/texture/uv/face_texture_storage.js';
import { getFaceTextureMapsLive } from '@/texture/uv/face_texture_storage.js';
import {
  rebakeStoredFaceTextureMaps,
  splitMeshIntoCoplanarRegions,
  countTriangles,
} from '@/texture/uv/planar_uv_projector.js';
import { rebuildSurfaceMaterials } from '@/texture/material/builder_surface_material.js';
import { getStateTexturePaint } from '@/texture/paint/state_texture_paint.js';
import { DEFAULT_CHECKER_TEXTURE_ID } from '@/texture/library/texture_id.js';
import { readContentMeshTextureId } from '@/texture/uv/content_mesh_texture.js';

/**
 * Converts between Three.js meshes and CSG polygon soups. Carries per-polygon
 * surface texture mappings through rebuilds.
 */
export class BuilderCsgMesh {
  /**
   * Extracts world-space triangles from a mesh as CSG polygons.
   *
   * @param mesh The source mesh.
   * @returns An array of triangular polygons with surface mappings.
   */
  meshToPolygons(mesh: THREE.Mesh): CsgPolygon[] {
    const position = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.getIndex();
    const triangleMappings = this.buildTriangleMappingTable(mesh);
    const polygons: CsgPolygon[] = [];
    if (index) {
      this.extractIndexedTriangles(position, index, mesh.matrixWorld, polygons, triangleMappings);
    } else {
      this.extractNonIndexedTriangles(position, mesh.matrixWorld, polygons, triangleMappings);
    }
    return polygons;
  }

  /**
   * Builds a mesh from a polygon soup using the provided material color.
   * Restores face texture maps from polygon surface bindings.
   *
   * @param polygons The CSG polygons to convert.
   * @param color The material color hex value.
   * @param name The mesh name.
   * @returns A new mesh centered at the origin of its geometry bounds.
   */
  polygonsToMesh(polygons: CsgPolygon[], color: number, name: string): THREE.Mesh {
    const triangles = csgPolygonFanTriangulate(polygons);
    const mappings = this.surfaceMappingsOfTriangles(polygons, triangles.triangleSourcePolygon);
    return this.trianglesToMesh(triangles.positions, mappings, color, name);
  }

  /**
   * Builds a mesh from triangle corners and their surface mappings.
   *
   * @param positions Xyz of every triangle corner, nine values per triangle.
   * @param triangleMappings Surface mapping of each triangle.
   * @param color The material color hex value.
   * @param name The mesh name.
   * @param normals Corner normals already computed, or null to compute them.
   * @returns A new mesh centered at the origin of its geometry bounds.
   */
  trianglesToMesh(
    positions: Float32Array,
    triangleMappings: FaceTextureMapping[],
    color: number,
    name: string,
    normals: Float32Array | null = null,
  ): THREE.Mesh {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    if (normals !== null) geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    else geometry.computeVertexNormals();
    const material = createContentMaterial(color, {
      flatShading: true,
      side: THREE.FrontSide,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    this.bakeGeometryCenterIntoPosition(mesh);
    this.applyTriangleMappingsToMesh(mesh, triangleMappings);
    return mesh;
  }

  /**
   * Resolves the surface mapping of each triangle from the polygon it came
   * from, falling back to the last painted texture.
   *
   * @param sources Polygons the triangles came from.
   * @param triangleSource Index into sources of each triangle, or -1.
   * @returns Surface mapping of each triangle.
   */
  surfaceMappingsOfTriangles(sources: readonly CsgPolygon[], triangleSource: Int32Array): FaceTextureMapping[] {
    const fallback = createDefaultFaceTextureMapping(getStateTexturePaint().getLastTextureId());
    const mappings: FaceTextureMapping[] = new Array(triangleSource.length);
    for (let triangle = 0; triangle < triangleSource.length; triangle++) {
      const source = sources[triangleSource[triangle] ?? -1];
      mappings[triangle] = source?.getSurfaceMapping() ?? cloneFaceTextureMapping(fallback);
    }
    return mappings;
  }

  /**
   * Builds per-triangle mapping lookup from stored face maps. Whole-mesh maps
   * (empty triangle index list) and mesh-level texture ids cover every
   * triangle.
   *
   * @param mesh Source mesh.
   * @returns Mapping per triangle index.
   */
  private buildTriangleMappingTable(mesh: THREE.Mesh): Map<number, FaceTextureMapping> {
    const lookup = new Map<number, FaceTextureMapping>();
    const triangleCount = countTriangles(mesh.geometry);
    const entries = getFaceTextureMapsLive(mesh);
    if (entries.length === 1 && (entries[0]?.triangleIndices.length ?? 0) === 0) {
      this.fillWholeMeshMappingTable(lookup, triangleCount, entries[0]!.mapping);
      return lookup;
    }
    for (const entry of entries) {
      if (entry.triangleIndices.length === 0) {
        this.fillWholeMeshMappingTable(lookup, triangleCount, entry.mapping);
        continue;
      }
      for (const index of entry.triangleIndices) {
        lookup.set(index, cloneFaceTextureMapping(entry.mapping));
      }
    }
    if (lookup.size === 0) {
      this.fillWholeMeshMappingTable(
        lookup,
        triangleCount,
        createDefaultFaceTextureMapping(readContentMeshTextureId(mesh)),
      );
    }
    return lookup;
  }

  /**
   * Fills every triangle slot with the same mapping clone source.
   *
   * @param lookup Destination table.
   * @param triangleCount Triangle count.
   * @param mapping Mapping template.
   */
  private fillWholeMeshMappingTable(
    lookup: Map<number, FaceTextureMapping>,
    triangleCount: number,
    mapping: FaceTextureMapping,
  ): void {
    for (let index = 0; index < triangleCount; index++) {
      lookup.set(index, cloneFaceTextureMapping(mapping));
    }
  }

  /**
   * Resolves mapping for a triangle, falling back to last paint texture.
   *
   * @param triangleIndex Triangle index.
   * @param table Lookup table from the source mesh.
   * @returns Mapping for the polygon.
   */
  private resolveTriangleMapping(triangleIndex: number, table: Map<number, FaceTextureMapping>): FaceTextureMapping {
    const existing = table.get(triangleIndex);
    if (existing) return cloneFaceTextureMapping(existing);
    return createDefaultFaceTextureMapping(getStateTexturePaint().getLastTextureId());
  }

  /**
   * Extracts triangles from indexed geometry.
   *
   * @param position The position attribute.
   * @param index The index buffer.
   * @param matrixWorld Placement of the mesh in the world.
   * @param polygons The accumulator list.
   * @param triangleMappings Source triangle mapping table.
   */
  private extractIndexedTriangles(
    position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
    index: THREE.BufferAttribute,
    matrixWorld: THREE.Matrix4,
    polygons: CsgPolygon[],
    triangleMappings: Map<number, FaceTextureMapping>,
  ): void {
    let triangleIndex = 0;
    for (let i = 0; i < index.count; i += 3) {
      const a = this.readVertex(position, index.getX(i), matrixWorld);
      const b = this.readVertex(position, index.getX(i + 1), matrixWorld);
      const c = this.readVertex(position, index.getX(i + 2), matrixWorld);
      if (this.isValidTriangle(a, b, c)) {
        const mapping = this.resolveTriangleMapping(triangleIndex, triangleMappings);
        polygons.push(new CsgPolygon([a, b, c], mapping));
      }
      triangleIndex += 1;
    }
  }

  /**
   * Extracts triangles from non-indexed geometry.
   *
   * @param position The position attribute.
   * @param matrixWorld Placement of the mesh in the world.
   * @param polygons The accumulator list.
   * @param triangleMappings Source triangle mapping table.
   */
  private extractNonIndexedTriangles(
    position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
    matrixWorld: THREE.Matrix4,
    polygons: CsgPolygon[],
    triangleMappings: Map<number, FaceTextureMapping>,
  ): void {
    let triangleIndex = 0;
    for (let i = 0; i < position.count; i += 3) {
      const a = this.readVertex(position, i, matrixWorld);
      const b = this.readVertex(position, i + 1, matrixWorld);
      const c = this.readVertex(position, i + 2, matrixWorld);
      if (this.isValidTriangle(a, b, c)) {
        const mapping = this.resolveTriangleMapping(triangleIndex, triangleMappings);
        polygons.push(new CsgPolygon([a, b, c], mapping));
      }
      triangleIndex += 1;
    }
  }

  /**
   * Reads a vertex from a buffer attribute and places it in the world.
   *
   * @param position The position attribute.
   * @param index The vertex index.
   * @param matrixWorld Placement of the mesh in the world.
   * @returns A new world-space Vector3.
   */
  private readVertex(
    position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
    index: number,
    matrixWorld: THREE.Matrix4,
  ): THREE.Vector3 {
    return new THREE.Vector3(position.getX(index), position.getY(index), position.getZ(index)).applyMatrix4(
      matrixWorld,
    );
  }

  /**
   * Rejects degenerate zero-area triangles.
   *
   * @param a First vertex.
   * @param b Second vertex.
   * @param c Third vertex.
   * @returns True if the triangle has area.
   */
  private isValidTriangle(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): boolean {
    const ab = new THREE.Vector3().subVectors(b, a);
    const ac = new THREE.Vector3().subVectors(c, a);
    return ab.cross(ac).lengthSq() > 1e-12;
  }

  /**
   * Writes face texture maps from per-triangle mappings and rebuilds materials.
   * Groups by coplanar region so UV bake uses a single plane per face (never
   * averages opposite walls that share the same texture id).
   *
   * @param mesh Result mesh.
   * @param triangleMappings Mapping for each output triangle.
   */
  private applyTriangleMappingsToMesh(mesh: THREE.Mesh, triangleMappings: FaceTextureMapping[]): void {
    mesh.updateMatrixWorld(true);
    const entries = this.groupByCoplanarRegion(mesh, triangleMappings);
    setFaceTextureMaps(mesh, entries);
    rebakeStoredFaceTextureMaps(mesh);
    rebuildSurfaceMaterials(mesh);
  }

  /**
   * Builds map entries by coplanar face regions, taking mapping from the seed
   * triangle. When one plane has mixed texture ids, splits further by mapping
   * identity.
   *
   * @param mesh Result mesh (geometry already recentered).
   * @param triangleMappings Mapping for each triangle index.
   * @returns Face texture map entries suitable for planar UV bake.
   */
  private groupByCoplanarRegion(mesh: THREE.Mesh, triangleMappings: FaceTextureMapping[]): FaceTextureMapEntry[] {
    const fallback = createDefaultFaceTextureMapping(getStateTexturePaint().getLastTextureId());
    const regions = splitMeshIntoCoplanarRegions(mesh);
    const entries: FaceTextureMapEntry[] = [];
    regions.forEach((region) => {
      this.appendRegionEntries(region, triangleMappings, fallback, entries);
    });
    return entries;
  }

  /**
   * Appends one or more map entries for a coplanar region.
   *
   * @param region Coplanar triangle indices.
   * @param triangleMappings Per-triangle mappings.
   * @param fallback Mapping when a triangle lacks one.
   * @param entries Output accumulator.
   */
  private appendRegionEntries(
    region: number[],
    triangleMappings: FaceTextureMapping[],
    fallback: FaceTextureMapping,
    entries: FaceTextureMapEntry[],
  ): void {
    const byMapping = new Map<string, number[]>();
    region.forEach((triangleIndex) => {
      const mapping = triangleMappings[triangleIndex] ?? cloneFaceTextureMapping(fallback);
      const key = mappingKey(mapping);
      const list = byMapping.get(key);
      if (list) {
        list.push(triangleIndex);
        return;
      }
      byMapping.set(key, [triangleIndex]);
    });
    byMapping.forEach((triangleIndices) => {
      const sampleIndex = triangleIndices[0]!;
      const mapping = triangleMappings[sampleIndex] ?? cloneFaceTextureMapping(fallback);
      entries.push({
        triangleIndices: triangleIndices.slice().sort((a, b) => a - b),
        mapping: cloneFaceTextureMapping(mapping),
      });
    });
  }

  /**
   * Recenters geometry so the mesh position sits at the bounds center.
   *
   * @param mesh The mesh to adjust.
   */
  private bakeGeometryCenterIntoPosition(mesh: THREE.Mesh): void {
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox;
    if (!box) return;
    const center = box.getCenter(new THREE.Vector3());
    mesh.geometry.translate(-center.x, -center.y, -center.z);
    mesh.position.copy(center);
    mesh.updateMatrixWorld(true);
  }
}

/**
 * Builds a stable key for grouping identical surface mappings.
 *
 * @param mapping Mapping to key.
 * @returns String key.
 */
function mappingKey(mapping: FaceTextureMapping): string {
  const u = mapping.uv.u;
  const v = mapping.uv.v;
  return [mapping.textureId || DEFAULT_CHECKER_TEXTURE_ID, u.x, u.y, u.z, u.w, v.x, v.y, v.z, v.w].join('|');
}
