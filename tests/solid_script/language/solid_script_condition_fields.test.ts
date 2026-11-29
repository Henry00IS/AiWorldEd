import { describe, expect, it } from 'vitest';
import { solidScriptCommands } from '@/solid_script/commands/solid_script_command_catalog.js';
import { solidScriptDocumentCreate, type SolidScriptLine } from '@/solid_script/document/solid_script_document.js';
import { solidScriptFieldMistakeOf } from '@/solid_script/language/solid_script_field_mistakes.js';
import { solidScriptFormulaBody, solidScriptFormulaStore } from '@/solid_script/language/solid_script_formula_field.js';
import { solidScriptProgramRun } from '@/solid_script/language/solid_script_program.js';

const line = (command: string, values: Record<string, string> = {}): SolidScriptLine => ({ command, values });
const set = (name: string, value: string): SolidScriptLine => line('variable', { name, value });
const echo = (value: string): SolidScriptLine => line('echo', { value });
const END = line('end');

/** Filter fields that every command may declare as a condition. */
const SOLID_SCRIPT_CONDITION_FIELDS = new Set(['where', 'cut', 'crease', 'weld', 'seams', 'pick']);

/**
 * Runs lines and returns printed text, or the error it stopped with.
 *
 * @param lines Lines to run.
 * @returns Messages, or one error message.
 */
function outcome(...lines: SolidScriptLine[]): string[] {
  const result = solidScriptProgramRun(solidScriptDocumentCreate(lines), {});
  return result.error ? [result.error.message] : result.messages;
}

/**
 * Counts the faces a Where condition keeps on a cube.
 *
 * @param where Select Faces Where text.
 * @returns Printed count, or the error.
 */
function selectedFaces(where: string): string[] {
  return outcome(
    line('cube', { size: '2, 2, 2' }),
    line('select_objects', { which: 'All' }),
    line('select_faces', { which: 'All', where }),
    echo('[=[$Selected.Faces.Count]]'),
  );
}

/**
 * Runs an If around a printed "in", after Width is 3 and Keep is Yes.
 *
 * @param condition If text.
 * @returns Printed text, or the error.
 */
function ifOutcome(condition: string): string[] {
  return outcome(set('Width', '3'), set('Keep', 'Yes'), line('if', { condition }), echo('in'), END);
}

/**
 * Filters Heights 1, 5, 2 with Where and prints Tall.
 *
 * @param where Filter List Where text.
 * @returns Printed list, or the error.
 */
function filtered(where: string): string[] {
  return outcome(
    set('Heights', '1, 5, 2'),
    line('filter_list', { list: '[Heights]', where, into: 'Tall' }),
    echo('[Tall]'),
  );
}

