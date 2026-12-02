import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BuilderCsgMesh } from '@/csg/builder_csg_mesh.js';
import { CsgBooleanOps, CsgOperation } from '@/csg/csg_boolean_ops.js';
import { CsgBspNode } from '@/csg/csg_bsp_node.js';
import { CsgPolygon } from '@/csg/csg_polygon.js';
import { CsgBspReferenceNode, csgBspReferenceOperate } from './csg_bsp_reference_node.js';

/** One solid of a test pair: its shape and where it sits. */
interface CsgFastPathSolid {
  geometry: THREE.BufferGeometry;
  offset: THREE.Vector3;
  turn: number;
}

/** Every boolean the ops support, as the reference names them. */
const CSG_FAST_PATH_OPERATIONS = [CsgOperation.UNION, CsgOperation.SUBTRACT, CsgOperation.INTERSECT] as const;

/**
 * Turns a placed shape into world-space polygons, optionally with a texture
 * coordinate on every corner so splits blend them.
 *
 * @param solid Shape and placement.
 * @param withCornerUvs Whether to give every corner a texture coordinate.
 * @returns Polygons of the solid.
 */
function csgFastPathPolygons(solid: CsgFastPathSolid, withCornerUvs: boolean): CsgPolygon[] {
  const mesh = new THREE.Mesh(solid.geometry);
  mesh.position.copy(solid.offset);
  mesh.rotation.set(solid.turn, solid.turn * 0.7, solid.turn * 0.3);
  mesh.updateMatrixWorld(true);
  const polygons = new BuilderCsgMesh().meshToPolygons(mesh);
  if (!withCornerUvs) return polygons;
  return polygons.map((polygon) => {
    const uvs = polygon.getVertices().map((vertex) => [vertex.x + vertex.z, vertex.y - vertex.z] as const);
    return new CsgPolygon(polygon.getVertices(), polygon.getSurfaceMapping(), uvs);
  });
}

/**
 * Writes polygons out exactly: corners, texture coordinates, plane and mapping,
 * in list order.
 *
 * @param polygons Polygons to write.
 * @returns One line per polygon.
 */
function csgFastPathText(polygons: readonly CsgPolygon[]): string[] {
  return polygons.map((polygon) => {
    const corners = polygon.getVertices().map((vertex) => `${vertex.x},${vertex.y},${vertex.z}`);
    const plane = [...polygon.getPlaneNormal().toArray(), polygon.getPlaneConstant()].join(',');
    return `${corners.join(';')}|${JSON.stringify(polygon.getUvs())}|${plane}|${JSON.stringify(polygon.getSurfaceMapping())}`;
  });
}

/**
 * Runs every boolean on a pair with the fast node and the reference node and
 * expects identical polygon lists.
 *
 * @param solidA First solid.
 * @param solidB Second solid.
 * @param withCornerUvs Whether corners carry texture coordinates.
 * @returns Polygon count of each result, for sanity checks.
 */
function expectSameAsReference(solidA: CsgFastPathSolid, solidB: CsgFastPathSolid, withCornerUvs = false): number[] {
  const ops = new CsgBooleanOps();
  return CSG_FAST_PATH_OPERATIONS.map((operation) => {
    const polygonsA = csgFastPathPolygons(solidA, withCornerUvs);
    const polygonsB = csgFastPathPolygons(solidB, withCornerUvs);
    const fast = ops.operatePolygons(polygonsA, polygonsB, operation);
    const reference = csgBspReferenceOperate(polygonsA, polygonsB, operation);
    expect(csgFastPathText(fast)).toEqual(csgFastPathText(reference));
    return fast.length;
  });
}

/**
 * Places a shape.
 *
 * @param geometry Shape.
 * @param offset Position.
 * @param turn Rotation amount.
 * @returns Placed solid.
 */
function placed(geometry: THREE.BufferGeometry, offset = new THREE.Vector3(), turn = 0): CsgFastPathSolid {
  return { geometry, offset, turn };
}

