import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BuilderCsgMesh } from '@/csg/builder_csg_mesh.js';
import { csgBooleanPolygonsOperate } from '@/csg/csg_boolean_polygons.js';
import { CsgOperation } from '@/csg/csg_operation.js';
import { CsgPolygon } from '@/csg/csg_polygon.js';
import {
  csgBooleanWirePolygonsDecode,
  csgBooleanWirePolygonsEncode,
  csgBooleanWireReplyBuild,
  CSG_BOOLEAN_WIRE_EDGE_THRESHOLDS,
} from '@/csg/worker/csg_boolean_wire.js';

/**
 * Takes the polygons of a box placed in the world.
 *
 * @param size Edge length.
 * @param offset World position.
 * @returns Box polygons.
 */
function boxPolygons(size: number, offset: THREE.Vector3): CsgPolygon[] {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size));
  mesh.position.copy(offset);
  mesh.updateMatrixWorld(true);
  return new BuilderCsgMesh().meshToPolygons(mesh);
}

describe('csg boolean wire', () => {
  it('carries corners, texture coordinates and slots through a round trip', () => {
    const triangle = new CsgPolygon(
      [new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)],
      null,
      [
        [0, 0],
        [1, 0],
        [0, 1],
      ],
    );
    const quad = new CsgPolygon([
      new THREE.Vector3(0, 0, 2),
      new THREE.Vector3(1, 0, 2),
      new THREE.Vector3(1, 1, 2),
      new THREE.Vector3(0, 1, 2),
    ]);
    const decoded = csgBooleanWirePolygonsDecode(csgBooleanWirePolygonsEncode([triangle, quad], 7));
    expect(decoded.map((polygon) => polygon.getSourceSlot())).toEqual([7, 8]);
    expect(decoded[0]?.getVertices().map((vertex) => vertex.toArray())).toEqual(
      triangle.getVertices().map((vertex) => vertex.toArray()),
    );
    expect(decoded[0]?.getUvs()).toEqual(triangle.getUvs());
    expect(decoded[1]?.getVertices()).toHaveLength(4);
    expect(decoded[1]?.getUvs()).toBeNull();
    expect(decoded[1]?.getPlaneNormal().toArray()).toEqual(quad.getPlaneNormal().toArray());
  });

  it('builds the same triangles as the main thread, each traced to a source polygon on its plane', () => {
    const polygonsA = boxPolygons(2, new THREE.Vector3());
    const polygonsB = boxPolygons(1, new THREE.Vector3(1, 0.25, 0));
    const sources = [...polygonsA, ...polygonsB];
    const reply = csgBooleanWireReplyBuild({
      id: 3,
      operation: CsgOperation.SUBTRACT,
      polygonsA: csgBooleanWirePolygonsEncode(polygonsA, 0),
      polygonsB: csgBooleanWirePolygonsEncode(polygonsB, polygonsA.length),
    });
    const mainThread = csgBooleanPolygonsOperate(polygonsA, polygonsB, CsgOperation.SUBTRACT);
    const mainTriangles = mainThread.reduce((total, polygon) => total + polygon.getVertices().length - 2, 0);
    expect(reply.id).toBe(3);
    expect(reply.positions?.length).toBe(mainTriangles * 9);
    const slots = reply.triangleSourceSlots ?? new Int32Array();
    const positions = reply.positions ?? new Float32Array();
    slots.forEach((slot, triangle) => {
      const source = sources[slot];
      expect(source).toBeDefined();
      const corner = new THREE.Vector3().fromArray(positions, triangle * 9);
      const distance = Math.abs(source?.getPlaneNormal().dot(corner) ?? 1) - Math.abs(source?.getPlaneConstant() ?? 0);
      expect(Math.abs(distance)).toBeLessThan(1e-4);
    });
    expect(new Set(slots).size).toBeGreaterThan(1);
    expect([...slots].some((slot) => slot >= polygonsA.length)).toBe(true);
  });

  it('builds the result normals and the outline edges the viewports and selection draw', () => {
    const polygonsA = boxPolygons(2, new THREE.Vector3());
    const polygonsB = boxPolygons(1, new THREE.Vector3(1, 0.25, 0));
    const reply = csgBooleanWireReplyBuild({
      id: 1,
      operation: CsgOperation.UNION,
      polygonsA: csgBooleanWirePolygonsEncode(polygonsA, 0),
      polygonsB: csgBooleanWirePolygonsEncode(polygonsB, polygonsA.length),
    });
    const positions = reply.positions ?? new Float32Array();
    expect(reply.normals?.length).toBe(positions.length);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    expect(reply.edges.map((edge) => edge.thresholdDegrees)).toEqual([...CSG_BOOLEAN_WIRE_EDGE_THRESHOLDS]);
    for (const edge of reply.edges) {
      const expected = new THREE.EdgesGeometry(geometry, edge.thresholdDegrees).getAttribute('position').array;
      expect(Array.from(edge.positions)).toEqual(Array.from(expected));
    }
  });
});
