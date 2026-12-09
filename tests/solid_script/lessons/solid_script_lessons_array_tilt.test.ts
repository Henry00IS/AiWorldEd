import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { solidScriptDocumentCreate, type SolidScriptLine } from '@/solid_script/document/solid_script_document.js';
import { solidScriptProgramRun } from '@/solid_script/language/solid_script_program.js';
import { solidScriptGeometryLeaves } from '@/solid_script/language/solid_script_geometry.js';
import { solidScriptArrayMatrices, type SolidScriptArrayLayout } from '@/solid_script/language/solid_script_array.js';

/**
 * Makes a path of points into [P].
 *
 * @param points Points text.
 * @returns Line.
 */
function path(points: string): SolidScriptLine {
  return { command: 'path_from_points', values: { points, into: 'P' } };
}

/**
 * Tilts the points of [P] by a formula of [$Index].
 *
 * @param formula Tilt per point.
 * @returns Line.
 */
function tilt(formula: string): SolidScriptLine {
  return { command: 'set_tilt', values: { path: '[P]', tilt: formula, into: 'P' } };
}

/**
 * Runs a cube, its Array Along Path over [P] and gives the points of every
 * solid built, the one on the path start first.
 *
 * @param lines Lines that make [P].
 * @param count Count of the Array.
 * @param align Whether Align is on.
 * @returns Points of each solid, or the error.
 */
function arrayed(lines: SolidScriptLine[], count = 3, align = true): THREE.Vector3[][] | string {
  const result = solidScriptProgramRun(
    solidScriptDocumentCreate([
      ...lines,
      { command: 'cube', values: { size: '0.5, 0.2, 0.1' } },
      { command: 'select_objects' },
      { command: 'array_along_path', values: { count: String(count), path: '[P]', align: align ? 'Yes' : 'No' } },
    ]),
  );
  if (result.error) return result.error.message;
  return solidScriptGeometryLeaves(result.shapes).map((leaf) => leaf.points);
}

/**
 * Points of the cube the arrays copy, as built.
 *
 * @returns Points.
 */
function cube(): THREE.Vector3[] {
  const result = solidScriptProgramRun(
    solidScriptDocumentCreate([{ command: 'cube', values: { size: '0.5, 0.2, 0.1' } }]),
  );
  return solidScriptGeometryLeaves(result.shapes)[0]!.points;
}

/**
 * Asserts each solid is the cube with its front (+Z) turned along +X, rolled
 * about X and centred on a spot.
 *
 * @param solids Solids built.
 * @param spots X of each solid, the first one included.
 * @param rolls Degrees about +X of each solid.
 */
function expectRolled(solids: THREE.Vector3[][] | string, spots: number[], rolls: number[]): void {
  if (typeof solids === 'string') throw new Error(solids);
  expect(solids).toHaveLength(spots.length);
  const front = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  const base = cube();
  solids.forEach((solid, index) => {
    const turn = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      THREE.MathUtils.degToRad(rolls[index]!),
    );
    solid.forEach((point, at) => {
      const expected = base[at]!.clone()
        .applyQuaternion(front)
        .applyQuaternion(turn)
        .add(new THREE.Vector3(spots[index]!, 0, 0));
      expect(point.distanceTo(expected), `solid ${index} point ${at}`).toBeLessThan(1e-6);
    });
  });
}

/**
 * Basis of a solid from three of its points that are not in a line.
 *
 * @param points Points of the solid.
 * @returns Matrix with the edges as columns.
 */
function basisOf(points: THREE.Vector3[]): THREE.Matrix4 {
  const a = points[1]!.clone().sub(points[0]!);
  const b = points
    .slice(2)
    .map((point) => point.clone().sub(points[0]!))
    .find((edge) => a.clone().cross(edge).length() > 1e-6)!;
  return new THREE.Matrix4().makeBasis(a, b, a.clone().cross(b));
}

/**
 * Degrees a solid is turned from another solid of the same shape.
 *
 * @param turned The turned solid.
 * @param flat The other solid.
 * @returns Angle of the turn in degrees.
 */
function turnBetween(turned: THREE.Vector3[], flat: THREE.Vector3[]): number {
  const turn = basisOf(turned).multiply(basisOf(flat).invert());
  const trace = turn.elements[0]! + turn.elements[5]! + turn.elements[10]!;
  return THREE.MathUtils.radToDeg(Math.acos(Math.min(1, Math.max(-1, (trace - 1) / 2))));
}

const STRAIGHT = '[0, 0, 0], [4, 0, 0]';

