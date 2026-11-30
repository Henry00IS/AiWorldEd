import { afterEach, describe, expect, it } from 'vitest';
import { solidScriptEditorCurrentGet } from '@/solid_script/ui/solid_script_editor_open.js';
import {
  chip,
  CUBE_SPHERE,
  doubleClick,
  editorCleanup,
  editorFixture,
  find,
  type,
} from './solid_script_editor_fixture.js';

afterEach(editorCleanup);

/**
 * Dispatches Escape from an element and returns whether the event kept bubbling
 * past the editor.
 *
 * @param target Focused element receiving Escape.
 * @returns True if the event reached document.
 */
function pressEscape(target: HTMLElement): boolean {
  let reachedDocument = false;
  const onDoc = (event: KeyboardEvent) => {
    if (event.key === 'Escape') reachedDocument = true;
  };
  document.addEventListener('keydown', onDoc);
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  document.removeEventListener('keydown', onDoc);
  return reachedDocument;
}

describe('SolidScript editor Escape handling', () => {
  it('closes the Solid Script editor when Escape is pressed on a line', () => {
    editorFixture(CUBE_SPHERE);
    const line = chip(0);
    line.focus();
    const reachedDocument = pressEscape(line);
    expect(reachedDocument).toBe(false);
    expect(solidScriptEditorCurrentGet()).toBeNull();
    expect(document.querySelector('[data-solid-script-editor]')).toBeNull();
  });

  it('closes only the inner configurator when Escape is pressed inside it', () => {
    editorFixture(CUBE_SPHERE);
    chip(0).focus();
    doubleClick(chip(0));
    const configurator = find('[data-solid-script-configurator="cube"]');
    const sizeInput = find<HTMLInputElement>('[data-solid-script-configurator="cube"] input[aria-label="Size"]');
    sizeInput.focus();
    pressEscape(sizeInput);
    expect(configurator.isConnected).toBe(false);
    expect(solidScriptEditorCurrentGet()).not.toBeNull();
    expect(document.querySelector('[data-solid-script-editor]')).not.toBeNull();

    // A second Escape on the editor itself closes it.
    chip(0).focus();
    pressEscape(chip(0));
    expect(solidScriptEditorCurrentGet()).toBeNull();
  });

  it('closes only the formula window on Escape, leaving the configurator and editor open', () => {
    editorFixture([{ command: 'select_faces', values: { which: 'All', where: '' } }]);
    chip(0).focus();
    doubleClick(chip(0));
    const configurator = find('[data-solid-script-configurator="select_faces"]');
    find<HTMLButtonElement>(
      '[data-solid-script-configurator="select_faces"] button[aria-label="Build Where from blocks"]',
    ).click();
    const formulaWindow = find('[data-solid-script-formula]');
    pressEscape(formulaWindow);
    expect(formulaWindow.isConnected).toBe(false);
    expect(configurator.isConnected).toBe(true);
    expect(solidScriptEditorCurrentGet()).not.toBeNull();
  });

  it('closes only the autocomplete suggestion popup on Escape inside a configurator field', () => {
    editorFixture([{ command: 'input', values: { name: 'width', type: 'Number', default: '2' } }, ...CUBE_SPHERE]);
    chip(1).focus();
    doubleClick(chip(1));
    const sizeInput = find<HTMLInputElement>('[data-solid-script-configurator="cube"] input[aria-label="Size"]');
    sizeInput.focus();
    type(sizeInput, '[');
    sizeInput.setSelectionRange(1, 1);
    sizeInput.click();
    const suggestions = find('[role="listbox"][aria-label="Suggestions"]');
    expect(suggestions.isConnected).toBe(true);
    pressEscape(sizeInput);
    expect(suggestions.isConnected).toBe(false);
    expect(find('[data-solid-script-configurator="cube"]').isConnected).toBe(true);
    expect(solidScriptEditorCurrentGet()).not.toBeNull();
  });

  it('clears the palette search first on Escape, then closes the editor on the next Escape', () => {
    editorFixture(CUBE_SPHERE);
    const search = find<HTMLInputElement>('[data-solid-script-editor] input[type="search"][aria-label*="Search"]');
    search.focus();
    type(search, 'sphere');
    pressEscape(search);
    expect(search.value).toBe('');
    expect(solidScriptEditorCurrentGet()).not.toBeNull();
    pressEscape(search);
    expect(solidScriptEditorCurrentGet()).toBeNull();
  });

  it('ignores closed toolbar role="menu" dropdowns when deciding whether to close on Escape', () => {
    const closedToolbarMenu = document.createElement('div');
    closedToolbarMenu.className = 'editor-toolbar-dropdown-menu';
    closedToolbarMenu.setAttribute('role', 'menu');
    closedToolbarMenu.style.display = 'none';
    document.body.appendChild(closedToolbarMenu);
    try {
      editorFixture(CUBE_SPHERE);
      chip(0).focus();
      pressEscape(chip(0));
      expect(solidScriptEditorCurrentGet()).toBeNull();
    } finally {
      closedToolbarMenu.remove();
    }
  });

  it('keeps the editor open when a visible popup menu is open', () => {
    const openMenu = document.createElement('div');
    openMenu.setAttribute('role', 'menu');
    openMenu.style.display = 'block';
    document.body.appendChild(openMenu);
    try {
      editorFixture(CUBE_SPHERE);
      chip(0).focus();
      pressEscape(chip(0));
      expect(solidScriptEditorCurrentGet()).not.toBeNull();
    } finally {
      openMenu.remove();
    }
  });
});
