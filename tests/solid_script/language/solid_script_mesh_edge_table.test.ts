import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { SolidScriptShapeMesh } from '@/solid_script/language/solid_script_mesh.js';
import {
  SolidScriptMeshEdgeTable,
  solidScriptMeshEdgeNumber,
  solidScriptMeshEdgeNumberEnds,
} from '@/solid_script/language/solid_script_mesh_edge_table.js';

/**
 * Builds a mesh with the given faces over points on a line, enough for edge
 * bookkeeping.
 *
 * @param count Number of points.
 * @param faces Faces.
 * @returns Mesh.
 */
function meshOf(count: number, faces: number[][]): SolidScriptShapeMesh {
  const points = Array.from({ length: count }, (_, index) => new THREE.Vector3(index, 0, 0));
  return { kind: 'mesh', label: 'm', points, faces, uvs: faces.map(() => null) };
}

describe('solidScriptMeshEdgeNumber', () => {
  it('gives the same number for both directions and recovers the ends', () => {
    expect(solidScriptMeshEdgeNumber(3, 7, 10)).toBe(solidScriptMeshEdgeNumber(7, 3, 10));
    expect(solidScriptMeshEdgeNumberEnds(solidScriptMeshEdgeNumber(7, 3, 10), 10)).toEqual([3, 7]);
  });

  it('keeps different edges apart', () => {
    expect(solidScriptMeshEdgeNumber(1, 2, 5)).not.toBe(solidScriptMeshEdgeNumber(0, 7 % 5, 5));
    expect(solidScriptMeshEdgeNumber(0, 4, 5)).not.toBe(solidScriptMeshEdgeNumber(1, 3, 5));
  });
});

describe('SolidScriptMeshEdgeTable', () => {
  it('numbers edges in the order faces first meet them and counts faces around each', () => {
    const table = new SolidScriptMeshEdgeTable(
      meshOf(6, [
        [0, 1, 4, 3],
        [1, 2, 5, 4],
      ]),
    );
    expect(table.edgeCount).toBe(7);
    expect(Array.from(table.faceStart)).toEqual([0, 4, 8]);
    expect(Array.from(table.cornerEdge)).toEqual([0, 1, 2, 3, 4, 5, 6, 1]);
    expect(table.faceCount[1]).toBe(2);
    expect([table.firstFace[1], table.secondFace[1]]).toEqual([0, 1]);
    expect([table.firstFace[0], table.secondFace[0], table.faceCount[0]]).toEqual([0, -1, 1]);
    expect([table.lower[1], table.higher[1]]).toEqual([1, 4]);
  });

  it('keeps the first two faces of a non-manifold edge and counts all of them', () => {
    const table = new SolidScriptMeshEdgeTable(
      meshOf(5, [
        [0, 1, 2],
        [1, 0, 3],
        [0, 1, 4],
      ]),
    );
    expect(table.faceCount[0]).toBe(3);
    expect([table.firstFace[0], table.secondFace[0]]).toEqual([0, 1]);
  });

  it('handles a mesh with no faces', () => {
    const table = new SolidScriptMeshEdgeTable(meshOf(3, []));
    expect(table.edgeCount).toBe(0);
    expect(Array.from(table.faceStart)).toEqual([0]);
  });
});
