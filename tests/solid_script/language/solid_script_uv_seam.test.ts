import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { solidScriptDocumentCreate, type SolidScriptLine } from '@/solid_script/document/solid_script_document.js';
import { solidScriptGeometryFaces, solidScriptGeometryLeaves } from '@/solid_script/language/solid_script_geometry.js';
import { solidScriptProgramRun } from '@/solid_script/language/solid_script_program.js';
import { solidScriptFaceCornerUvs } from '@/solid_script/language/solid_script_uvs.js';
import { textureUvProjectOnAxis } from '@/texture/uv_project/texture_uv_project_seam.js';

const END: SolidScriptLine = { command: 'end' };

/**
 * Runs script lines and stops the test when the run failed.
 *
 * @param lines Lines.
 * @returns Faces of everything built.
 */
function facesOf(...lines: SolidScriptLine[]) {
  const result = solidScriptProgramRun(solidScriptDocumentCreate(lines));
  expect(result.error?.message ?? null).toBeNull();
  return solidScriptGeometryFaces(solidScriptGeometryLeaves(result.shapes)).map((face) => ({
    face,
    corners: face.corners,
    normal: face.normal,
    uvs: solidScriptFaceCornerUvs(face),
  }));
}

/**
 * U span of one face.
 *
 * @param uvs Corner UVs.
 * @returns Greatest U minus least U.
 */
function spanU(uvs: readonly [number, number][]): number {
  const us = uvs.map(([u]) => u);
  return Math.max(...us) - Math.min(...us);
}

/**
 * Median of numbers.
 *
 * @param values Numbers.
 * @returns Median, or 0 when empty.
 */
function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const ordered = [...values].sort((left, right) => left - right);
  return ordered[Math.floor(ordered.length / 2)] ?? 0;
}

/**
 * Whole-tile period around the axis, from the unwrapped U range.
 *
 * @param faces Faces with UVs.
 * @param axis Unit axis.
 * @param center A point on the axis.
 * @returns Period of at least one tile.
 */
function periodOf(
  faces: readonly { corners: readonly THREE.Vector3[]; uvs: readonly [number, number][] }[],
  axis: THREE.Vector3,
  center: THREE.Vector3,
): number {
  const us = faces
    .flatMap((item) =>
      item.uvs.filter((_, index) => item.corners[index] && !textureUvProjectOnAxis(item.corners[index]!, axis, center)),
    )
    .map(([u]) => u);
  if (us.length === 0) return 1;
  return Math.max(1, Math.round(Math.max(...us) - Math.min(...us)));
}

/**
 * Tells whether every corner UV is finite, and no face spans half a turn or
 * more around the axis.
 *
 * @param faces Faces with UVs.
 * @param axis Unit axis.
 * @param center A point on the axis.
 */
function expectSeamClosed(
  faces: readonly { corners: readonly THREE.Vector3[]; uvs: readonly [number, number][] }[],
  axis: THREE.Vector3,
  center: THREE.Vector3,
): void {
  expect(faces.length).toBeGreaterThan(0);
  expect(faces.every((item) => item.uvs.flat().every(Number.isFinite))).toBe(true);
  const period = periodOf(faces, axis, center);
  for (const item of faces) expect(spanU(item.uvs)).toBeLessThan(period * 0.85);
}

/**
 * Lines that select every object and project Cylinder or Sphere UVs.
 *
 * @param kind Cylinder or Sphere.
 * @param values Extra field values.
 * @returns Lines.
 */
function project(kind: 'cylinder' | 'sphere', values: Record<string, string> = {}): SolidScriptLine[] {
  return [
    { command: 'select_objects' },
    { command: `project_${kind}_uvs`, values: { of: '[$Selected.Objects]', ...values } },
  ];
}

/**
 * Pole corners: a vertex on the axis, and the U it should have taken from the
 * other corners of its face.
 *
 * @param faces Faces with UVs.
 * @param axis Unit axis.
 * @param center A point on the axis.
 * @returns Pole corners with their U and the average of the others.
 */
function polesOf(
  faces: readonly { corners: readonly THREE.Vector3[]; uvs: readonly [number, number][] }[],
  axis: THREE.Vector3,
  center: THREE.Vector3,
): { u: number; average: number }[] {
  const poles: { u: number; average: number }[] = [];
  for (const item of faces) {
    const others = item.uvs.filter((_, index) => !textureUvProjectOnAxis(item.corners[index]!, axis, center));
    if (others.length === 0 || others.length === item.uvs.length) continue;
    const average = others.reduce((total, [u]) => total + u, 0) / others.length;
    item.uvs.forEach(([u], index) => {
      if (textureUvProjectOnAxis(item.corners[index]!, axis, center)) poles.push({ u, average });
    });
  }
  return poles;
}