describe('Where and other filter fields are conditions', () => {
  it('declares every Where, Cut, Crease, Weld, Seams and Pick field as a condition', () => {
    const wrong: string[] = [];
    for (const command of solidScriptCommands) {
      const extra = command.id === 'select_shortest_paths' ? new Set(['start', 'end']) : new Set<string>();
      for (const parameter of command.parameters) {
        if (!SOLID_SCRIPT_CONDITION_FIELDS.has(parameter.key) && !extra.has(parameter.key)) continue;
        if (parameter.type !== 'condition') wrong.push(`${command.id}.${parameter.key}:${parameter.type}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('keeps the top face of a cube with a bare comparison, and with the old [= ] form', () => {
    expect(selectedFaces('[$Face.Normal.Y] > 0.5')).toEqual(['1']);
    expect(selectedFaces('[=[$Face.Normal.Y] > 0.5]')).toEqual(['1']);
  });

  it('reads a lone [Keep] variable, Yes and No, and true and false', () => {
    const withKeep = (value: string) =>
      outcome(
        set('Keep', value),
        line('cube', { size: '2, 2, 2' }),
        line('select_objects', { which: 'All' }),
        line('select_faces', { which: 'All', where: '[Keep]' }),
        echo('[=[$Selected.Faces.Count]]'),
      );
    expect(withKeep('Yes')).toEqual(['6']);
    expect(withKeep('No')).toEqual(['0']);
    expect(selectedFaces('Yes')).toEqual(['6']);
    expect(selectedFaces('No')).toEqual(['0']);
    expect(selectedFaces('true')).toEqual(['6']);
    expect(selectedFaces('false')).toEqual(['0']);
  });

  it('keeps every face when Where is left empty', () => {
    expect(selectedFaces('')).toEqual(['6']);
  });

  it('reads and, or, not, and Where helpers, bare or wrapped', () => {
    expect(selectedFaces('[$Face.Normal.Y] > 0.5 or [$Face.Normal.Y] < -0.5')).toEqual(['2']);
    expect(selectedFaces('not ([$Face.Normal.Y] > 0.5)')).toEqual(['5']);
    expect(selectedFaces('Facing([$Face.Normal], Vector(0, 1, 0))')).toEqual(['1']);
    expect(selectedFaces('[=Facing([$Face.Normal], Vector(0, 1, 0))]')).toEqual(['1']);
  });

  it('stops on a condition that cannot be read, with a clear message', () => {
    const [message] = outcome(
      set('Width', '3'),
      line('cube', { size: '2, 2, 2' }),
      line('select_objects', { which: 'All' }),
      line('select_faces', { which: 'All', where: 'Width > 1' }),
    );
    expect(message).toMatch(/^line 4: Where:/);
    expect(message).toContain('Did you mean to write [Width] > 1?');
  });

  it('reads per-item bindings on edges and vertices', () => {
    const edges = outcome(
      line('cube', { size: '2, 2, 2' }),
      line('select_objects', { which: 'All' }),
      line('select_edges', { which: 'All', where: '[$Edge.Length] > 0.5' }),
      echo('[=[$Selected.Edges.Count]]'),
    );
    expect(edges).toEqual(['12']);
    const vertices = outcome(
      line('cube', { size: '2, 2, 2' }),
      line('select_objects', { which: 'All' }),
      line('select_vertices', { which: 'All', where: '[$Y] > 0' }),
      echo('[=[$Selected.Vertices.Count]]'),
    );
    expect(vertices).toEqual(['4']);
  });

  it('filters a list and a For Each with a bare comparison, and with the old form', () => {
    expect(filtered('[$Item] > 2')).toEqual(['[5]']);
    expect(filtered('[=[$Item] > 2]')).toEqual(['[5]']);
    const each = (where: string) =>
      outcome(line('for_each', { variable: 'N', list: '5, 10, 15, 20', where }), echo('[N]'), END);
    expect(each('[$Item] > 10')).toEqual(['15', '20']);
    expect(each('[=[$Item] > 10]')).toEqual(['15', '20']);
  });

  it('splits Face Groups at Cut and keeps If Yes or No, bare or wrapped', () => {
    const groups = (cut: string) =>
      outcome(
        line('grid_mesh', { size: '3, 0, 3', columns: '3', rows: '1', anchor: 'Center, Center, Center' }),
        line('select_objects'),
        line('select_faces', { which: 'All' }),
        line('face_groups', { into: 'G', cut }),
        echo('[G.Count]'),
      );
    expect(groups('')).toEqual(['1']);
    expect(groups('abs([$Edge.Center.X] + 0.5) < 0.1')).toEqual(['2']);
    expect(groups('[=abs([$Edge.Center.X] + 0.5) < 0.1]')).toEqual(['2']);
    expect(ifOutcome('[Width] > 1')).toEqual(['in']);
    expect(ifOutcome('[=[Width] > 1]')).toEqual(['in']);
    expect(ifOutcome('Yes')).toEqual(['in']);
    expect(ifOutcome('No')).toEqual([]);
    expect(ifOutcome('[Keep]')).toEqual(['in']);
  });

  it('leaves stored [= ] condition text as it was until the formula is edited', () => {
    const stored = '[=[$Face.Normal.Y] > 0.5]';
    const bare = '[$Face.Normal.Y] > 0.5';
    expect(solidScriptFormulaBody('condition', stored)).toBe(bare);
    expect(solidScriptFormulaStore('condition', bare, stored)).toBe(stored);
    expect(solidScriptFormulaBody('condition', bare)).toBe(bare);
    expect(solidScriptFormulaStore('condition', '[$Face.Normal.Y] > 0.9', stored)).toBe('[$Face.Normal.Y] > 0.9');
  });

  it('hints a bare name in a Where the same way If hints one in its Condition', () => {
    const sees = (name: string) => name.toLowerCase() === 'width';
    const why = 'a formula reads every variable and system value in brackets';
    expect(solidScriptFieldMistakeOf({ type: 'condition' }, 'Width > 1', () => false, sees)).toBe(
      `${why}. Did you mean to write [Width] > 1?`,
    );
  });
});