describe('Array Along Path rolls by tilt', () => {
  it('rolls each copy by the tilt at its spot, counter-clockwise looking back along the path', () => {
    expectRolled(arrayed([path(STRAIGHT), tilt('[=[$Index] * 90]')]), [0, 2, 4], [0, 45, 90]);
  });

  it('rolls a quarter turn of tilt a quarter turn: +Y turns toward +Z', () => {
    const solids = arrayed([path(STRAIGHT), tilt('[=[$Index] * 90]')], 2);
    if (typeof solids === 'string') throw new Error(solids);
    const toward = (points: THREE.Vector3[]): THREE.Vector3 => points[1]!.clone().sub(points[0]!);
    const before = toward(solids[0]!);
    const after = toward(solids[1]!);
    const quarter = before.clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    expect(after.distanceTo(quarter)).toBeLessThan(1e-6);
  });

  it('rolls the same way a sweep turns its profile for the same tilt', () => {
    const sweep = (lines: SolidScriptLine[]): THREE.Vector3[] => {
      const profile = '[-0.5, 0, 0], [0.5, 0, 0], [0.5, 0.2, 0], [-0.5, 0.2, 0]';
      const run = solidScriptProgramRun(
        solidScriptDocumentCreate([
          path(STRAIGHT),
          ...lines,
          { command: 'sweep_along_path', values: { path: '[P]', profile, mesh: 'Yes' } },
        ]),
      );
      return solidScriptGeometryLeaves(run.shapes).flatMap((leaf) => leaf.points);
    };
    const turned = sweep([tilt('90')]);
    const quarter = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    const expected = sweep([]).map((point) => point.clone().applyQuaternion(quarter));
    expect(turned.length).toBeGreaterThan(0);
    expected.forEach((point) => expect(Math.min(...turned.map((other) => other.distanceTo(point)))).toBeLessThan(1e-6));
  });

  it('puts the first solid on the start too, rolled by the whole tilt there', () => {
    expectRolled(arrayed([path(STRAIGHT), tilt('[=30 + [$Index] * 60]')]), [0, 2, 4], [30, 60, 90]);
    expectRolled(arrayed([path(STRAIGHT), tilt('50')]), [0, 2, 4], [50, 50, 50]);
  });

  it('turns about the way the path runs when it also bends', () => {
    const solids = arrayed([path('[0, 0, 0], [2, 0, 0], [2, 0, -2]'), tilt('[=[$Index] * 90]')], 3);
    if (typeof solids === 'string') throw new Error(solids);
    const [, , last] = solids;
    const along = new THREE.Vector3(0, 0, -1);
    const front = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    const bend = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), along);
    const roll = new THREE.Quaternion().setFromAxisAngle(along, THREE.MathUtils.degToRad(180));
    const expected = cube()[0]!
      .clone()
      .applyQuaternion(front)
      .applyQuaternion(bend)
      .applyQuaternion(roll)
      .add(new THREE.Vector3(2, 0, -2));
    expect(last![0]!.distanceTo(expected)).toBeLessThan(1e-6);
  });

  it('blends the tilt between points by length, past full turns of 360 and more', () => {
    expectRolled(
      arrayed([path('[0, 0, 0], [1, 0, 0], [4, 0, 0]'), tilt('[=[$Index] * 360]')], 5),
      [0, 1, 2, 3, 4],
      [0, 360, 480, 600, 720],
    );
    expectRolled(arrayed([path(STRAIGHT), tilt('[=[$Index] * 450]')], 3), [0, 2, 4], [0, 225, 450]);
  });

  it('blends along Bezier stretches as the sweep does', () => {
    const bezier = { command: 'set_path_type', values: { path: '[P]', type: 'Bezier', resolution: '4', into: 'P' } };
    const solids = arrayed([path(STRAIGHT), bezier, tilt('[=[$Index] * 80]')], 5);
    expectRolled(solids, [0, 1, 2, 3, 4], [0, 20, 40, 60, 80]);
  });

  it('rolls copies around a closed path, the last blending back to the first', () => {
    const square = path('[0, 0, 0], [2, 0, 0], [2, 0, -2], [0, 0, -2]');
    const closed = { command: 'set_path_closed', values: { path: '[P]', closed: 'Yes', into: 'P' } };
    const solids = arrayed([square, closed, tilt('[=[$Index] * 90]')], 4);
    if (typeof solids === 'string') throw new Error(solids);
    const flat = arrayed([square, closed], 4);
    if (typeof flat === 'string') throw new Error(flat);
    expect(solids).toHaveLength(4);
    const rolls = [0, 1, 2, 3].map((index) => turnBetween(solids[index]!, flat[index]!));
    [0, 90, 180, 90].forEach((roll, index) => expect(rolls[index]).toBeCloseTo(roll, 4));
  });

  it('rolls along an Arc path, which keeps its tilts', () => {
    const arc = {
      command: 'arc_path',
      values: { center: '0, 0, 0', radius: '2', sweep: '90', count: '9', into: 'P' },
    };
    const solids = arrayed([arc, tilt('[=[$Index] * 90 / 8]')], 3);
    const flat = arrayed([arc], 3);
    if (typeof solids === 'string' || typeof flat === 'string') throw new Error(String(solids));
    expect(turnBetween(solids[0]!, flat[0]!)).toBeCloseTo(0, 3);
    expect(turnBetween(solids[1]!, flat[1]!)).toBeCloseTo(45, 3);
    expect(turnBetween(solids[2]!, flat[2]!)).toBeCloseTo(90, 3);
  });

  it('ignores the tilt with Align off', () => {
    expect(arrayed([path(STRAIGHT), tilt('[=[$Index] * 90]')], 3, false)).toEqual(arrayed([path(STRAIGHT)], 3, false));
  });

  it('gives byte-identical copies for a path without tilt, or with every tilt 0', () => {
    const bent = path('[0, 0, 0], [2, 0, 0], [2, 1, -2]');
    const plain = arrayed([bent], 6);
    expect(arrayed([bent, tilt('0')], 6)).toEqual(plain);
    expect(JSON.stringify(arrayed([bent, tilt('[=[$Index] * 0]')], 6))).toBe(JSON.stringify(plain));
  });

  it('gives no roll to a plain list of points', () => {
    const result = solidScriptProgramRun(
      solidScriptDocumentCreate([
        { command: 'cube' },
        { command: 'select_objects' },
        { command: 'array_along_path', values: { count: '3', path: '[0, 0, 0], [4, 0, 0]', align: 'Yes' } },
      ]),
    );
    expect(result.error).toBeNull();
  });

  it('stays finite for zero-length stretches inside the path and stops on a path with one point or none long', () => {
    const doubled = arrayed([path('[0, 0, 0], [0, 0, 0], [4, 0, 0], [4, 0, 0]'), tilt('[=[$Index] * 90]')], 4);
    if (typeof doubled === 'string') throw new Error(doubled);
    expect(doubled.flat().every((point) => Number.isFinite(point.x + point.y + point.z))).toBe(true);
    expect(arrayed([path('[1, 1, 1]'), tilt('90')], 3)).toContain('at least 2 points');
    expect(arrayed([path('[1, 1, 1], [1, 1, 1]'), tilt('90')], 3)).toContain('at least 2 different points');
  });

  it('puts a single solid on the start of the path, rolled by the tilt there', () => {
    expectRolled(arrayed([path(STRAIGHT), tilt('[=[$Index] * 90]')], 1), [0], [0]);
    expectRolled(arrayed([path(STRAIGHT), tilt('[=20 + [$Index] * 90]')], 1), [0], [20]);
  });
});

