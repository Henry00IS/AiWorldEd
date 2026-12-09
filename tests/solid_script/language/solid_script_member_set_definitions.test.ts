import { describe, expect, it } from 'vitest';
import { solidScriptDocumentCreate, type SolidScriptLine } from '@/solid_script/document/solid_script_document.js';
import { solidScriptProgramRun } from '@/solid_script/language/solid_script_program.js';
import { SOLID_SCRIPT_MEMBER_DECLS } from '@/solid_script/language/solid_script_members.js';
import {
  SOLID_SCRIPT_SYSTEM_GLOBALS,
  SOLID_SCRIPT_SYSTEM_SELECTED,
} from '@/solid_script/language/solid_script_system.js';
import { solidScriptMemberWriteParse } from '@/solid_script/language/solid_script_name_rules.js';
import { solidScriptMemberNames } from '@/solid_script/language/solid_script_members.js';
import { solidScriptMemberSetState } from '@/solid_script/language/solid_script_member_writes.js';
import type { SolidScriptUseFacts } from '@/solid_script/language/solid_script_system.js';
import { solidScriptUseSolidOf } from './solid_script_use_solid.js';

interface Decl {
  plural: string;
  type: string;
  write?: string;
  readOnly?: string;
}

const DECLS = SOLID_SCRIPT_MEMBER_DECLS as unknown as Record<string, Record<string, Decl>>;
const line = (command: string, values: Record<string, string> = {}): SolidScriptLine => ({ command, values });

function cube(): [number, number, number][] {
  const corners: [number, number, number][] = [];
  for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) corners.push([x, y, z]);
  return corners;
}

const USE: SolidScriptUseFacts = {
  usage: 'Modifier',
  solids: [solidScriptUseSolidOf(cube()), solidScriptUseSolidOf(cube())],
  modes: ['Subtractive', 'Subtractive'],
  faces: 12,
  insertMode: 'Additive',
};

/** Lines that put one value of a kind into the variable V. */
const BUILD: Readonly<Record<string, SolidScriptLine[]>> = {
  Object: [line('cube', { into: 'V' })],
  Face: [line('cube', { into: 'O' }), line('variable', { name: 'V', value: '[O.Faces.First]' })],
  Edge: [line('cube', { into: 'O' }), line('variable', { name: 'V', value: '[O.Edges.First]' })],
  Vertex: [line('cube', { into: 'O' }), line('variable', { name: 'V', value: '[O.Vertices.First]' })],
  FaceCorner: [
    line('cube', { into: 'O' }),
    line('variable', { name: 'V', value: '[O.Faces.First.FaceCorners.First]' }),
  ],
  Vector: [line('variable', { name: 'V', value: '1, 2, 3' })],
};

/** A value to set a member of a type to. */
function sampleValue(decl: Decl, member: string): string {
  if (decl.write === 'mode') return 'Additive';
  if (decl.type === 'Vector') return '0.1, 0.2, 0.3';
  if (decl.type === 'Yes/No') return 'Yes';
  if (decl.type.includes('List')) return '[]';
  if (decl.type === 'Number') return '1';
  return member === 'Texture' ? 'brick' : 'x';
}

const members = Object.entries(DECLS).flatMap(([kind, table]) =>
  Object.entries(table).map(([member, decl]) => ({ kind, member, decl })),
);

