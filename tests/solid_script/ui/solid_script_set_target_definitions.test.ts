import { describe, expect, it } from 'vitest';
import { solidScriptDocumentCreate } from '@/solid_script/document/solid_script_document.js';
import { solidScriptDocumentNames } from '@/solid_script/document/solid_script_document_names.js';
import {
  solidScriptSuggestionContext,
  solidScriptSuggestions,
  type SolidScriptSuggestionScope,
} from '@/solid_script/ui/solid_script_suggestions.js';
import { solidScriptCommandFind } from '@/solid_script/commands/solid_script_command_catalog.js';
import { solidScriptConfiguratorFieldBuild } from '@/solid_script/ui/solid_script_configurator_fields.js';
import { SOLID_SCRIPT_MEMBER_DECLS, solidScriptMemberNames } from '@/solid_script/language/solid_script_members.js';
import {
  SOLID_SCRIPT_SYSTEM_GLOBALS,
  SOLID_SCRIPT_SYSTEM_SELECTED,
} from '@/solid_script/language/solid_script_system.js';
import { solidScriptMemberSetState } from '@/solid_script/language/solid_script_member_writes.js';

interface Decl {
  plural: string;
  type: string;
  write?: string;
  readOnly?: string;
}

const DECLS = SOLID_SCRIPT_MEMBER_DECLS as unknown as Record<string, Record<string, Decl>>;

/**
 * How a Set target names one value of each kind, built by a Cube line: the
 * variable itself, or one item of one of its lists.
 */
const OWNERS: Readonly<Record<string, { owner: string; kind: string }>> = {
  Object: { owner: 'O', kind: 'Object' },
  Face: { owner: 'O.Faces.First', kind: 'Face' },
  Edge: { owner: 'O.Edges.First', kind: 'Edge' },
  Vertex: { owner: 'O.Vertices.First', kind: 'Vertex' },
  FaceCorner: { owner: 'O.Faces.First.FaceCorners.First', kind: 'FaceCorner' },
};

const SCRIPT = solidScriptDocumentCreate([{ command: 'cube', values: { into: 'O' } }]);

/** Members the Set Variable field offers after a typed path. */
function offered(prefix: string): string[] {
  const scope = {
    names: solidScriptDocumentNames(SCRIPT),
    extra: [],
    words: [],
    paths: true,
  } as SolidScriptSuggestionScope;
  const context = solidScriptSuggestionContext(prefix, prefix.length, true);
  return solidScriptSuggestions(context, scope).map((entry) => entry.label.slice(prefix.length));
}

/** Problem the Set Variable field shows for a target. */
function problem(text: string): string {
  const parameter = solidScriptCommandFind('variable')!.parameters.find((entry) => entry.key === 'name')!;
  return solidScriptConfiguratorFieldBuild(parameter, text, () => {}).problem();
}

describe('The Set Variable field follows the member definitions', () => {
  for (const [label, { owner, kind }] of Object.entries(OWNERS)) {
    it(`offers each member of ${label} as a Set target only when the definitions let a Set write through it`, () => {
      const listed = offered(`${owner}.`);
      for (const name of solidScriptMemberNames(kind)) {
        const state = solidScriptMemberSetState(kind, name);
        if (state.settable === null) continue;
        expect(listed.includes(name), `${owner}.${name} offered: ${listed.join(', ')}`).toBe(state.settable);
      }
    });

    it(`accepts each member of ${label} in the Set Variable field only when the definitions let a Set write it`, () => {
      for (const name of solidScriptMemberNames(kind)) {
        const decl = Object.entries(DECLS[kind] ?? {}).find(
          ([singular, entry]) => singular === name || entry.plural === name,
        )?.[1];
        if (!decl || decl.write === 'data') continue;
        const shown = problem(`${owner}.${name}`);
        if (decl.write !== undefined) expect(shown, `${owner}.${name}`).toBe('');
        else expect(shown, `${owner}.${name}`).toMatch(/can only be read/);
      }
    });
  }
});

describe('The Set Variable field follows the system value definitions', () => {
  const system = [...SOLID_SCRIPT_SYSTEM_SELECTED, ...SOLID_SCRIPT_SYSTEM_GLOBALS];

  it('accepts a Set to each system value itself only when its definition lets Set replace it', () => {
    for (const value of system) {
      const shown = problem(`$${value.name}`);
      if (value.setValue) expect(shown, value.name).toBe('');
      else expect(shown, value.name).not.toBe('');
    }
  });
});

describe('The Set Variable field names why a built-in value cannot be set', () => {
  it('says a built-in value can only be read unless its definition lets Set replace it', () => {
    const system = [...SOLID_SCRIPT_SYSTEM_SELECTED, ...SOLID_SCRIPT_SYSTEM_GLOBALS];
    for (const value of system) {
      const shown = problem(`$${value.name}`);
      if (value.setValue) expect(shown, value.name).toBe('');
      else expect(shown, value.name).toContain('built-in value and can only be read');
    }
  });
});

describe('The Set Variable field keeps writes that pass through an owner of the writable member', () => {
  it('accepts Positions through faces, edges and objects, and refuses it on face corners with the reason', () => {
    for (const name of ['O.Faces.Positions', 'O.Edges.Positions(0)', 'O.Positions', 'O.Faces.First.Vertices.Positions'])
      expect(problem(name), name).toBe('');
    expect(problem('O.Faces.First.FaceCorners.First.Position')).toContain('set Vertex.Position instead');
    expect(problem('O.Faces.First.FaceCorners.Positions')).toContain('set Vertex.Position instead');
  });
});