describe('Array layout tilts', () => {
  /**
   * Layout of a straight path along X with tilts.
   *
   * @param tilts Tilt of each point.
   * @param align Whether Align is on.
   * @returns Layout.
   */
  function layout(tilts: number[], align = true): SolidScriptArrayLayout {
    return {
      count: 3,
      shape: 'Along Path',
      offset: new THREE.Vector3(),
      axis: new THREE.Vector3(0, 1, 0),
      center: new THREE.Vector3(),
      angle: 0,
      path: [
        [0, 0, 0],
        [4, 0, 0],
      ],
      closed: false,
      origin: new THREE.Vector3(),
      align,
      tilts,
    };
  }

  it('rolls only with Align on and one tilt for each point', () => {
    const rolled = solidScriptArrayMatrices(layout([0, 90]));
    const flat = solidScriptArrayMatrices(layout([]));
    expect(rolled[1]!.elements).not.toEqual(flat[1]!.elements);
    expect(solidScriptArrayMatrices(layout([0, 90], false))[1]!.elements).toEqual(
      solidScriptArrayMatrices(layout([], false))[1]!.elements,
    );
    expect(solidScriptArrayMatrices(layout([0, 90, 45]))[1]!.elements).toEqual(flat[1]!.elements);
  });

  it('gives finite matrices for huge tilts', () => {
    const matrices = solidScriptArrayMatrices(layout([0, 3600]));
    expect(matrices.every((matrix) => matrix.elements.every(Number.isFinite))).toBe(true);
  });
});
