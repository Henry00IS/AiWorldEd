import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { solidScriptCommandFind } from '@/solid_script/commands/solid_script_command_catalog.js';
import {
  solidScriptCommandValuesStored,
  solidScriptParameterPlaceholder,
  solidScriptParameterValueIsDefault,
  solidScriptParameterValueStored,
} from '@/solid_script/commands/solid_script_parameter_default.js';
import { solidScriptDocumentCreate, type SolidScriptLine } from '@/solid_script/document/solid_script_document.js';
import { solidScriptGeometryLeaves } from '@/solid_script/language/solid_script_geometry.js';
import { solidScriptProgramRun } from '@/solid_script/language/solid_script_program.js';

/** Three unit cubes along X, used as the Randomize input. */
function cubesAlongX(): SolidScriptLine[] {
  return [0, 1, 2].flatMap((index): SolidScriptLine[] => [
    { command: 'cube', values: { size: '1', anchor: 'Center, Center, Center', label: `C${index}` } },
    { command: 'move_by', values: { by: `${index * 3}, 0, 0`, of: `C${index}` } },
  ]);
}

/**
 * Runs lines and returns each leaf's box, left to right.
 *
 * @param lines Script lines.
 * @returns Bounding boxes in X order.
 */
function boxesOf(lines: SolidScriptLine[]): THREE.Box3[] {
  const result = solidScriptProgramRun(solidScriptDocumentCreate(lines));
  if (result.error) throw new Error(result.error.message);
  return solidScriptGeometryLeaves(result.shapes)
    .map((leaf) => new THREE.Box3().setFromPoints(leaf.points))
    .sort((a, b) => a.getCenter(new THREE.Vector3()).x - b.getCenter(new THREE.Vector3()).x);
}

/** Three cubes along X, then a Randomize of the given values. */
function randomized(values: Record<string, string>): THREE.Box3[] {
  return boxesOf([...cubesAlongX(), { command: 'select_objects' }, { command: 'randomize', values }]);
}

/** The boxes of the same three cubes with no Randomize line. */
function unrandomized(): THREE.Box3[] {
  return boxesOf(cubesAlongX());
}

/**
 * Tells whether two box lists match in center and size.
 *
 * @param actual Boxes after Randomize.
 * @param expected Boxes to match.
 */
function expectBoxesMatch(actual: THREE.Box3[], expected: THREE.Box3[]): void {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((box, index) => {
    const want = expected[index];
    if (!want) throw new Error('missing expected box');
    expect(box.getCenter(new THREE.Vector3()).toArray()).toEqual(want.getCenter(new THREE.Vector3()).toArray());
    expect(box.getSize(new THREE.Vector3()).toArray()).toEqual(want.getSize(new THREE.Vector3()).toArray());
  });
}

/** Randomize field of a given key, or throws. */
function randomizeField(key: string) {
  const field = solidScriptCommandFind('randomize')?.parameters.find((parameter) => parameter.key === key);
  if (!field) throw new Error(`Randomize ${key} is missing`);
  return field;
}

