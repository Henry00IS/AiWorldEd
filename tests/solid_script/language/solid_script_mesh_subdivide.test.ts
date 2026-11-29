import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { SolidScriptShapeMesh, SolidScriptUv } from '@/solid_script/language/solid_script_mesh.js';
import { solidScriptMeshEdgeKey } from '@/solid_script/language/solid_script_mesh_edge_split.js';
import {
  solidScriptMeshSubdivide,
  solidScriptMeshSubdivideSharp,
} from '@/solid_script/language/solid_script_mesh_subdivide.js';

/**
 * Builds a mesh from coordinates and faces.
 *
 * @param points Point coordinates.
 * @param faces Faces.
 * @param uvs Texture coordinates per face.
 * @returns Mesh.
 */
function meshOf(
  points: number[][],
  faces: number[][],
  uvs: (SolidScriptUv[] | null)[] = faces.map(() => null),
): SolidScriptShapeMesh {
  return { kind: 'mesh', label: 'm', points: points.map(([x, y, z]) => new THREE.Vector3(x, y, z)), faces, uvs };
}

/**
 * A closed cube from minus one to one.
 *
 * @returns Mesh.
 */
function cube(): SolidScriptShapeMesh {
  const points = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x, y, z])));
  const faces = [
    [0, 1, 3, 2],
    [4, 6, 7, 5],
    [0, 4, 5, 1],
    [2, 3, 7, 6],
    [0, 2, 6, 4],
    [1, 5, 7, 3],
  ];
  return meshOf(points, faces);
}

/**
 * A flat square of two by two quads, open on all sides.
 *
 * @returns Mesh.
 */
function sheet(): SolidScriptShapeMesh {
  const points = [0, 1, 2].flatMap((y) => [0, 1, 2].map((x) => [x, y, 0]));
  const faces = [
    [0, 1, 4, 3],
    [1, 2, 5, 4],
    [3, 4, 7, 6],
    [4, 5, 8, 7],
  ];
  return meshOf(points, faces);
}

