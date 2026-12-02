import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { EditorWindow } from '@/editor/window/editor_window.js';
import { GeneratorTool } from '@/editor/tools/generator/generator_tool.js';
import { BoundsTool } from '@/editor/tools/bounds_tool.js';
import { pathEditSelect } from '@/path/edit/path_edit_selection.js';
import { managerMouseCursor } from '@/input/manager_mouse_cursor.js';
import { click, railPath, setup } from './generator_tool_harness.js';

/**
 * Returns whether the editor is in the Generator tool.
 *
 * @param editor Editor window.
 * @returns True in the Generator tool.
 */
function editing(editor: EditorWindow): boolean {
  return editor.activeTool instanceof GeneratorTool;
}

/**
 * Returns the shown Edit button, or null.
 *
 * @returns Button element or null.
 */
function editButton(): HTMLElement | null {
  const buttons = [...document.querySelectorAll<HTMLElement>('[aria-label="Edit Widgets"]')];
  return buttons.find((button) => !button.hidden) ?? null;
}

/**
 * Returns the shown path bar, or null.
 *
 * @returns Bar element.
 */
function bar(): HTMLElement | null {
  const shown = [...document.querySelectorAll<HTMLElement>('[role="toolbar"]')].filter(
    (each) => each.style.display !== 'none',
  );
  return shown[0] ?? null;
}

/**
 * Presses Escape and draws the next frame.
 *
 * @param editor Editor window.
 */
function escape(editor: EditorWindow): void {
  editor.onKeyDown('Escape', new KeyboardEvent('keydown', { code: 'Escape' }));
  editor.onRepaint();
}

/**
 * Starts in Bounds with a Path object selected and its path ready.
 *
 * @returns Setup parts.
 */
function pathObjectSetup() {
  const parts = setup(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
  parts.state.paths = [railPath()];
  parts.state.pathOnly = true;
  parts.editor.onRepaint();
  return parts;
}

/**
 * Clicks Edit at the centre of the selected object.
 *
 * @param editor Editor window.
 */
async function pressEdit(editor: EditorWindow): Promise<void> {
  await click(editor, [100, 50], [100, 50]);
  editor.onRepaint();
}

afterEach(() => {
  vi.restoreAllMocks();
  pathEditSelect(null);
  managerMouseCursor.reset();
  document.body.replaceChildren();
});

describe('Selecting a Path object', () => {
  it('stays in Bounds and shows the Edit button at its centre', () => {
    const { editor } = pathObjectSetup();
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
    expect(editButton()?.textContent).toBe('Edit');
    expect(bar()).toBeNull();
  });

  it('enters the path tools only when Edit is clicked, and shows the bar at once', async () => {
    const { editor } = pathObjectSetup();
    await pressEdit(editor);
    expect(editing(editor)).toBe(true);
    expect(bar()).not.toBeNull();
    expect(editButton()).toBeNull();
  });

  it('returns to Bounds on Escape and stays there if the Path object is picked again', async () => {
    const { editor, state } = pathObjectSetup();
    await pressEdit(editor);
    escape(editor);
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
    expect(editButton()?.textContent).toBe('Edit');
    expect(bar()).toBeNull();
    state.picks++;
    editor.onRepaint();
    editor.onRepaint();
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
    const path = state.selected;
    state.selected = null;
    state.pathOnly = false;
    editor.onRepaint();
    state.selected = path;
    state.pathOnly = true;
    state.picks++;
    editor.onRepaint();
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
    expect(editButton()).not.toBeNull();
  });

  it('enters again only when Edit is clicked after Escape', async () => {
    const { editor } = pathObjectSetup();
    await pressEdit(editor);
    escape(editor);
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
    await pressEdit(editor);
    expect(editing(editor)).toBe(true);
    expect(bar()).not.toBeNull();
  });

  it('leaves other objects with an edit mode to the Edit button', () => {
    const { editor, state } = setup(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
    state.paths = [railPath()];
    editor.onRepaint();
    editor.onRepaint();
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
    expect(editButton()).not.toBeNull();
  });

  it('returns to the usual view when anything else is selected', async () => {
    const { editor, state } = pathObjectSetup();
    await pressEdit(editor);
    state.selected = null;
    state.pathOnly = false;
    editor.onRepaint();
    editor.onRepaint();
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
    expect(
      [...document.querySelectorAll<HTMLElement>('[role="toolbar"]')].every((each) => each.style.display === 'none'),
    ).toBe(true);
  });

  it('stays in Bounds after Escape when a pick leaves something else selected', async () => {
    const { editor, state } = pathObjectSetup();
    await pressEdit(editor);
    escape(editor);
    state.selected = new THREE.Object3D();
    state.pathOnly = false;
    state.picks++;
    editor.onRepaint();
    editor.onRepaint();
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
  });

  it('picks what lies under a click on empty space, but not under a click on the path', async () => {
    const { editor, host } = pathObjectSetup();
    await pressEdit(editor);
    vi.mocked(host.pickEditable).mockClear();
    await click(editor, [150, 50], [150, 50]);
    await click(editor, [125, 50], [125, 50]);
    expect(host.pickEditable).not.toHaveBeenCalled();
    await click(editor, [20, 90], [20, 90]);
    expect(host.pickEditable).toHaveBeenCalledWith(20, 90);
  });
});

describe('Selecting a Solid Script with a path', () => {
  it('stays in Bounds until Edit, and hides the bar until a point is picked', async () => {
    const { editor, state } = setup(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
    state.paths = [railPath()];
    editor.onRepaint();
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
    expect(editButton()).not.toBeNull();
    expect(bar()).toBeNull();
    await pressEdit(editor);
    expect(editing(editor)).toBe(true);
    expect(bar()).toBeNull();
    await click(editor, [150, 50], [150, 50]);
    editor.onRepaint();
    expect(bar()).not.toBeNull();
    escape(editor);
    expect(editing(editor)).toBe(true);
    expect(bar()).toBeNull();
    escape(editor);
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
    expect(editButton()).not.toBeNull();
  });
});
