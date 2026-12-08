import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { EditorWindow } from '@/editor/window/editor_window.js';
import { GeneratorTool } from '@/editor/tools/generator/generator_tool.js';
import { BoundsTool } from '@/editor/tools/bounds_tool.js';
import { pathEditSelect, pathEditSelected } from '@/path/edit/path_edit_selection.js';
import { managerMouseCursor } from '@/input/manager_mouse_cursor.js';
import { click, railPath, setup } from './generator_tool_harness.js';

/**
 * Enters the Generator tool on a script with one path from (0,0,0) to (1,0,0).
 *
 * @param pathOnly Whether the object is a Path object.
 * @returns Setup parts.
 */
async function pathSetup(pathOnly = false) {
  const parts = setup(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
  await click(parts.editor, [100, 50], [100, 50]);
  parts.state.paths = [railPath()];
  parts.state.pathOnly = pathOnly;
  parts.editor.onRepaint();
  return parts;
}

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

afterEach(() => {
  vi.restoreAllMocks();
  pathEditSelect(null);
  managerMouseCursor.reset();
  document.body.replaceChildren();
});

describe('Clicking another object while editing a script path', () => {
  it('keeps the path tools and the selection when another object is clicked in the view', async () => {
    const { editor, host, state } = await pathSetup();
    const script = state.selected;
    await click(editor, [150, 50], [150, 50]);
    editor.onRepaint();
    vi.mocked(host.hitsOther).mockReturnValue(true);
    vi.mocked(host.pickEditable).mockClear();
    await click(editor, [20, 90], [20, 90]);
    editor.onRepaint();
    expect(pathEditSelected()).toMatchObject({ points: [1], segments: [] });
    expect(host.pickEditable).not.toHaveBeenCalled();
    expect(bar()).not.toBeNull();
    expect(editing(editor)).toBe(true);
    expect(state.selected).toBe(script);
  });

  it('clears the path on empty space, and when the script itself is clicked', async () => {
    const { editor, host, state } = await pathSetup();
    await click(editor, [150, 50], [150, 50]);
    editor.onRepaint();
    vi.mocked(host.hitsOther).mockReturnValue(false);
    vi.mocked(host.pickEditable).mockClear();
    await click(editor, [20, 90], [20, 90]);
    editor.onRepaint();
    expect(pathEditSelected()).toBeNull();
    expect(host.pickEditable).toHaveBeenCalledWith(20, 90);
    expect(bar()).toBeNull();
    expect(editing(editor)).toBe(true);
    expect(state.selected).not.toBeNull();
  });

  it('still switches from a script when no path is selected and another object is clicked', async () => {
    const { editor, host } = await pathSetup();
    expect(bar()).toBeNull();
    vi.mocked(host.hitsOther).mockReturnValue(true);
    vi.mocked(host.pickEditable).mockClear();
    await click(editor, [20, 90], [20, 90]);
    expect(host.pickEditable).toHaveBeenCalledWith(20, 90);
    expect(pathEditSelected()).toBeNull();
  });

  it('leaves the path tools on Escape, then Bounds, with the script still selected', async () => {
    const { editor, state } = await pathSetup();
    const script = state.selected;
    await click(editor, [150, 50], [150, 50]);
    editor.onRepaint();
    escape(editor);
    expect(editing(editor)).toBe(true);
    expect(bar()).toBeNull();
    expect(pathEditSelected()).toBeNull();
    escape(editor);
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
    expect(state.selected).toBe(script);
  });

  it('still runs path tools keys after a point is clicked', async () => {
    const { editor, state } = await pathSetup();
    await click(editor, [150, 50], [150, 50]);
    editor.onRepaint();
    expect(pathEditSelected()).toMatchObject({ points: [1], segments: [] });
    editor.onKeyDown('Digit5', new KeyboardEvent('keydown', { code: 'Digit5', shiftKey: true }));
    editor.onRepaint();
    expect(state.paths[0]?.path.segments[0]?.kind).toBe('Quadratic');
  });

  it('leaves the path tools when another object is selected, as the Outliner does', async () => {
    const { editor, state } = await pathSetup();
    await click(editor, [150, 50], [150, 50]);
    editor.onRepaint();
    expect(bar()).not.toBeNull();
    state.selected = new THREE.Object3D();
    state.paths = [];
    editor.onRepaint();
    editor.onRepaint();
    expect(editing(editor)).toBe(true);
    expect(bar()).toBeNull();
    state.selected = null;
    editor.onRepaint();
    editor.onRepaint();
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
  });

  it('still leaves a Path object when another object is clicked in the view', async () => {
    const { editor, host } = await pathSetup(true);
    expect(bar()).not.toBeNull();
    vi.mocked(host.hitsOther).mockReturnValue(true);
    vi.mocked(host.pickEditable).mockClear();
    await click(editor, [20, 90], [20, 90]);
    expect(host.pickEditable).toHaveBeenCalledWith(20, 90);
  });

  it('leaves a Path object on the second Escape after a point is clicked', async () => {
    const { editor, state } = await pathSetup(true);
    const path = state.selected;
    await click(editor, [150, 50], [150, 50]);
    editor.onRepaint();
    escape(editor);
    expect(editing(editor)).toBe(true);
    expect(bar()).not.toBeNull();
    expect(pathEditSelected()).toBeNull();
    escape(editor);
    expect(editor.activeTool).toBeInstanceOf(BoundsTool);
    expect(state.selected).toBe(path);
  });
});
