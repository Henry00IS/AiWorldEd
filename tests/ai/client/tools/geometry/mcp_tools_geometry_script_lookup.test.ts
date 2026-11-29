import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { SOLID_SCRIPT_EXAMPLES } from '@/solid_script/examples/solid_script_examples.js';
import { SOLID_SCRIPT_EDITOR_CLIPBOARD_FORMAT } from '@/solid_script/ui/solid_script_editor_clipboard.js';
import { solidScriptReference } from '@/solid_script/reference/solid_script_reference.js';
import { editorApiFixtureCreate } from '../../helpers_editor_api.js';
import { editorCleanup, editorFixture } from '../../../../solid_script/ui/solid_script_editor_fixture.js';

afterEach(() => editorCleanup());

describe('geometry_script_command_get and geometry_script_command_search', () => {
  it('returns a command by id or label, several at once, and names the ones it missed', () => {
    const { api } = editorApiFixtureCreate();
    const cube = api.invokeTool('geometry_script_command_get', { commands: 'cube' });
    expect(cube.ok, cube.message).toBe(true);
    expect(cube.data).toMatchObject({
      commands: [{ id: 'cube', label: 'Cube' }],
      missing: [],
    });
    const several = api.invokeTool('geometry_script_command_get', {
      commands: ['Scatter Inside', 'for_each', 'missing_block'],
    });
    expect(several.ok, several.message).toBe(true);
    const data = several.data as { commands: { id: string }[]; missing: string[] };
    expect(data.commands.map((command) => command.id)).toEqual(['scatter_inside', 'for_each']);
    expect(data.missing).toEqual(['missing_block']);
    const none = api.invokeTool('geometry_script_command_get', { commands: 'missing_block' });
    expect(none.ok).toBe(false);
    expect(none.message).toMatch(/unknown command missing_block/);
  });

  it('finds commands by words in their names or help', () => {
    const { api } = editorApiFixtureCreate();
    const found = api.invokeTool('geometry_script_command_search', { query: 'scatter' });
    expect(found.ok, found.message).toBe(true);
    const ids = (found.data as { commands: { id: string }[] }).commands.map((command) => command.id);
    expect(ids).toContain('scatter_inside');
    expect(api.invokeTool('geometry_script_command_search', { query: '   ' }).ok).toBe(false);
  });
});

describe('geometry_script_example_list and geometry_script_example_get', () => {
  it('lists the built-in examples and returns one by id or name with its lines', () => {
    const { api } = editorApiFixtureCreate();
    const listed = api.invokeTool('geometry_script_example_list', {});
    expect(listed.ok, listed.message).toBe(true);
    const examples = (listed.data as { examples: { id: string; name: string; lineCount: number }[] }).examples;
    expect(examples.map((example) => example.id)).toEqual(SOLID_SCRIPT_EXAMPLES.map((example) => example.id));
    expect(examples[0]).not.toHaveProperty('lines');
    const doorway = api.invokeTool('geometry_script_example_get', { example: 'doorway' });
    expect(doorway.ok, doorway.message).toBe(true);
    const byName = api.invokeTool('geometry_script_example_get', { example: 'Wall With a Doorway' });
    expect((doorway.data as { id: string; lines: unknown[] }).id).toBe('doorway');
    expect((doorway.data as { lines: unknown[] }).lines.length).toBeGreaterThan(0);
    expect((byName.data as { id: string }).id).toBe('doorway');
    expect(api.invokeTool('geometry_script_example_get', { example: 'no-such-example' }).ok).toBe(false);
  });
});

