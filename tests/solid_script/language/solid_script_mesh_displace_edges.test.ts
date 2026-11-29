import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { SolidScriptShapeMesh } from '@/solid_script/language/solid_script_mesh.js';
import { solidScriptMeshDisplace } from '@/solid_script/language/solid_script_mesh_displace.js';
import { SolidScriptMeshPatchGraph } from '@/solid_script/language/solid_script_mesh_patch_graph.js';
import { meshSelfCrossings } from './solid_script_mesh_checks.js';

/**
 * Edge cases of Displace and of the patch graph it walks: odd distances,
 * degenerate faces, tiny and very large meshes, and patch grouping.
 */

/**
 * Builds a mesh from points and faces.
 *
 * @param points Point coordinates.
 * @param faces Face corners.
 * @returns Mesh.
 */
function meshOf(points: [number, number, number][], faces: number[][]): SolidScriptShapeMesh {
  return {
    kind: 'mesh',
    label: 'test',
    points: points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    faces,
    uvs: faces.map(() => null),
  } as SolidScriptShapeMesh;
}

/**
 * Builds a closed cube of quads.
 *
 * @param half Half the edge length.
 * @returns Mesh.
 */
function cubeOf(half: number): SolidScriptShapeMesh {
  const corners: [number, number, number][] = [];
  for (const x of [-half, half]) for (const y of [-half, half]) for (const z of [-half, half]) corners.push([x, y, z]);
  const faces = [
    [0, 1, 3, 2],
    [4, 6, 7, 5],
    [0, 4, 5, 1],
    [2, 3, 7, 6],
    [0, 2, 6, 4],
    [1, 5, 7, 3],
  ];
  return meshOf(corners, faces);
}

/**
 * Builds a flat grid of quads in the XY plane.
 *
 * @param cells Cells per side.
 * @returns Mesh.
 */
function gridOf(cells: number): SolidScriptShapeMesh {
  const points: [number, number, number][] = [];
  for (let y = 0; y <= cells; y++) for (let x = 0; x <= cells; x++) points.push([x, y, 0]);
  const faces: number[][] = [];
  for (let y = 0; y < cells; y++)
    for (let x = 0; x < cells; x++) {
      const at = y * (cells + 1) + x;
      faces.push([at, at + 1, at + cells + 2, at + cells + 1]);
    }
  return meshOf(points, faces);
}

/**
 * Checks every coordinate of a mesh is a finite number.
 *
 * @param mesh Mesh.
 */
function expectFinite(mesh: SolidScriptShapeMesh): void {
  expect(mesh.points.every((point) => Number.isFinite(point.x + point.y + point.z))).toBe(true);
}

describe('SolidScript Displace edge cases', () => {
  for (const distance of [Number.NaN, Infinity, -Infinity])
    it(`moves a point nowhere when its distance is ${distance}`, () => {
      const mesh = cubeOf(1);
      const after = solidScriptMeshDisplace(mesh, () => distance);
      expectFinite(after);
      expect(after.points.every((point, index) => point.equals(mesh.points[index] as THREE.Vector3))).toBe(true);
    });

  it('keeps every point finite for huge and tiny distances', () => {
    for (const distance of [1e12, -1e12, 1e-300, 5e-324, 1e300]) {
      const after = solidScriptMeshDisplace(cubeOf(1), () => distance);
      expectFinite(after);
      expect(after.points).toHaveLength(8);
    }
  });

  it('handles a mesh without faces or points', () => {
    expect(solidScriptMeshDisplace(meshOf([], []), () => 1).points).toHaveLength(0);
    const lone = solidScriptMeshDisplace(meshOf([[1, 2, 3]], []), () => 1);
    expect(lone.points[0]?.toArray()).toEqual([1, 2, 3]);
  });

  it('handles a face with zero area and repeated corners', () => {
    const mesh = meshOf(
      [
        [0, 0, 0],
        [1, 0, 0],
        [2, 0, 0],
        [0, 1, 0],
      ],
      [
        [0, 1, 2],
        [0, 1, 3],
        [1, 1, 1],
      ],
    );
    expectFinite(solidScriptMeshDisplace(mesh, () => 0.3));
  });

  it('moves a flat grid straight along its normal by exactly the distance', () => {
    const after = solidScriptMeshDisplace(gridOf(12), () => 0.25);
    for (const point of after.points) expect(point.z).toBeCloseTo(0.25, 12);
  });

  it('gives a distance per point from its own number', () => {
    const mesh = gridOf(6);
    const after = solidScriptMeshDisplace(mesh, (_point, _normal, index) => (index % 2 === 0 ? 0 : 0.1));
    after.points.forEach((point, index) => expect(Math.abs(point.z)).toBeCloseTo(index % 2 === 0 ? 0 : 0.1, 12));
  });

  it('is the same for repeated runs on one mesh', () => {
    const mesh = cubeOf(1);
    const first = solidScriptMeshDisplace(mesh, (point) => 0.2 * Math.sin(point.z * 5));
    const second = solidScriptMeshDisplace(mesh, (point) => 0.2 * Math.sin(point.z * 5));
    expect(first.points.every((point, index) => point.equals(second.points[index] as THREE.Vector3))).toBe(true);
  });

  it('does not fold a cube pushed out and in by a reach larger than the cube', () => {
    for (const distance of [0.5, -0.4, 3, -0.2])
      expect(meshSelfCrossings(solidScriptMeshDisplace(cubeOf(1), () => distance))).toBe(0);
  });
});

describe('SolidScript patch graph grouping', () => {
  it('keeps total area and patch counts when joining patches of one flat grid', () => {
    const graph = SolidScriptMeshPatchGraph.fromFaces(gridOf(16));
    expect(graph.patchCount).toBe(256);
    const coarse = graph.coarser(4);
    expect(coarse.patchCount).toBe(16);
    const total = (patches: SolidScriptMeshPatchGraph): number =>
      patches.areas.reduce((sum, value, at) => sum + (at % 3 === 2 ? value : 0), 0);
    expect(total(coarse)).toBeCloseTo(total(graph), 9);
  });

  it('does not join patches that face different ways even in one cube', () => {
    const graph = SolidScriptMeshPatchGraph.fromFaces(cubeOf(1));
    expect(graph.coarser(100).patchCount).toBe(6);
  });

  it('finds the patches next to each patch only once it is asked', () => {
    const graph = SolidScriptMeshPatchGraph.fromFaces(gridOf(3));
    const { starts, items } = graph.neighbours;
    expect(starts).toHaveLength(10);
    const centre = 4;
    const across = [...items.slice(starts[centre], starts[centre + 1])].sort();
    expect(across).toEqual([1, 3, 5, 7]);
    expect(graph.neighbours).toBe(graph.neighbours);
  });

  it('joins neighbours of a coarser graph without listing a patch next to itself', () => {
    const coarse = SolidScriptMeshPatchGraph.fromFaces(gridOf(8)).coarser(2);
    const { starts, items } = coarse.neighbours;
    for (let patch = 0; patch < coarse.patchCount; patch++)
      for (let item = starts[patch] as number; item < (starts[patch + 1] as number); item++)
        expect(items[item]).not.toBe(patch);
  });

  it('keeps cube numbers whole for meshes far from the origin and for huge cubes', () => {
    const far = gridOf(8);
    far.points.forEach((point) => point.add(new THREE.Vector3(1e9, -1e9, 1e9)));
    for (const size of [1e-12, 1, 1e12, Number.MIN_VALUE])
      expect(SolidScriptMeshPatchGraph.fromFaces(far).coarser(size).patchCount).toBeGreaterThan(0);
  });
});
