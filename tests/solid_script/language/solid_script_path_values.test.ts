import { describe, expect, it } from 'vitest';
import { solidScriptPathResampleValues, solidScriptPathValuesAt } from '@/solid_script/language/solid_script_path.js';

const BENT = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 3, 0],
];

describe('solidScriptPathValuesAt', () => {
  it('blends linearly by length between the two points a distance lies between', () => {
    expect(solidScriptPathValuesAt(BENT, [0, 10, 40], [0, 0.5, 1, 2.5, 4])).toEqual([0, 5, 10, 25, 40]);
  });

  it('holds the end value past the end and the start value before it', () => {
    expect(solidScriptPathValuesAt(BENT, [5, 10, 40], [0, 9])).toEqual([5, 40]);
  });

  it('stays finite over zero-length stretches and values that run out', () => {
    const doubled = [
      [0, 0, 0],
      [0, 0, 0],
      [2, 0, 0],
      [2, 0, 0],
    ];
    const found = solidScriptPathValuesAt(doubled, [0, 90, 180, 270], [0, 1, 2]);
    expect(found.every(Number.isFinite)).toBe(true);
    expect(solidScriptPathValuesAt(BENT, [7], [0, 2]).every(Number.isFinite)).toBe(true);
    expect(solidScriptPathValuesAt(BENT, [], [0, 2]).every(Number.isFinite)).toBe(true);
  });

  it('gives nothing for no distances', () => {
    expect(solidScriptPathValuesAt(BENT, [0, 1, 2], [])).toEqual([]);
  });
});

describe('solidScriptPathResampleValues', () => {
  it('spaces spots evenly by length, the ends included', () => {
    solidScriptPathResampleValues(BENT, [0, 40, 80], 5).forEach((value, index) =>
      expect(value).toBeCloseTo([0, 40, 40 + 40 / 3, 40 + 80 / 3, 80][index]!, 9),
    );
  });

  it('keeps a single spot at the start and stays finite for a path of no length', () => {
    expect(solidScriptPathResampleValues(BENT, [3, 40, 80], 1)).toEqual([3]);
    const still = [
      [1, 1, 1],
      [1, 1, 1],
    ];
    expect(solidScriptPathResampleValues(still, [20, 60], 4).every(Number.isFinite)).toBe(true);
    expect(solidScriptPathResampleValues(still, [20, 60], 0)).toEqual([]);
  });
});