describe('geometry_script lines wrapper and the open editor', () => {
  it('accepts the clipboard wrapper or a bare list on preview, build and generator set', () => {
    const { api } = editorApiFixtureCreate();
    const lines = [{ command: 'cube', values: { size: '2, 2, 2' } }];
    const wrapped = { format: SOLID_SCRIPT_EDITOR_CLIPBOARD_FORMAT, lines };
    const preview = api.invokeTool('geometry_script_preview', { lines: wrapped });
    expect(preview.ok, preview.message).toBe(true);
    const built = api.invokeTool('geometry_script_build', { lines: wrapped, name: 'Wrapped Cube' });
    expect(built.ok, built.message).toBe(true);
    const created = api.invokeTool('solid_model_create', {});
    const modelId = (created.data as { modelId: string }).modelId;
    const generator = api.invokeTool('modifier_generator_create', { kind: 'solidScript', modelId });
    const objectId = JSON.stringify(generator.data).match(/"(?:objectId|id|uuid)":"([^"]+)"/)?.[1] ?? '';
    const set = api.invokeTool('geometry_script_generator_set', { objectId, lines: wrapped });
    expect(set.ok, set.message).toBe(true);
    expect((set.data as { solids: number }).solids).toBe(1);
    const wrong = api.invokeTool('geometry_script_preview', {
      lines: { format: 'not-this-format', lines },
    });
    expect(wrong.ok).toBe(false);
  });

  it('reads and replaces the script open in the editor, and fails when none is open', () => {
    const { api } = editorApiFixtureCreate();
    const closed = api.invokeTool('geometry_script_editor_get', {});
    expect(closed.ok).toBe(false);
    expect(closed.message).toMatch(/geometry_script_generator_get/);
    editorFixture([{ command: 'cube', values: { size: '1, 1, 1' } }]);
    const got = api.invokeTool('geometry_script_editor_get', {});
    expect(got.ok, got.message).toBe(true);
    expect(got.data).toMatchObject({ name: 'Test Script', solids: 1 });
    const set = api.invokeTool('geometry_script_editor_set', {
      name: 'Open Cube',
      lines: [{ command: 'cube', values: { size: '2, 2, 2' } }],
    });
    expect(set.ok, set.message).toBe(true);
    expect(set.data).toMatchObject({ name: 'Open Cube', solids: 1 });
    expect((set.data as { lines: { listed: string }[] }).lines[0]?.listed).toContain('2, 2, 2');
  });
});

describe('geometry_script_preview and geometry_script_build feedback', () => {
  it('returns warnings, Echo text, debug text and the bounds of solids', () => {
    const { api } = editorApiFixtureCreate();
    const lines = [
      { command: 'cube', values: { size: '2, 2, 2' } },
      { command: 'echo', values: { value: 'Hello' } },
      { command: 'warn', values: { text: 'Too wide' } },
      { command: 'debug_text', values: { text: 'Width 2', at: '0, 1, 0' } },
    ];
    const preview = api.invokeTool('geometry_script_preview', { lines });
    expect(preview.ok, preview.message).toBe(true);
    expect(preview.data).toMatchObject({
      messages: ['Hello'],
      warnings: [{ text: 'Too wide' }],
      debug: [{ text: 'Width 2' }],
    });
    const tree = (preview.data as { tree: { solid: string; min: number[]; max: number[]; center: number[] }[] }).tree;
    expect(tree[0]?.solid).toMatch(/cube/i);
    expect(tree[0]?.min).toEqual([-1, -1, -1]);
    expect(tree[0]?.max).toEqual([1, 1, 1]);
    const built = api.invokeTool('geometry_script_build', { lines, name: 'Checked Cube' });
    expect(built.ok, built.message).toBe(true);
    expect(built.data).toMatchObject({
      messages: ['Hello'],
      warnings: [{ text: 'Too wide' }],
      debug: [{ text: 'Width 2' }],
    });
    const brush = (built.data as { brushes: { min: number[]; max: number[] }[] }).brushes[0];
    expect(brush?.min).toEqual([-1, -1, -1]);
    expect(brush?.max).toEqual([1, 1, 1]);
  });
});

describe('Solid Script formula ranges and list comprehensions', () => {
  it('documents a range and a list comprehension in the reference, the manual and the README', () => {
    const reference = solidScriptReference();
    const manual = readFileSync('documentation/solidscript.md', 'utf8');
    const readme = readFileSync('src/ai/README.md', 'utf8');
    for (const text of [reference, manual, readme]) {
      expect(text).toContain('[0:2]');
      expect(text).toContain('[0:2:10]');
      expect(text).toContain('[for (i = [0:2]) i * 2]');
    }
    expect(reference).toMatch(/\$Input\.Faces[\s\S]{0,80}Number/);
  });
});
