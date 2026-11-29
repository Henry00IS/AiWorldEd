import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { solidScriptProgramRun } from '@/solid_script/language/solid_script_program.js';
import { solidScriptDocumentCreate, type SolidScriptLine } from '@/solid_script/document/solid_script_document.js';
import { solidScriptFieldSplit } from '@/solid_script/language/solid_script_field.js';
import { solidScriptFieldQuotedValue } from '@/solid_script/language/solid_script_field_quoted.js';
import { solidScriptShapeLeavesPositive } from '@/solid_script/language/solid_script_shape.js';

/**
 * Makes a line.
 *
 * @param command Command id.
 * @param values Fields.
 * @returns Line.
 */
function line(command: string, values: Record<string, string> = {}): SolidScriptLine {
  return { command, values };
}

/**
 * Runs script lines.
 *
 * @param lines Lines.
 * @returns Run result.
 */
function run(...lines: SolidScriptLine[]) {
  return solidScriptProgramRun(solidScriptDocumentCreate(lines));
}

/**
 * Echo of a Set value, or the error.
 *
 * @param value Value field of Set.
 * @returns What Echo printed, or the error.
 */
function setEchoed(value: string): string {
  const result = run(line('variable', { name: 'Names', value }), line('echo', { value: '[Names]' }));
  return result.error?.message ?? result.messages[0] ?? '';
}

/**
 * Rounded bounds of every solid corner, as min x, y, z then max.
 *
 * @param result Run result.
 * @returns Bounds.
 */
function bounds(result: ReturnType<typeof run>): number[] {
  const points = result.shapes
    .flatMap(solidScriptShapeLeavesPositive)
    .flatMap((leaf) => (leaf.kind === 'solid' ? leaf.points : []));
  const box = new THREE.Box3().setFromPoints(points);
  return [...box.min.toArray(), ...box.max.toArray()].map((value) => Math.round(value * 1000) / 1000 + 0);
}

const CUBE: SolidScriptLine = {
  command: 'cube',
  values: { size: '2, 2, 2', anchor: 'Center, Center, Center', label: 'Box' },
};

describe('Move By with one, two or three numbers', () => {
  it('fills every axis when By is one number, and pads Z when it is two', () => {
    const one = run(CUBE, line('move_by', { by: '1', of: 'Box' }));
    expect(one.error).toBeNull();
    expect(bounds(one)).toEqual([0, 0, 0, 2, 2, 2]);
    const formula = run(CUBE, line('move_by', { by: '[=2]', of: 'Box' }));
    expect(bounds(formula)).toEqual([1, 1, 1, 3, 3, 3]);
    const two = run(CUBE, line('move_by', { by: '1, 2', of: 'Box' }));
    expect(two.error).toBeNull();
    expect(bounds(two)).toEqual([0, 1, -1, 2, 3, 1]);
    const three = run(CUBE, line('move_by', { by: '1, 0, 0', of: 'Box' }));
    expect(bounds(three)).toEqual([0, -1, -1, 2, 1, 1]);
  });

  it('reads a single number the same way on Move To and Scale To', () => {
    const moved = run(CUBE, line('move_to', { to: '1', of: 'Box' }));
    expect(moved.error).toBeNull();
    expect(bounds(moved)).toEqual([0, 0, 0, 2, 2, 2]);
    const scaled = run(CUBE, line('scale_to', { to: '4', of: 'Box' }));
    expect(scaled.error).toBeNull();
    expect(bounds(scaled)).toEqual([-2, -2, -2, 2, 2, 2]);
  });
});

describe('Of and Set lists', () => {
  it('splits comma-separated names in Of, and quoted texts do not keep their quotes', () => {
    const script = (of: string) =>
      run(
        line('cube', { size: '1, 1, 1', anchor: 'Center, Center, Center', label: 'Left' }),
        line('cube', { size: '1, 1, 1', anchor: 'Center, Center, Center', label: 'Right' }),
        line('move_by', { by: '0, 3, 0', of }),
      );
    const both = script('Left, Right');
    expect(both.error).toBeNull();
    expect(bounds(both)).toEqual([-0.5, 2.5, -0.5, 0.5, 3.5, 0.5]);
    const quoted = script('"Left", "Right"');
    expect(quoted.error).toBeNull();
    expect(bounds(quoted)).toEqual(bounds(both));
    const points = run(
      line('variable', { name: 'Spots', value: '0, 0, 0' }),
      line('move_by', { by: '0, 1, 0', of: '[Spots]' }),
      line('echo', { value: '[Spots]' }),
    );
    expect(points.error).toBeNull();
    expect(points.messages).toEqual(['[[0, 1, 0]]']);
  });

  it('reads Set list items in quotes the way Echo prints them', () => {
    expect(setEchoed('"Left", "Right"')).toBe('[Left, Right]');
    expect(setEchoed('["Left", "Right"]')).toBe('[Left, Right]');
    expect(setEchoed('Left, Right')).toBe('[Left, Right]');
    expect(setEchoed('[=List("Left", "Right")]')).toBe('[Left, Right]');
    expect(setEchoed('"Hello, World"')).toBe('Hello, World');
    const kinds = run(
      line('variable', { name: 'Quoted', value: '"59"' }),
      line('variable', { name: 'Number', value: '59' }),
      line('echo', { value: '[=IsString([Quoted])] [=IsNum([Quoted])] [=IsString([Number])] [=IsNum([Number])]' }),
    );
    expect(kinds.error).toBeNull();
    expect(kinds.messages).toEqual(['Yes No No Yes']);
    const filled = run(
      line('variable', { name: 'W', value: '15' }),
      line('variable', { name: 'Title', value: '"Width [W] mm"' }),
      line('echo', { value: '[Title]' }),
    );
    expect(filled.error).toBeNull();
    expect(filled.messages).toEqual(['Width 15 mm']);
  });

  it('does not split a list at a comma inside quotes, and reports a missing quote', () => {
    expect(solidScriptFieldSplit('"Hello, World", "Next"', ',')).toEqual(['"Hello, World"', '"Next"']);
    expect(solidScriptFieldQuotedValue('"Left"')).toBe(true);
    expect(solidScriptFieldQuotedValue('Left')).toBe(false);
    expect(solidScriptFieldQuotedValue('"Left" extra')).toBe(false);
    expect(() => solidScriptFieldQuotedValue('"Left')).toThrow(/closing quote/);
    expect(setEchoed('""')).toBe('');
  });
});