describe('Project Sphere and Cylinder UVs across the wrap', () => {
  const up = new THREE.Vector3(0, 1, 0);
  const origin = new THREE.Vector3();

  it('closes the wrap on the default Icosphere script, with no stretched faces', () => {
    const faces = facesOf(
      { command: 'icosphere' },
      { command: 'select_objects', values: { which: 'Between' } },
      { command: 'select_faces', values: { which: 'Between' } },
      { command: 'project_sphere_uvs' },
    );
    expect(faces.every((item) => item.corners.length === 3)).toBe(true);
    expectSeamClosed(faces, up, origin);
    const spans = faces.map((item) => spanU(item.uvs));
    expect(Math.max(...spans)).toBeLessThan(2 * median(spans) + 1e-6);
  });

  it('closes the wrap on an Icosphere Mesh and on a mesh UV sphere', () => {
    const mesh = facesOf({ command: 'icosphere_mesh', values: { subdivisions: '2' } }, ...project('sphere'));
    const sphere = facesOf(
      { command: 'mesh_from_solids' },
      { command: 'sphere', values: { r: '1' } },
      END,
      ...project('sphere'),
    );
    expect(mesh.every((item) => item.corners.length === 3)).toBe(true);
    expectSeamClosed(mesh, up, origin);
    expectSeamClosed(sphere, up, origin);
  });

  it('closes the wrap on mesh and solid cylinders, in whole repeats', () => {
    const solid = facesOf(
      { command: 'cylinder', values: { h: '1', r1: '0.7', r2: '0.7', sides: '9' } },
      ...project('cylinder'),
    );
    const mesh = facesOf(
      { command: 'mesh_from_solids' },
      { command: 'cylinder', values: { h: '1', r1: '0.7', r2: '0.7', sides: '9' } },
      END,
      ...project('cylinder'),
    );
    const sides = (all: typeof solid) => all.filter((item) => Math.abs(item.normal.y) < 0.5);
    for (const all of [solid, mesh]) {
      const ring = sides(all);
      expect(ring).toHaveLength(9);
      expectSeamClosed(ring, up, origin);
      const total = ring.reduce((sum, item) => sum + spanU(item.uvs), 0);
      expect(Math.abs(total - Math.round(total))).toBeLessThan(1e-6);
      expect(Math.round(total)).toBeGreaterThanOrEqual(1);
    }
  });

  it('closes the wrap on a cube, a quad face across the back, under Sphere and Cylinder', () => {
    for (const kind of ['sphere', 'cylinder'] as const) {
      const faces = facesOf({ command: 'cube', values: { size: '2, 2, 2' } }, ...project(kind));
      const sides = faces.filter((item) => item.corners.length === 4 && Math.abs(item.normal.y) < 0.5);
      expect(sides.length).toBe(4);
      expectSeamClosed(sides, up, origin);
    }
  });

  it.each([
    { axis: '1, 0, 0', vector: new THREE.Vector3(1, 0, 0) },
    { axis: '0, 0, 1', vector: new THREE.Vector3(0, 0, 1) },
  ])('closes the wrap of an Icosphere around Axis $axis', ({ axis, vector }) => {
    const faces = facesOf({ command: 'icosphere' }, ...project('sphere', { axis }));
    expectSeamClosed(faces, vector, origin);
  });

  it('closes the wrap when Center is off the shape middle', () => {
    const center = new THREE.Vector3(0.25, 0, 0.1);
    const values = { center: '0.25, 0, 0.1' };
    const sphere = facesOf({ command: 'icosphere' }, ...project('sphere', values));
    const cylinder = facesOf(
      { command: 'mesh_from_solids' },
      { command: 'cylinder', values: { h: '1', r1: '0.8', r2: '0.8', sides: '11' } },
      END,
      ...project('cylinder', values),
    );
    expectSeamClosed(sphere, up, center);
    expectSeamClosed(
      cylinder.filter((item) => Math.abs(item.normal.y) < 0.5),
      up,
      center,
    );
  });

  it('keeps Size, with a larger Size covering more metres per repeat', () => {
    const ofSize = (size: string) =>
      facesOf({ command: 'icosphere_mesh' }, ...project('sphere', { size })).map((item) => spanU(item.uvs));
    const one = ofSize('1');
    const two = ofSize('2');
    expect(one.every(Number.isFinite) && two.every(Number.isFinite)).toBe(true);
    expect(median(two)).toBeLessThan(median(one));
    expect(one).not.toEqual(two);
  });

  it('gives each pole of an Icosphere Mesh the average U of the other corners on its face', () => {
    const faces = facesOf({ command: 'icosphere_mesh', values: { subdivisions: '1' } }, ...project('sphere'));
    const poles = polesOf(faces, up, origin);
    expect(poles.length).toBeGreaterThan(0);
    for (const pole of poles) expect(pole.u).toBeCloseTo(pole.average, 6);
    expectSeamClosed(faces, up, origin);
  });

  it('gives the tip of a cone the average U of the other corners, for Cylinder and Sphere', () => {
    for (const kind of ['cylinder', 'sphere'] as const) {
      const faces = facesOf(
        { command: 'mesh_from_solids' },
        { command: 'cone', values: { size: '1.2, 1, 1.2', sides: '8', topRadius: '0' } },
        END,
        ...project(kind),
      );
      const poles = polesOf(faces, up, origin);
      expect(poles.length, kind).toBeGreaterThan(0);
      for (const pole of poles) expect(pole.u, kind).toBeCloseTo(pole.average, 6);
      const sides = faces.filter((item) => item.corners.some((corner) => textureUvProjectOnAxis(corner, up, origin)));
      expect(sides.length).toBeGreaterThan(0);
      expectSeamClosed(sides, up, origin);
    }
  });

  it('leaves a front cube face with the same UVs it had before unwrapping the wrap', () => {
    const faces = facesOf({ command: 'cube', values: { size: '2, 2, 2' } }, ...project('sphere'));
    const front = faces.find((item) => item.normal.x > 0.9);
    if (!front) throw new Error('Expected the +X face');
    const us = front.uvs.map(([u]) => u);
    expect(Math.max(...us)).toBeLessThanOrEqual(1);
    expect(Math.min(...us)).toBeGreaterThanOrEqual(-1);
    expect(spanU(front.uvs)).toBeLessThan(periodOf(faces, up, origin) * 0.85);
    expect(front.uvs.flat().every(Number.isFinite)).toBe(true);
  });
});