describe('Randomize starts inert', () => {
  it('declares Move 0, 0, 0, Turn 0, 0, 0 and Scale 1, and shows them as placeholders', () => {
    expect(randomizeField('move').default).toBe('0, 0, 0');
    expect(randomizeField('turn').default).toBe('0, 0, 0');
    expect(randomizeField('scale').default).toBe('1');
    expect(randomizeField('seed').default).toBe('0');
    expect(randomizeField('id').default).toBe('[=[$Id]]');
    expect(solidScriptParameterPlaceholder(randomizeField('move'))).toBe('0, 0, 0');
    expect(solidScriptParameterPlaceholder(randomizeField('turn'))).toBe('0, 0, 0');
    expect(solidScriptParameterPlaceholder(randomizeField('scale'))).toBe('1');
  });

  it('leaves a new block with empty stored fields, so the defaults show as placeholders', () => {
    const command = solidScriptCommandFind('randomize');
    if (!command) throw new Error('Randomize is missing');
    expect(command.valuesDefault()).toMatchObject({ move: '', turn: '', scale: '', seed: '', id: '' });
  });

  it('changes nothing when Move, Turn and Scale are left empty', () => {
    expectBoxesMatch(randomized({}), unrandomized());
  });

  it('changes nothing when the fields are blank, or folded forms of the inert defaults', () => {
    const plain = unrandomized();
    expectBoxesMatch(randomized({ move: '', turn: '', scale: '', seed: '' }), plain);
    expectBoxesMatch(randomized({ move: '  ', turn: '   ', scale: '\t' }), plain);
    expectBoxesMatch(randomized({ move: '0,0,0', turn: '0, 0, 0', scale: '1' }), plain);
    expectBoxesMatch(randomized({ move: '0.0, 0.0, 0.0', turn: '0.00, 0, 0', scale: '1.0' }), plain);
    expectBoxesMatch(randomized({ scale: '1, 1' }), plain);
  });

  it('still applies an explicitly stored Turn of 0, 180, 0 and Scale of 0.8, 1.2', () => {
    const plain = unrandomized();
    const varied = randomized({ turn: '0, 180, 0', scale: '0.8, 1.2' });
    expect(varied).toHaveLength(3);
    const sizes = varied.map((box) => box.getSize(new THREE.Vector3()).x);
    sizes.forEach((size) => {
      expect(size).toBeGreaterThanOrEqual(0.8);
      expect(size).toBeLessThanOrEqual(1.2 * Math.SQRT2 + 1e-6);
    });
    expect(new Set(sizes.map((size) => size.toFixed(5))).size).toBeGreaterThan(1);
    expect(JSON.stringify(varied.map((box) => box.min.toArray()))).not.toBe(
      JSON.stringify(plain.map((box) => box.min.toArray())),
    );
  });

  it('moves only when Move is set, and a Seed alone changes nothing', () => {
    const plain = unrandomized();
    randomized({ move: '0.5, 0, 0' }).forEach((box, index) => {
      const center = box.getCenter(new THREE.Vector3());
      expect(Math.abs(center.x - index * 3)).toBeLessThanOrEqual(0.5);
      expect(center.y).toBeCloseTo(0, 6);
      expect(box.getSize(new THREE.Vector3()).x).toBeCloseTo(1, 6);
    });
    expectBoxesMatch(randomized({ seed: '7' }), plain);
  });

  it('turns or scales only when that field is set, leaving the others inert', () => {
    randomized({ turn: '0, 180, 0' }).forEach((box, index) => {
      expect(box.getCenter(new THREE.Vector3()).x).toBeCloseTo(index * 3, 5);
      expect(box.getSize(new THREE.Vector3()).y).toBeCloseTo(1, 6);
    });
    randomized({ scale: '0.8, 1.2' }).forEach((box, index) => {
      const size = box.getSize(new THREE.Vector3());
      expect(box.getCenter(new THREE.Vector3()).x).toBeCloseTo(index * 3, 6);
      expect(size.x).toBeGreaterThanOrEqual(0.8);
      expect(size.x).toBeLessThanOrEqual(1.2);
      expect(size.y).toBeCloseTo(size.x, 6);
    });
  });

  it('keeps a typed old default when storing, and folds the new inert defaults to empty', () => {
    const command = solidScriptCommandFind('randomize');
    if (!command) throw new Error('Randomize is missing');
    expect(solidScriptParameterValueStored('0, 180, 0', randomizeField('turn').default)).toBe('0, 180, 0');
    expect(solidScriptParameterValueStored('0.8, 1.2', randomizeField('scale').default)).toBe('0.8, 1.2');
    expect(solidScriptParameterValueIsDefault('0, 180, 0', '0, 0, 0')).toBe(false);
    expect(
      solidScriptCommandValuesStored(command, { move: '0, 0, 0', turn: '0,0,0', scale: '1.0', seed: '0' }),
    ).toMatchObject({ move: '', turn: '', scale: '', seed: '' });
    expect(
      solidScriptCommandValuesStored(command, { move: '0, 0, 0', turn: '0, 180, 0', scale: '0.8, 1.2' }),
    ).toMatchObject({ move: '', turn: '0, 180, 0', scale: '0.8, 1.2' });
  });

  it('accepts a fixed Scale of one number, a two-number range in either order, and stops on a Scale of 0 or below or three numbers', () => {
    randomized({ scale: '2' }).forEach((box, index) => {
      expect(box.getCenter(new THREE.Vector3()).x).toBeCloseTo(index * 3, 6);
      expect(box.getSize(new THREE.Vector3()).x).toBeCloseTo(2, 6);
    });
    const swapped = randomized({ scale: '1.2, 0.8' }).map((box) => box.getSize(new THREE.Vector3()).x);
    swapped.forEach((size) => {
      expect(size).toBeGreaterThanOrEqual(0.8);
      expect(size).toBeLessThanOrEqual(1.2);
    });
    expect(() => randomized({ scale: '0' })).toThrow(/Scale needs factors above 0/);
    expect(() => randomized({ scale: '-1, 2' })).toThrow(/Scale needs factors above 0/);
    expect(() => randomized({ scale: '1, 0' })).toThrow(/Scale needs factors above 0/);
    expect(() => randomized({ scale: '1, 1, 1' })).toThrow(/Scale needs a number/);
  });

  it('gives the same change for the same Seed when Turn and Scale are set, and another for another Seed', () => {
    const sizes = (seed: string) =>
      randomized({ turn: '0, 180, 0', scale: '0.5, 2', seed }).map((box) => box.getSize(new THREE.Vector3()).x);
    expect(sizes('0')).toEqual(sizes('0'));
    expect(sizes('')).toEqual(sizes('0'));
    expect(sizes('1')).not.toEqual(sizes('0'));
  });
});

describe('other Solid Script defaults after review', () => {
  it('keeps inert defaults on the other transform tools, and intended defaults that must do something', () => {
    const fallback = (id: string, key: string) =>
      solidScriptCommandFind(id)?.parameters.find((parameter) => parameter.key === key)?.default;
    expect(fallback('move_by', 'by')).toBe('0, 0, 0');
    expect(fallback('rotate_by', 'by')).toBe('0, 0, 0');
    expect(fallback('scale_by', 'by')).toBe('1, 1, 1');
    expect(fallback('transform', 'rotate')).toBe('0, 0, 0');
    expect(fallback('transform', 'scale')).toBe('1, 1, 1');
    expect(fallback('transform_uvs', 'rotate')).toBe('0');
    expect(fallback('transform_uvs', 'scale')).toBe('1, 1, 1');
    expect(fallback('place_at_points', 'rotation')).toBe('0, 0, 0');
    expect(fallback('place_at_points', 'scale')).toBe('1, 1, 1');
    expect(fallback('scale_edges', 'factor')).toBe('1');
    expect(fallback('scale_faces', 'factor')).toBe('1');
    expect(fallback('sweep_along_path', 'scale')).toBe('1');
    expect(fallback('sweep_along_path', 'twist')).toBe('0');
    expect(fallback('make_rotation', 'degrees')).toBe('0, 90, 0');
    expect(fallback('scale_to', 'to')).toBe('2, 2, 2');
    expect(fallback('offset', 'distance')).toBe('0.1');
  });
});
