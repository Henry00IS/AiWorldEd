import * as THREE from 'three';
import { CsgPolygon } from './csg_polygon.js';
import { BuilderCsgMesh } from './builder_csg_mesh.js';
import { csgBooleanPolygonsOperate } from './csg_boolean_polygons.js';
import { CsgOperation } from './csg_operation.js';

/**
 * Performs BSP-based CSG boolean operations on mesh pairs. Suitable for
 * brush-style level design solids.
 */
export class CsgBooleanOps {
  private meshBuilder: BuilderCsgMesh;

  /** Creates a new CSG boolean operator. */
  constructor() {
    this.meshBuilder = new BuilderCsgMesh();
  }

  /**
   * Executes a boolean operation between two meshes.
   *
   * @param meshA The primary mesh (kept for subtract).
   * @param meshB The secondary mesh (cutter for subtract).
   * @param operation The boolean operation to apply.
   * @param resultName The name for the resulting mesh.
   * @returns The resulting mesh, or null if empty.
   */
  operate(meshA: THREE.Mesh, meshB: THREE.Mesh, operation: CsgOperation, resultName: string): THREE.Mesh | null {
    meshA.updateMatrixWorld(true);
    meshB.updateMatrixWorld(true);
    const polygonsA = this.meshBuilder.meshToPolygons(meshA);
    const polygonsB = this.meshBuilder.meshToPolygons(meshB);
    if (polygonsA.length === 0 || polygonsB.length === 0) return null;
    const resultPolygons = this.operatePolygons(polygonsA, polygonsB, operation);
    if (resultPolygons.length === 0) return null;
    const color = this.extractMeshColor(meshA);
    return this.meshBuilder.polygonsToMesh(resultPolygons, color, resultName);
  }

  /**
   * Computes the polygon soup for a boolean operation using BSP trees; also
   * used directly by callers that hold polygons rather than scene meshes.
   *
   * @param polygonsA Polygons from mesh A.
   * @param polygonsB Polygons from mesh B.
   * @param operation The boolean operation.
   * @returns Resulting polygons.
   */
  operatePolygons(polygonsA: CsgPolygon[], polygonsB: CsgPolygon[], operation: CsgOperation): CsgPolygon[] {
    return csgBooleanPolygonsOperate(polygonsA, polygonsB, operation);
  }

  /**
   * Extracts a mesh material color hex value.
   *
   * @param mesh The mesh to inspect.
   * @returns The color hex, or white when unavailable.
   */
  extractMeshColor(mesh: THREE.Mesh): number {
    const material = mesh.material;
    if (material && !Array.isArray(material) && 'color' in material) {
      const color = (material as THREE.MeshStandardMaterial).color;
      if (color) return color.getHex();
    }
    return 0xffffff;
  }
}
