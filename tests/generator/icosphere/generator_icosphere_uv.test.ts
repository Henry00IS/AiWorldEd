import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { solidScriptDocumentCreate, type SolidScriptLine } from '@/solid_script/document/solid_script_document.js';
import { solidScriptGeometryFaces, solidScriptGeometryLeaves } from '@/solid_script/language/solid_script_geometry.js';
import { solidScriptProgramRun } from '@/solid_script/language/solid_script_program.js';
import { solidScriptFaceCornerUvs } from '@/solid_script/language/solid_script_uvs.js';
import { modifierStackPrimitivePlanarSurfaces } from '@/modifier/stack/kinds/generator/primitive/modifier_stack_primitive_planar.js';
import { textureUvProjectOnAxis } from '@/texture/uv_project/texture_uv_project_seam.js';
import {
  textureUvProjectSphereMiddle,
  textureUvProjectSphereSurfaces,
} from '@/texture/uv_project/texture_uv_project_sphere.js';
import {
  primitiveMappedFaces,
  primitivePieces,
  primitiveSeamJump,
  type PrimitiveMappedFace,
} from '../../modifier/stack/kinds/generator/primitive/primitive_fixture.js';

const AXIS = new THREE.Vector3(0, 1, 0);

/**
 * Runs script lines and stops the test when the run failed.
 *
 * @param lines Lines.
 * @returns Faces with corner UVs.
 */
function scriptFaces(...lines: SolidScriptLine[]) {
  const result = solidScriptProgramRun(solidScriptDocumentCreate(lines));
  expect(result.error?.message ?? null).toBeNull();
  return solidScriptGeometryFaces(solidScriptGeometryLeaves(result.shapes)).map((face) => ({
    corners: face.corners,
    uvs: solidScriptFaceCornerUvs(face),
  }));
}

/**
 * U span of a face.
 *
 * @param uvs Corner U values or UV pairs.
 * @returns Greatest U minus least U.
 */
function spanU(uvs: readonly (readonly [number, number] | THREE.Vector2)[]): number {
  const us = uvs.map((uv) => ('x' in uv ? uv.x : uv[0]));
  return Math.max(...us) - Math.min(...us);
}

/**
 * Whole-tile period around the axis.
 *
 * @param faces Mapped faces.
 * @param axis Unit axis.
 * @param center A point on the axis.
 * @returns Period of at least one tile.
 */
function periodOf(faces: readonly PrimitiveMappedFace[], axis: THREE.Vector3, center: THREE.Vector3): number {
  const us = faces.flatMap((face) =>
    face.corners.filter((corner) => !textureUvProjectOnAxis(corner.point, axis, center)).map((corner) => corner.uv.x),
  );
  if (us.length === 0) return 1;
  return Math.max(1, Math.round(Math.max(...us) - Math.min(...us)));
}

/**
 * A rounded position key, so the same corner on two solids can be matched.
 *
 * @param point Position.
 * @returns Key.
 */
function atKey(point: THREE.Vector3): string {
  return point
    .toArray()
    .map((value) => (Math.round(value * 1e5) + 0).toString())
    .join(',');
}

