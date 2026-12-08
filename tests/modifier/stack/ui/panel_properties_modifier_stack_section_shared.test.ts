import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandStack } from '@/commands/command_stack.js';
import { PanelPropertiesModifierStackSection } from '@/modifier/stack/ui/panel_properties_modifier_stack_section.js';
import { solidScriptEditorCurrentGet } from '@/solid_script/ui/solid_script_editor_open.js';
import { editorCleanup, tool } from '../../../solid_script/ui/solid_script_editor_fixture.js';
import {
  joinerGenerator,
  joinerRebuild,
  sharedGenerator,
  type SharedGenerator,
} from '../../../solid_script/ui/solid_script_editor_shared_fixture.js';

/**
 * Shows the joiner's generator in the inspector.
 *
 * @param shared Shared level.
 * @returns Inspector section.
 */
function inspectorOfJoiner(shared: SharedGenerator): PanelPropertiesModifierStackSection {
  const section = new PanelPropertiesModifierStackSection(
    () => document.createElement('section'),
    (title) => Object.assign(document.createElement('header'), { textContent: title }),
  );
  section.setCommandStack(new CommandStack(32));
  document.body.appendChild(section.getElement());
  section.updateFromObjects([joinerGenerator(shared)!]);
  return section;
}

/** Clicks Edit Script and waits until the editor opened. */
async function editScript(): Promise<void> {
  tool('Edit Script').click();
  await vi.dynamicImportSettled();
}

beforeEach(() => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] }));
afterEach(() => {
  editorCleanup();
  vi.useRealTimers();
});

describe('generator inspector in a shared level', () => {
  it('opens a script editor that stays open after the shared session rebuilt the generator', async () => {
    const shared = sharedGenerator();
    const section = inspectorOfJoiner(shared);
    joinerRebuild(shared);
    const copy = joinerGenerator(shared)!;
    // The selection follows the fresh copy, which has the same id.
    section.updateFromObjects([copy]);
    await editScript();
    vi.advanceTimersByTime(2000);
    expect(solidScriptEditorCurrentGet()?.generator().node).toBe(copy);
    expect(document.querySelector('[data-solid-script-editor]')).not.toBeNull();
  });

  it('keeps the editor open when it is opened again and again on the fresh copy', async () => {
    const shared = sharedGenerator();
    const section = inspectorOfJoiner(shared);
    joinerRebuild(shared);
    section.updateFromObjects([joinerGenerator(shared)!]);
    for (let round = 0; round < 3; round++) {
      await editScript();
      vi.advanceTimersByTime(1000);
      expect(document.querySelector('[data-solid-script-editor]')).not.toBeNull();
    }
  });

  it('keeps its cards when the same generator is shown again', () => {
    const shared = sharedGenerator();
    const section = inspectorOfJoiner(shared);
    const button = tool('Edit Script');
    section.updateFromObjects([joinerGenerator(shared)!]);
    section.refresh();
    expect(tool('Edit Script')).toBe(button);
  });

  it('builds new cards for the fresh copy of a generator', () => {
    const shared = sharedGenerator();
    const section = inspectorOfJoiner(shared);
    const button = tool('Edit Script');
    joinerRebuild(shared);
    section.updateFromObjects([joinerGenerator(shared)!]);
    expect(tool('Edit Script')).not.toBe(button);
    expect(document.querySelectorAll('button').length).toBeGreaterThan(0);
  });
});