describe('solidScriptMeshSubdivide', () => {
  it('splits every face corner into a quad and keeps the shape when not smooth', () => {
    const result = solidScriptMeshSubdivide(cube(), false);
    expect(result.faces).toHaveLength(24);
    expect(result.points).toHaveLength(8 + 12 + 6);
    expect(result.points.slice(0, 8)).toEqual(cube().points);
    expect(result.faces.every((face) => face.length === 4)).toBe(true);
    expect(result.points[8 + 12]!.toArray()).toEqual([-1, 0, 0]);
  });

  it('puts the first corner of each cell on the face corner and the next edge point after it', () => {
    const result = solidScriptMeshSubdivide(
      meshOf(
        [
          [0, 0, 0],
          [2, 0, 0],
          [2, 2, 0],
          [0, 2, 0],
        ],
        [[0, 1, 2, 3]],
      ),
      false,
    );
    expect(result.faces[0]).toEqual([0, 4, 8, 7]);
    expect(result.points[4]!.toArray()).toEqual([1, 0, 0]);
    expect(result.points[8]!.toArray()).toEqual([1, 1, 0]);
  });

  it('rounds a cube with the Catmull-Clark weights', () => {
    const result = solidScriptMeshSubdivide(cube(), true);
    expect(result.points[0]!.toArray().map((value) => Math.abs(value))).toEqual(
      [5 / 9, 5 / 9, 5 / 9].map((value) => expect.closeTo(value, 12)),
    );
    const edge = result.points[8]!;
    expect(edge.length()).toBeCloseTo(Math.hypot(0.75, 0.75, 0), 12);
  });

  it('keeps the outline of an open mesh and moves the border along itself', () => {
    const result = solidScriptMeshSubdivide(sheet(), true);
    expect(result.points.every((point) => Math.abs(point.z) < 1e-12)).toBe(true);
    expect(result.points[0]!.toArray()).toEqual([expect.closeTo(1 / 8, 12), expect.closeTo(1 / 8, 12), 0]);
    expect(result.points[1]!.toArray()).toEqual([expect.closeTo(1, 12), 0, 0]);
    expect(result.points[4]!.toArray()).toEqual([expect.closeTo(1, 12), expect.closeTo(1, 12), 0]);
  });

  it('keeps border corners in place when asked, and only corners', () => {
    const result = solidScriptMeshSubdivide(sheet(), true, new Set(), true);
    expect(result.points[0]!.toArray()).toEqual([0, 0, 0]);
    expect(result.points[8]!.toArray()).toEqual([2, 2, 0]);
    expect(result.points[1]!.toArray()).toEqual([expect.closeTo(1, 12), 0, 0]);
  });

  it('splits a creased edge at its middle and keeps points where two creases meet on the crease', () => {
    const crease = new Set([solidScriptMeshEdgeKey(0, 1), solidScriptMeshEdgeKey(1, 2)]);
    const flat = solidScriptMeshSubdivide(cube(), true);
    const result = solidScriptMeshSubdivide(cube(), true, new Set([solidScriptMeshEdgeKey(0, 1)]));
    expect(result.points[8]!.toArray()).not.toEqual(flat.points[8]!.toArray());
    expect(result.points).toHaveLength(flat.points.length);
    const line = solidScriptMeshSubdivide(sheet(), true, crease);
    expect(line.points.every((point) => Number.isFinite(point.x + point.y + point.z))).toBe(true);
  });

  it('keeps a point where more than two creases meet', () => {
    const star = new Set([1, 3, 4].map((other) => solidScriptMeshEdgeKey(0, other)));
    const mesh = meshOf(
      [
        [0, 0, 0],
        [1, 0, 0],
        [1, 1, 0],
        [0, 1, 0],
        [-1, 1, 0],
      ],
      [
        [0, 1, 2, 3],
        [0, 3, 4],
      ],
    );
    const result = solidScriptMeshSubdivide(mesh, true, star);
    expect(result.points[0]!.toArray()).toEqual([0, 0, 0]);
  });

  it('builds texture coordinates for every cell and leaves faces without any alone', () => {
    const uv: SolidScriptUv[] = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    const mesh = meshOf(
      sheet().points.map((point) => point.toArray()),
      sheet().faces,
      [uv, null, null, null],
    );
    const result = solidScriptMeshSubdivide(mesh, false);
    expect(result.uvs.slice(0, 4)).toEqual([
      [
        [0, 0],
        [0.5, 0],
        [0.5, 0.5],
        [0, 0.5],
      ],
      [
        [1, 0],
        [1, 0.5],
        [0.5, 0.5],
        [0.5, 0],
      ],
      [
        [1, 1],
        [0.5, 1],
        [0.5, 0.5],
        [1, 0.5],
      ],
      [
        [0, 1],
        [0, 0.5],
        [0.5, 0.5],
        [0.5, 1],
      ],
    ]);
    expect(result.uvs.slice(4).every((cell) => cell === null)).toBe(true);
  });

  it('handles triangles, an edge shared by three faces and a point used by no face without NaN', () => {
    const mesh = meshOf(
      [
        [0, 0, 0],
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
        [0, -1, 0],
        [5, 5, 5],
      ],
      [
        [0, 1, 2],
        [1, 0, 3],
        [0, 1, 4],
      ],
    );
    for (const smooth of [false, true]) {
      const result = solidScriptMeshSubdivide(mesh, smooth, new Set(), true);
      expect(result.faces).toHaveLength(9);
      for (const point of result.points) expect(Number.isFinite(point.x + point.y + point.z)).toBe(true);
      expect(result.points[5]!.toArray()).toEqual([5, 5, 5]);
    }
  });

  it('does not change the mesh it is given', () => {
    const mesh = cube();
    solidScriptMeshSubdivide(mesh, true);
    expect(mesh.points).toEqual(cube().points);
    expect(mesh.faces).toEqual(cube().faces);
  });

  it('stays closed: every edge of a subdivided cube has two faces', () => {
    const result = solidScriptMeshSubdivide(solidScriptMeshSubdivide(cube(), true), true);
    const uses = new Map<string, number>();
    for (const face of result.faces)
      face.forEach((point, slot) => {
        const key = solidScriptMeshEdgeKey(point, face[(slot + 1) % face.length]!);
        uses.set(key, (uses.get(key) ?? 0) + 1);
      });
    expect([...uses.values()].every((count) => count === 2)).toBe(true);
  });
});

describe('solidScriptMeshSubdivideSharp', () => {
  it('returns nothing when nothing is creased', () => {
    expect(solidScriptMeshSubdivideSharp(cube(), new Set()).size).toBe(0);
  });

  it('turns each creased edge into two halves around its new middle point', () => {
    const result = solidScriptMeshSubdivideSharp(cube(), new Set([solidScriptMeshEdgeKey(0, 1)]));
    expect([...result].sort()).toEqual([solidScriptMeshEdgeKey(0, 8), solidScriptMeshEdgeKey(8, 1)].sort());
  });

  it('ignores creases on edges the mesh does not have', () => {
    expect(solidScriptMeshSubdivideSharp(cube(), new Set([solidScriptMeshEdgeKey(0, 7)])).size).toBe(0);
  });
});