describe('built-in Icosphere spherical UVs', () => {
  it('closes the wrap on the default 2 m Icosphere, with finite coordinates', () => {
    const { pieces, box } = primitivePieces('icosphere', [2, 2, 2]);
    const faces = primitiveMappedFaces(pieces);
    const center = box.getCenter(new THREE.Vector3());
    expect(faces.length).toBe(80);
    expect(faces.every((face) => face.corners.every((corner) => corner.uv.toArray().every(Number.isFinite)))).toBe(
      true,
    );
    const period = periodOf(faces, AXIS, center);
    for (const face of faces) expect(spanU(face.corners.map((corner) => corner.uv))).toBeLessThan(period * 0.85);
  });

  it('matches Project Sphere UVs at its defaults, face for face', () => {
    const built = primitiveMappedFaces(primitivePieces('icosphere', [2, 2, 2], { subdivisions: 2 }).pieces);
    const projected = scriptFaces(
      { command: 'icosphere', values: { size: '2, 2, 2', subdivisions: '2' } },
      { command: 'select_objects' },
      { command: 'project_sphere_uvs', values: { of: '[$Selected.Objects]' } },
    );
    expect(projected).toHaveLength(built.length);
    const byPoint = new Map<string, [number, number][]>();
    for (const face of projected) {
      const key = face.corners.map(atKey).join('|');
      byPoint.set(key, face.uvs);
    }
    for (const face of built) {
      const key = face.corners.map((corner) => atKey(corner.point)).join('|');
      const uvs = byPoint.get(key);
      expect(uvs, key).toBeDefined();
      face.corners.forEach((corner, index) => {
        expect(corner.uv.x).toBeCloseTo(uvs![index]![0], 6);
        expect(corner.uv.y).toBeCloseTo(uvs![index]![1], 6);
      });
    }
  });

  it('already matches Project Sphere UVs when the script Icosphere is used alone', () => {
    const plain = scriptFaces({ command: 'icosphere', values: { size: '2, 2, 2' } });
    const projected = scriptFaces(
      { command: 'icosphere', values: { size: '2, 2, 2' } },
      { command: 'select_objects' },
      { command: 'project_sphere_uvs', values: { of: '[$Selected.Objects]' } },
    );
    expect(plain).toHaveLength(projected.length);
    for (const [index, face] of plain.entries()) {
      face.uvs.forEach((uv, corner) => {
        expect(uv[0]).toBeCloseTo(projected[index]!.uvs[corner]![0], 6);
        expect(uv[1]).toBeCloseTo(projected[index]!.uvs[corner]![1], 6);
      });
    }
  });

  it('gives each pole the average U of the other corners on its face', () => {
    const { pieces, box } = primitivePieces('icosphere', [2, 2, 2], { subdivisions: 1 });
    const center = box.getCenter(new THREE.Vector3());
    const faces = primitiveMappedFaces(pieces);
    const poles: { u: number; average: number }[] = [];
    for (const face of faces) {
      const others = face.corners.filter((corner) => !textureUvProjectOnAxis(corner.point, AXIS, center));
      if (others.length === 0 || others.length === face.corners.length) continue;
      const average = others.reduce((total, corner) => total + corner.uv.x, 0) / others.length;
      for (const corner of face.corners)
        if (textureUvProjectOnAxis(corner.point, AXIS, center)) poles.push({ u: corner.uv.x, average });
    }
    expect(poles.length).toBeGreaterThan(0);
    for (const pole of poles) expect(pole.u).toBeCloseTo(pole.average, 6);
  });

  it('keeps the wrap closed in a stretched box and at Subdivisions 1 and 2', () => {
    for (const [size, subdivisions] of [
      [[3, 2, 5], 2],
      [[2, 2, 2], 1],
    ] as const) {
      const { pieces, box } = primitivePieces('icosphere', size, { subdivisions });
      const faces = primitiveMappedFaces(pieces);
      const center = box.getCenter(new THREE.Vector3());
      const period = periodOf(faces, AXIS, center);
      expect(faces.length).toBe(subdivisions === 1 ? 20 : 80);
      for (const face of faces) expect(spanU(face.corners.map((corner) => corner.uv))).toBeLessThan(period * 0.85);
    }
  });

  it('is a different mapping than the old planar box-corner rule, and closes neighbouring jumps', () => {
    const { pieces, box } = primitivePieces('icosphere', [2, 2, 2]);
    const faces = primitiveMappedFaces(pieces);
    const planar = pieces[0] ? modifierStackPrimitivePlanarSurfaces(pieces[0].brush, box.min) : [];
    let same = 0;
    faces.forEach((face, index) => {
      const uv = planar[index]?.uv;
      if (!uv) return;
      const matches = face.corners.every((corner) => {
        const u = uv.u.x * corner.point.x + uv.u.y * corner.point.y + uv.u.z * corner.point.z + uv.u.w;
        const v = uv.v.x * corner.point.x + uv.v.y * corner.point.y + uv.v.z * corner.point.z + uv.v.w;
        return Math.abs(u - corner.uv.x) < 1e-6 && Math.abs(v - corner.uv.y) < 1e-6;
      });
      if (matches) same += 1;
    });
    expect(same).toBe(0);
    expect(
      primitiveSeamJump(faces, 50, (point) => textureUvProjectOnAxis(point, AXIS, box.getCenter(new THREE.Vector3()))),
    ).toBeLessThan(0.125);
  });

  it('uses the average of the corners as the center when none is given', () => {
    const { pieces } = primitivePieces('icosphere', [2, 2, 2]);
    const brush = pieces[0]?.brush;
    if (!brush) throw new Error('Expected an Icosphere');
    const given = textureUvProjectSphereSurfaces(brush, AXIS, textureUvProjectSphereMiddle(brush.vertices), 1);
    const inferred = textureUvProjectSphereSurfaces(brush, AXIS);
    expect(inferred).toHaveLength(given.length);
    inferred.forEach((surface, index) => {
      const givenUv = given[index]!.uv;
      for (const [row, other] of [
        [surface.uv.u, givenUv.u],
        [surface.uv.v, givenUv.v],
      ] as const)
        row.toArray().forEach((value, component) => expect(value).toBeCloseTo(other.toArray()[component]!, 9));
    });
  });
});
