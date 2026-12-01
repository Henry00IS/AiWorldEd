import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import { solidScriptDocumentCreate } from '@/solid_script/document/solid_script_document.js';
import { solidScriptEditorCurrentGet, solidScriptEditorOpen } from '@/solid_script/ui/solid_script_editor_open.js';
import { editorCleanup, scriptKey } from './solid_script_editor_fixture.js';
import {
  joinerGenerator,
  joinerRebuild,
  joinerTarget,
  sharedGenerator,
  sharedScript,
  sharedSync,
  type SharedGenerator,
} from './solid_script_editor_shared_fixture.js';

/** Longer than the editor takes to notice a change, several times over. */
const WAIT_MS = 2000;

/**
 * Opens the joiner's editor on its current copy of the generator.
 *
 * @param shared Shared level.
 * @returns The copy the editor opened on.
 */
function joinerOpen(shared: SharedGenerator) {
  const copy = joinerGenerator(shared);
  if (!copy) throw new Error('Expected the joiner copy');
  solidScriptEditorOpen(joinerTarget(shared, copy));
  return copy;
}

/**
 * Returns whether the editor window is on the page.
 *
 * @returns True while it is open.
 */
function editorShown(): boolean {
  return document.querySelector('[data-solid-script-editor]') !== null && solidScriptEditorCurrentGet() !== null;
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  editorCleanup();
  vi.useRealTimers();
});

describe('Solid Script editor in a shared level', () => {
  it('stays open when the shared session rebuilds the generator as a fresh copy', () => {
    const shared = sharedGenerator();
    const first = joinerOpen(shared);
    joinerRebuild(shared);
    const copy = joinerGenerator(shared);
    expect(copy).toBeDefined();
    expect(copy).not.toBe(first);
    vi.advanceTimersByTime(WAIT_MS);
    expect(editorShown()).toBe(true);
    expect(solidScriptEditorCurrentGet()?.generator().node).toBe(copy);
  });

  it('stores edits made after the rebuild on the copy in the level', () => {
    const shared = sharedGenerator();
    const first = joinerOpen(shared);
    joinerRebuild(shared);
    vi.advanceTimersByTime(WAIT_MS);
    solidScriptEditorCurrentGet()?.scriptSet(solidScriptDocumentCreate([{ command: 'sphere' }], 'Edited'));
    const copy = joinerGenerator(shared)!;
    expect(sharedScript(copy, shared.stepId).blocks.map((block) => block.command)).toEqual(['sphere']);
    expect(sharedScript(first, shared.stepId).blocks.map((block) => block.command)).toEqual(['cube']);
    expect(editorShown()).toBe(true);
  });

  it('stores an edit made right after the rebuild, before the editor noticed it', () => {
    const shared = sharedGenerator();
    joinerOpen(shared);
    joinerRebuild(shared);
    solidScriptEditorCurrentGet()?.scriptSet(solidScriptDocumentCreate([{ command: 'cylinder' }], 'Quick'));
    expect(editorShown()).toBe(true);
    const commands = sharedScript(joinerGenerator(shared)!, shared.stepId).blocks.map((block) => block.command);
    expect(commands).toEqual(['cylinder']);
  });

  it('keeps the script history across a rebuild, so Undo still works', () => {
    const shared = sharedGenerator();
    joinerOpen(shared);
    solidScriptEditorCurrentGet()?.scriptSet(solidScriptDocumentCreate([{ command: 'sphere' }], 'Edited'));
    joinerRebuild(shared);
    vi.advanceTimersByTime(WAIT_MS);
    scriptKey('z');
    const commands = sharedScript(joinerGenerator(shared)!, shared.stepId).blocks.map((block) => block.command);
    expect(commands).toEqual(['cube']);
    expect(editorShown()).toBe(true);
  });

  it('stays open through several rebuilds in a row, about a second apart', () => {
    const shared = sharedGenerator();
    joinerOpen(shared);
    for (let round = 0; round < 5; round++) {
      joinerRebuild(shared);
      vi.advanceTimersByTime(1000);
      expect(editorShown()).toBe(true);
    }
    expect(solidScriptEditorCurrentGet()?.generator().node).toBe(joinerGenerator(shared));
  });

  it('stays open when the room sends the whole level again, as after reconnecting', () => {
    const shared = sharedGenerator();
    joinerOpen(shared);
    shared.joiner.snapshotApply(JSON.parse(JSON.stringify(shared.owner.snapshotStates())));
    vi.advanceTimersByTime(WAIT_MS);
    expect(editorShown()).toBe(true);
    expect(solidScriptEditorCurrentGet()?.generator().node).toBe(joinerGenerator(shared));
  });

  it('follows script edits of another user that arrive after a rebuild', () => {
    const shared = sharedGenerator();
    joinerOpen(shared);
    joinerRebuild(shared);
    vi.advanceTimersByTime(WAIT_MS);
    const script = solidScriptDocumentCreate([{ command: 'sphere' }, { command: 'cube' }], 'Remote');
    const stack = ModifierVolume.read(shared.node);
    stack.modifiers[0]!.parameters['script'] = script;
    ModifierVolume.write(shared.node, stack);
    sharedSync(shared);
    vi.advanceTimersByTime(WAIT_MS);
    expect(editorShown()).toBe(true);
    expect(document.querySelectorAll('[data-solid-script-editor] [data-line]').length).toBeGreaterThanOrEqual(2);
  });

  it('opening the editor again with the replaced generator keeps the open editor', () => {
    const shared = sharedGenerator();
    const first = joinerOpen(shared);
    const editor = solidScriptEditorCurrentGet();
    joinerRebuild(shared);
    solidScriptEditorOpen(joinerTarget(shared, first));
    vi.advanceTimersByTime(WAIT_MS);
    expect(solidScriptEditorCurrentGet()).toBe(editor);
    expect(editorShown()).toBe(true);
  });

  it('closes when another user deletes the generator', () => {
    const shared = sharedGenerator();
    joinerOpen(shared);
    shared.owner.world.remove(shared.node);
    sharedSync(shared);
    expect(joinerGenerator(shared)).toBeUndefined();
    vi.advanceTimersByTime(WAIT_MS);
    expect(editorShown()).toBe(false);
  });

  it('closes when another user removes the script from the generator', () => {
    const shared = sharedGenerator();
    joinerOpen(shared);
    ModifierVolume.write(shared.node, { modifiers: [] });
    sharedSync(shared);
    vi.advanceTimersByTime(WAIT_MS);
    expect(editorShown()).toBe(false);
  });

  it('closes when the generator is deleted and a rebuild follows', () => {
    const shared = sharedGenerator();
    joinerOpen(shared);
    shared.owner.world.remove(shared.node);
    sharedSync(shared);
    joinerRebuild(shared);
    vi.advanceTimersByTime(WAIT_MS);
    expect(editorShown()).toBe(false);
  });
});
