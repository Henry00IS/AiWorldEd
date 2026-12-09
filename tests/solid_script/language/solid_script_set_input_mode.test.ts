import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import { solidScriptDocumentCreate, type SolidScriptLine } from '@/solid_script/document/solid_script_document.js';
import { solidScriptFileDecode, solidScriptFileEncode } from '@/solid_script/file/solid_script_file.js';
import { solidScriptProgramRun } from '@/solid_script/language/solid_script_program.js';
import {
  solidScriptSolidTreeBuild,
  type SolidScriptSolidTreeOptions,
} from '@/solid_script/language/solid_script_solid_tree.js';
import type { SolidScriptUseFacts } from '@/solid_script/language/solid_script_system.js';
import type { SolidScriptMode } from '@/solid_script/language/solid_script_mode.js';
import { solidScriptUseSolidOf } from './solid_script_use_solid.js';

const TREE: SolidScriptSolidTreeOptions = {
  offset: new THREE.Vector3(),
  worldToParent: new THREE.Matrix4(),
  operation: SolidOperation.Additive,
  namePrefix: '',
};

const line = (command: string, values: Record<string, string> = {}): SolidScriptLine => ({ command, values });

function cube(): [number, number, number][] {
  const corners: [number, number, number][] = [];
  for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) corners.push([x, y, z]);
  return corners;
}

function inputUse(words: readonly SolidScriptMode[]): SolidScriptUseFacts {
  return {
    usage: 'Modifier',
    solids: words.map(() => solidScriptUseSolidOf(cube())),
    modes: words,
    faces: words.length * 6,
    insertMode: 'Additive',
  };
}

function operationsOf(lines: readonly SolidScriptLine[], use: SolidScriptUseFacts): (SolidOperation | null)[] {
  const result = solidScriptProgramRun(solidScriptDocumentCreate(lines), { use });
  expect(result.error?.message ?? null).toBeNull();
  return solidScriptSolidTreeBuild(result.shapes, TREE).map((node) => (node.kind === 'brush' ? node.operation : null));
}

describe('Set $Input.Objects.Mode', () => {
  it.each<[SolidScriptMode, SolidOperation]>([
    ['Additive', SolidOperation.Additive],
    ['Subtractive', SolidOperation.Subtractive],
    ['Intersecting', SolidOperation.Intersecting],
  ])('changes every received brush to %s in the output', (mode, operation) => {
    const lines = [line('input_objects'), line('variable', { name: '$Input.Objects.Modes', value: mode })];
    expect(operationsOf(lines, inputUse(['Subtractive', 'Subtractive']))).toEqual([operation, operation]);
  });

  it('changes one received brush by item number', () => {
    const lines = [line('input_objects'), line('variable', { name: '$Input.Objects.Modes(1)', value: 'Intersecting' })];
    expect(operationsOf(lines, inputUse(['Additive', 'Additive']))).toEqual([
      SolidOperation.Additive,
      SolidOperation.Intersecting,
    ]);
  });

  it('reaches the received brushes passed on by a later Input Objects line', () => {
    const lines = [line('variable', { name: '$Input.Objects.Mode', value: 'Subtractive' }), line('input_objects')];
    expect(operationsOf(lines, inputUse(['Additive', 'Additive']))).toEqual([
      SolidOperation.Subtractive,
      SolidOperation.Subtractive,
    ]);
  });

  it('survives saving and loading the script file', async () => {
    const lines = [line('input_objects'), line('variable', { name: '$Input.Objects.Mode', value: 'Subtractive' })];
    const loaded = await solidScriptFileDecode(await solidScriptFileEncode(solidScriptDocumentCreate(lines)));
    const result = solidScriptProgramRun(loaded, { use: inputUse(['Additive', 'Additive']) });
    expect(result.error?.message ?? null).toBeNull();
    const ops = solidScriptSolidTreeBuild(result.shapes, TREE).map((node) =>
      node.kind === 'brush' ? node.operation : null,
    );
    expect(ops).toEqual([SolidOperation.Subtractive, SolidOperation.Subtractive]);
  });

  it('still stops Set on other built-in values', () => {
    for (const name of ['$Box.Mode', '$Script.Mode', '$Input.Min.Mode']) {
      const result = solidScriptProgramRun(solidScriptDocumentCreate([line('variable', { name, value: 'Additive' })]), {
        use: inputUse(['Additive']),
      });
      expect(result.error?.message ?? '', name).toMatch(/is a built-in value and can only be read/);
    }
  });
});