describe('SolidScript member definitions say what a Set may write', () => {
  it('marks every member either writable or read-only with a reason, never both or neither', () => {
    const unmarked = members
      .filter(({ decl }) => (decl.write === undefined) === (decl.readOnly === undefined))
      .map(({ kind, member }) => `${kind}.${member}`);
    expect(unmarked).toEqual([]);
    const empty = members.filter(({ decl }) => decl.readOnly !== undefined && decl.readOnly.trim() === '');
    expect(empty).toEqual([]);
  });

  it('accepts a Set to every writable member name and refuses every read-only one', () => {
    for (const { kind, member, decl } of members) {
      if (decl.write === 'data' || decl.write === 'component') continue;
      for (const name of new Set([member, decl.plural])) {
        const write = solidScriptMemberWriteParse(`V.${name}`);
        if (decl.write !== undefined) {
          const singulars = members
            .filter((other) => other.decl.write !== undefined && other.member === name)
            .map((other) => other.decl.write);
          expect(write?.kind, `${kind}.${name}`).toBe(singulars[0] ?? decl.write);
        } else if (write !== null) {
          // The same name is writable on another kind, such as Vertex.Position.
          const elsewhere = members.some(
            (other) => other.decl.write !== undefined && [other.member, other.decl.plural].includes(name),
          );
          expect(elsewhere, `${kind}.${name}`).toBe(true);
        }
      }
    }
  });

  it('sets a vector component marked writable', () => {
    const result = solidScriptProgramRun(
      solidScriptDocumentCreate([
        ...BUILD['Vector']!,
        line('variable', { name: 'V.X', value: '7' }),
        line('echo', { value: '[V.X]' }),
      ]),
      {},
    );
    expect(result.error?.message ?? null).toBeNull();
    expect(result.messages).toEqual(['7']);
  });

  it('runs a Set to each writable member of a built value without a read-only error', () => {
    for (const { kind, member, decl } of members) {
      const build = BUILD[kind];
      if (!build || decl.write === undefined || decl.write === 'data') continue;
      const result = solidScriptProgramRun(
        solidScriptDocumentCreate([
          ...build,
          line('variable', { name: `V.${member}`, value: sampleValue(decl, member) }),
        ]),
        { use: USE },
      );
      expect(result.error?.message ?? '', `${kind}.${member}`).not.toMatch(/can only be read/);
    }
  });

  it('stops a Set to each read-only member of a built value', () => {
    for (const { kind, member, decl } of members) {
      const build = BUILD[kind];
      if (!build || decl.readOnly === undefined) continue;
      const result = solidScriptProgramRun(
        solidScriptDocumentCreate([
          ...build,
          line('variable', { name: `V.${member}`, value: sampleValue(decl, member) }),
        ]),
        { use: USE },
      );
      expect(result.error?.message ?? '', `${kind}.${member}`).not.toBe('');
    }
  });
});

describe('SolidScript system value definitions say what a Set may write through them', () => {
  const system = [...SOLID_SCRIPT_SYSTEM_SELECTED, ...SOLID_SCRIPT_SYSTEM_GLOBALS];

  it('lets Set write Mode through every system value that holds elements, and through no other', () => {
    for (const value of system) {
      const write = solidScriptMemberWriteParse(`$${value.name}.Mode`);
      if (value.holdsElements) expect(write?.kind, value.name).toBe('mode');
      else expect(write, value.name).toBeNull();
    }
  });

  it('runs a Set to each writable member through every system value that holds elements', () => {
    for (const value of system.filter((entry) => entry.holdsElements)) {
      for (const name of solidScriptMemberNames(value.type)) {
        const decl = Object.entries(DECLS[value.type.replace(/ List$/, '')] ?? DECLS['Object'] ?? {}).find(
          ([singular, entry]) => singular === name || entry.plural === name,
        )?.[1];
        if (!decl?.write || decl.write === 'data') continue;
        const result = solidScriptProgramRun(
          solidScriptDocumentCreate([
            line('input_objects'),
            line('variable', { name: `$${value.name}.${name}`, value: sampleValue(decl, name) }),
          ]),
          { use: USE },
        );
        expect(result.error?.message ?? '', `$${value.name}.${name}`).not.toMatch(/can only be read/);
      }
    }
  });

  it('refuses a Set to a member the held kind does not let a line write, such as Mode of faces', () => {
    for (const value of system.filter((entry) => entry.holdsElements)) {
      for (const name of solidScriptMemberNames(value.type)) {
        if (solidScriptMemberSetState(value.type, name).settable !== false) continue;
        const result = solidScriptProgramRun(
          solidScriptDocumentCreate([
            line('input_objects'),
            line('variable', { name: `$${value.name}.${name}`, value: '1' }),
          ]),
          { use: USE },
        );
        expect(result.error?.message ?? '', `$${value.name}.${name}`).not.toBe('');
      }
    }
  });

  it('stops a Set to a system value itself unless its definition lets Set replace it', () => {
    for (const value of system) {
      const result = solidScriptProgramRun(
        solidScriptDocumentCreate([line('variable', { name: `$${value.name}`, value: '[]' })]),
        { use: USE },
      );
      const message = result.error?.message ?? '';
      if (value.setValue) expect(message, value.name).not.toMatch(/can only be read/);
      else expect(message, value.name).toMatch(/can only be read/);
    }
  });
});
