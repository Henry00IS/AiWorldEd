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
 * Presses Escape.
 *
 * @param editor Editor window.
 */
function escape(editor: EditorWindow): void {
  editor.onKeyDown('Escape', new KeyboardEvent('keydown', { code: 'Escape' }));
  editor.onRepaint();
}

/**
 * Starts in Bounds with nothing selected and the path of a Path object ready.
 *
 * @returns Setup parts.
 */
function pathObjectSetup() {
  const parts = setup(null);
  parts.state.paths = [railPath()];
  return parts;
}

afterEach(() => {
  vi.restoreAllMocks();
  pathEditSelect(null);
  managerMouseCursor.reset();
  document.body.replaceChildren();
});

describe('Selecting a Path object', () => {
  it('enters the path tools at once', () => {
    const { editor, state } = pathObjectSetup();
    state.selected = new THREE.Object3D();
    state.pathOnly = true;
    editor.onRepaint();
    expect(editing(editor)).toBe(true);
    editor.onRepaint();
    expect(document.querySelector('[role="toolbar"]')).not.toBeNull();
  });

  it('stays in Bounds after Escape until another object is selected', () => {
    const { editor, state } = pathObjectSetup();
    state.selected = new THREE.Object3D();
    state.pathOnly = true;
    editor.onRepaint();
    escape(editor);
    editor.onRepaint();
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
    state.selected = new THREE.Object3D();
    editor.onRepaint();
    expect(editing(editor)).toBe(true);
  });

  it('enters again when the same Path object is selected again after something else', () => {
    const { editor, state } = pathObjectSetup();
    const path = new THREE.Object3D();
    state.selected = path;
    state.pathOnly = true;
    editor.onRepaint();
    escape(editor);
    state.selected = null;
    state.pathOnly = false;
    editor.onRepaint();
    state.selected = path;
    state.pathOnly = true;
    editor.onRepaint();
    expect(editing(editor)).toBe(true);
  });

  it('leaves other objects with an edit mode to the Edit button', () => {
    const { editor, state } = pathObjectSetup();
    state.selected = new THREE.Object3D();
    editor.onRepaint();
    editor.onRepaint();
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
  });

  it('returns to the usual view when anything else is selected', () => {
    const { editor, state } = pathObjectSetup();
    state.selected = new THREE.Object3D();
    state.pathOnly = true;
    editor.onRepaint();
    state.selected = null;
    state.pathOnly = false;
    editor.onRepaint();
    editor.onRepaint();
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
    expect(
      [...document.querySelectorAll<HTMLElement>('[role="toolbar"]')].every((bar) => bar.style.display === 'none'),
    ).toBe(true);
  });

  it('stays in Bounds after Escape from a Path object entered with Edit or another tool', async () => {
    const { editor, state } = setup(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
    state.paths = [railPath()];
    await click(editor, [100, 50], [100, 50]);
    state.pathOnly = true;
    editor.onRepaint();
    escape(editor);
    editor.onRepaint();
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
  });

  it('picks what lies under a click on empty space, but not under a click on the path', async () => {
    const { editor, host, state } = setup(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
    state.paths = [railPath()];
    await click(editor, [100, 50], [100, 50]);
    editor.onRepaint();
    vi.mocked(host.pickEditable).mockClear();
    await click(editor, [150, 50], [150, 50]);
    await click(editor, [125, 50], [125, 50]);
    expect(host.pickEditable).not.toHaveBeenCalled();
    await click(editor, [20, 90], [20, 90]);
    expect(host.pickEditable).toHaveBeenCalledWith(20, 90);
  });

  it('enters again after Escape when the same Path object is picked again, in a pane or the Outliner', () => {
    const { editor, state } = pathObjectSetup();
    state.selected = new THREE.Object3D();
    state.pathOnly = true;
    editor.onRepaint();
    escape(editor);
    editor.onRepaint();
    editor.onRepaint();
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
    state.picks++;
    editor.onRepaint();
    expect(editing(editor)).toBe(true);
    escape(editor);
    editor.onRepaint();
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
    state.picks += 3;
    editor.onRepaint();
    expect(editing(editor)).toBe(true);
  });

  it('stays in Bounds after Escape when a pick leaves something else selected', () => {
    const { editor, state } = pathObjectSetup();
    state.selected = new THREE.Object3D();
    state.pathOnly = true;
    editor.onRepaint();
    escape(editor);
    editor.onRepaint();
    state.selected = new THREE.Object3D();
    state.pathOnly = false;
    state.picks++;
    editor.onRepaint();
    editor.onRepaint();
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
  });

  it('counts picks made while editing as seen, so Escape still stays in Bounds', () => {
    const { editor, state } = pathObjectSetup();
    state.selected = new THREE.Object3D();
    state.pathOnly = true;
    editor.onRepaint();
    state.picks += 2;
    editor.onRepaint();
    escape(editor);
    editor.onRepaint();
    editor.onRepaint();
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
  });
});
