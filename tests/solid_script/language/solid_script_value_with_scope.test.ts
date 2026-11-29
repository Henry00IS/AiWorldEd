import { describe, expect, it } from 'vitest';
import { solidScriptProgramRun } from '@/solid_script/language/solid_script_program.js';
import { solidScriptDocumentCreate, type SolidScriptLine } from '@/solid_script/document/solid_script_document.js';
import { SolidScriptScope } from '@/solid_script/language/solid_script_scope.js';

/**
 * Per-item field reads reuse one scope for the item variables: every item must
 * still read only its own values, also across rounds, nested reads and calls.
 */

const END: SolidScriptLine = { command: 'end' };

/**
 * Runs lines and returns what Echo printed, or the error.
 *
 * @param lines Lines.
 * @returns Messages, or the error message.
 */
function printed(...lines: SolidScriptLine[]): string[] | string {
  const result = solidScriptProgramRun(solidScriptDocumentCreate(lines));
  return result.error ? result.error.message : result.messages;
}

describe('SolidScript scope variablesClear', () => {
  it('forgets one variable and falls back to the enclosing scope', () => {
    const outer = new SolidScriptScope(null);
    outer.variableDefine('a', 1);
    const inner = new SolidScriptScope(outer);
    inner.variableDefine('a', 2);
    inner.variablesClear();
    expect(inner.variableGet('a')).toBe(1);
    expect(inner.variableOwn('a')).toBeUndefined();
    expect([...inner.variablesVisible()]).toEqual([['a', 1]]);
  });

  it('forgets many variables and keeps their order when set again', () => {
    const scope = new SolidScriptScope(null);
    for (const name of ['x', 'y', 'z']) scope.variableDefine(name, name);
    scope.variablesClear();
    expect(scope.variableHas('x')).toBe(false);
    expect([...scope.variablesVisible()]).toEqual([]);
    for (const name of ['z', 'x']) scope.variableDefine(name, name.toUpperCase());
    expect([...scope.variablesVisible()]).toEqual([
      ['z', 'Z'],
      ['x', 'X'],
    ]);
  });

  it('can be cleared when empty', () => {
    const scope = new SolidScriptScope(null);
    scope.variablesClear();
    expect(scope.variableGet('a')).toBeUndefined();
  });
});

describe('SolidScript per-item field reads', () => {
  it('reads each item, its number and the count for many items', () => {
    const list = Array.from({ length: 1000 }, (_value, index) => String(index)).join(', ');
    expect(
      printed(
        {
          command: 'filter_list',
          values: { list, where: '[=[$Item] == [$Index] and [$Count] == 1000 and [$Item] % 250 == 0]', into: 'Kept' },
        },
        { command: 'echo', values: { value: '[Kept]' } },
      ),
    ).toEqual(['[0, 250, 500, 750]']);
  });

  it('reads the variables of the current round, not of an earlier one', () => {
    expect(
      printed(
        { command: 'repeat', values: { variable: 'I', from: '1', to: '3' } },
        { command: 'filter_list', values: { list: '1, 2, 3, 4', where: '[=[$Item] > [I]]', into: 'Kept' } },
        { command: 'echo', values: { value: '[Kept.Count]' } },
        END,
      ),
    ).toEqual(['3', '2']);
  });

  it('gives a per-item read inside a call inside a per-item read its own items', () => {
    expect(
      printed(
        { command: 'function', values: { name: 'Above', parameters: 'N' } },
        {
          command: 'filter_list',
          values: { list: '1, 2, 3, 4, 5', where: '[=[$Item] > [$Local.N]]', into: '$Local.K' },
        },
        { command: 'return', values: { value: '[$Local.K.Count]' } },
        END,
        { command: 'filter_list', values: { list: '0, 2, 4, 6', where: '[=Above([$Item]) > [$Index]]', into: 'Kept' } },
        { command: 'echo', values: { value: '[Kept]' } },
      ),
    ).toEqual(['[0, 2]']);
  });

  it('runs a Function that reads per-item values from itself', () => {
    expect(
      printed(
        { command: 'function', values: { name: 'Deep', parameters: 'N' } },
        {
          command: 'filter_list',
          values: { list: '1, 2, 3', where: '[=[$Local.N] <= 0 or Deep([$Local.N] - 1) >= [$Item]]', into: '$Local.K' },
        },
        { command: 'return', values: { value: '[$Local.K.Count]' } },
        END,
        { command: 'echo', values: { value: '[=Deep(3)]' } },
      ),
    ).toEqual(['3']);
  });

  it('keeps no item variable after the line, and keeps finite numbers', () => {
    expect(
      printed(
        {
          command: 'filter_list',
          values: { list: '1, 2', where: '[=[$Item] / ([$Index] + 1) < 1e308]', into: 'Kept' },
        },
        { command: 'echo', values: { value: '[Kept]' } },
        { command: 'echo', values: { value: '[$Item]' } },
      ),
    ).toMatch(/\$Item/);
  });
});