/**
 * Small seeded random source so the scattered pairs are the same every run.
 *
 * @param seed Start value.
 * @returns Function giving numbers in [0, 1).
 */
function csgFastPathRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

describe('CsgBspNode fast paths match the plain CSG.js tree', () => {
  it('matches on dense curved solids that cross each other', () => {
    const sphere = placed(new THREE.SphereGeometry(1, 20, 12));
    const knot = placed(new THREE.TorusKnotGeometry(0.6, 0.2, 32, 6), new THREE.Vector3(0.4, 0.2, 0.1));
    const counts = expectSameAsReference(sphere, knot);
    expect(Math.min(...counts)).toBeGreaterThan(0);
  });

  it('matches when one solid sits wholly inside the other', () => {
    const outer = placed(new THREE.SphereGeometry(2, 24, 16));
    const inner = placed(new THREE.SphereGeometry(0.5, 12, 8), new THREE.Vector3(0.2, -0.1, 0.3), 0.4);
    const [union, subtract, intersect] = expectSameAsReference(outer, inner);
    expect(subtract).toBeGreaterThan(union!);
    expect(intersect).toBeGreaterThan(0);
  });

  it('matches on boxes that share faces and on solids far apart', () => {
    const box = placed(new THREE.BoxGeometry(2, 2, 2));
    expectSameAsReference(box, placed(new THREE.BoxGeometry(1, 2, 1), new THREE.Vector3(0.5, 0, 0)));
    expectSameAsReference(box, placed(new THREE.BoxGeometry(2, 2, 2), new THREE.Vector3(2, 0, 0)));
    const [, , intersect] = expectSameAsReference(
      box,
      placed(new THREE.SphereGeometry(1, 8, 6), new THREE.Vector3(9, 0, 0)),
    );
    expect(intersect).toBe(0);
  });

  it('matches with corner texture coordinates and far from the origin', () => {
    const far = new THREE.Vector3(12000, -800, 4500);
    const cylinder = placed(new THREE.CylinderGeometry(1, 1, 2, 24), far);
    const cutter = placed(
      new THREE.CylinderGeometry(0.4, 0.4, 3, 12),
      far.clone().add(new THREE.Vector3(0.2, 0, 0)),
      1.2,
    );
    expectSameAsReference(cylinder, cutter, true);
  });

  it('matches on scattered pairs of faceted solids', () => {
    const random = csgFastPathRandom(7);
    for (let pair = 0; pair < 6; pair++) {
      const offset = new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(1.6);
      const solidA = placed(new THREE.IcosahedronGeometry(1, 1), new THREE.Vector3(), random() * 3);
      const solidB = placed(new THREE.DodecahedronGeometry(0.7 + random() * 0.4, 1), offset, random() * 3);
      expectSameAsReference(solidA, solidB, pair % 2 === 0);
    }
  });

  it('matches when one tree is clipped, inverted and rebuilt many times', () => {
    const solidA = placed(new THREE.SphereGeometry(1, 16, 10));
    const solidB = placed(new THREE.BoxGeometry(1.2, 1.2, 1.2), new THREE.Vector3(0.5, 0.3, 0), 0.6);
    const fast = [new CsgBspNode(csgFastPathPolygons(solidA, true)), new CsgBspNode(csgFastPathPolygons(solidB, true))];
    const reference = [
      new CsgBspReferenceNode(csgFastPathPolygons(solidA, true)),
      new CsgBspReferenceNode(csgFastPathPolygons(solidB, true)),
    ];
    for (const [a, b] of [fast, reference] as [CsgBspNode, CsgBspNode][]) {
      for (let round = 0; round < 3; round++) {
        a.clipTo(b);
        b.invert();
        b.clipTo(a);
        a.build(b.clone().allPolygons());
        a.invert();
      }
    }
    expect(csgFastPathText(fast[0]!.allPolygons())).toEqual(csgFastPathText(reference[0]!.allPolygons()));
    expect(csgFastPathText(fast[1]!.allPolygons())).toEqual(csgFastPathText(reference[1]!.allPolygons()));
  });
});
