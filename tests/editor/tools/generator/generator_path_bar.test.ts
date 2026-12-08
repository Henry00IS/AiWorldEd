import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { EditorWindow } from '@/editor/window/editor_window.js';
import { pathEditSelect, pathEditSelected } from '@/path/edit/path_edit_selection.js';
import { managerMouseCursor } from '@/input/manager_mouse_cursor.js';
import { FloatingPanelStack } from '@/ui/floating_panel/panel_floating_stack.js';
import { generatorPathBarButtons, generatorPathBarTwistText } from '@/editor/tools/generator/generator_path_bar.js';
import { click, drag, railPath, setup } from './generator_tool_harness.js';

/**
 * Enters the Generator tool on an object with one path from (0,0,0) to (1,0,0),
 * drawn at (100,50) and (150,50).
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
 * Returns a button of the shown bar by its caption or, for an icon, its name.
 *
 * @param label Caption or name.
 * @returns Button.
 */
function button(label: string): HTMLButtonElement {
  const found = [...(bar()?.querySelectorAll('button') ?? [])].find(
    (each) => each.textContent === label || (!each.textContent && each.getAttribute('aria-label') === label),
  );
  if (!found) throw new Error(`No ${label} button`);
  return found;
}

/**
 * Clicks a bar button and draws the next frame.
 *
 * @param editor Editor window.
 * @param label Caption.
 */
function press(editor: EditorWindow, label: string): void {
  button(label).click();
  editor.onRepaint();
}

afterEach(() => {
  vi.restoreAllMocks();
  pathEditSelect(null);
  managerMouseCursor.reset();
  document.body.replaceChildren();
});

describe('Path tools bar', () => {
  it('stays hidden until a path is selected, and hides again when it is not', async () => {
    const { editor } = await pathSetup();
    expect(bar()).toBeNull();
    await click(editor, [150, 50], [150, 50]);
    editor.onRepaint();
    expect(bar()).not.toBeNull();
    await click(editor, [20, 90], [20, 90]);
    editor.onRepaint();
    expect(bar()).toBeNull();
  });

  it('steps aside while a point is dragged near it, and comes back once the drag ends or moves away', async () => {
    const { editor } = await pathSetup();
    pathEditSelect({ stepId: 's', name: 'Rail', points: [1], segments: [] });
    editor.onRepaint();
    const shown = bar()!;
    Object.defineProperty(shown, 'getBoundingClientRect', { value: () => new DOMRect(100, 80, 200, 30) });
    [editor.lastPointerClientX, editor.lastPointerClientY] = [150, 90];
    editor.onRepaint();
    expect(shown.dataset['yielding']).toBeUndefined();
    drag(editor, [150, 50], [150, 70]);
    editor.onRepaint();
    expect([shown.dataset['yielding'], shown.style.pointerEvents, shown.style.opacity]).toEqual([
      'true',
      'none',
      '0.15',
    ]);
    [editor.lastPointerClientX, editor.lastPointerClientY] = [150, 20];
    editor.onGlobalMouseDrag(0, new THREE.Vector2(), new THREE.Vector2());
    editor.onRepaint();
    expect(shown.dataset['yielding']).toBeUndefined();
    [editor.lastPointerClientX, editor.lastPointerClientY] = [150, 75];
    editor.onGlobalMouseDrag(0, new THREE.Vector2(), new THREE.Vector2());
    editor.onRepaint();
    expect(shown.dataset['yielding']).toBe('true');
    editor.onGlobalMouseUp(0);
    editor.onRepaint();
    expect([shown.dataset['yielding'], shown.style.pointerEvents, shown.style.opacity]).toEqual([
      undefined,
      'auto',
      '',
    ]);
  });

  it('shows at once for a Path object, acting on the whole path', async () => {
    const { editor, state } = await pathSetup(true);
    expect(bar()).not.toBeNull();
    press(editor, 'Subdivide');
    expect(state.paths[0]?.path.points).toEqual([
      [0, 0, 0],
      [0.5, 0, 0],
      [1, 0, 0],
    ]);
  });

  it('sits at the bottom middle of the pane, and never lets a press reach the scene', async () => {
    await pathSetup(true);
    const shown = bar()!;
    expect(shown.style.left).toBe('100px');
    expect(shown.style.pointerEvents).toBe('auto');
    expect(FloatingPanelStack.containsEventTarget(button('Add Point'))).toBe(true);
  });

  it('adds a point after the selected one as one undo step and selects it', async () => {
    const { editor, host, state } = await pathSetup();
    await click(editor, [150, 50], [150, 50]);
    editor.onRepaint();
    press(editor, 'Add Point');
    expect(state.paths[0]?.path.points.at(-1)).toEqual([2, 0, 0]);
    expect(host.changeEnd).toHaveBeenCalledTimes(1);
    expect(pathEditSelected()).toMatchObject({ points: [2], segments: [] });
  });

  it('disables Delete until a point is picked, then deletes it', async () => {
    const { editor, state } = await pathSetup(true);
    expect(button('Delete Points').disabled).toBe(true);
    press(editor, 'Add Point');
    expect(button('Delete Points').disabled).toBe(false);
    press(editor, 'Delete Points');
    expect(state.paths[0]?.path.points).toHaveLength(2);
    expect(button('Delete Points').disabled).toBe(true);
  });

  it('lights the kind every touched stretch has, and changes it', async () => {
    const { editor, state } = await pathSetup(true);
    expect(button('Straight').getAttribute('aria-pressed')).toBe('true');
    press(editor, 'Smooth');
    expect(state.paths[0]?.path.segments[0]?.kind).toBe('Smooth');
    expect(button('Smooth').getAttribute('aria-pressed')).toBe('true');
    expect(button('Straight').getAttribute('aria-pressed')).toBe('false');
  });

  it('sets Quadratic stretches as one undo step, with an icon and Shift+5', async () => {
    const { editor, host, state } = await pathSetup(true);
    expect(button('Quadratic').innerHTML).toContain('<svg');
    expect(button('Quadratic').title.split('\n')[0]).toBe('Quadratic (Shift+5)');
    expect(button('Quadratic').getAttribute('aria-keyshortcuts')).toBe('Shift+5');
    press(editor, 'Quadratic');
    expect(state.paths[0]?.path.segments[0]?.kind).toBe('Quadratic');
    expect(button('Quadratic').getAttribute('aria-pressed')).toBe('true');
    expect(host.changeEnd).toHaveBeenCalledTimes(1);
    press(editor, 'Quadratic');
    expect(host.changeEnd).toHaveBeenCalledTimes(1);
  });

  it('closes only a path of three points or more, and reverses', async () => {
    const { editor, state } = await pathSetup(true);
    expect(button('Closed').disabled).toBe(true);
    press(editor, 'Add Point');
    press(editor, 'Closed');
    expect(state.paths[0]?.path.closed).toBe(true);
    expect(button('Closed').getAttribute('aria-pressed')).toBe('true');
    pathEditSelect(null);
    press(editor, 'Reverse');
    expect(state.paths[0]?.path.points[1]).toEqual([2, 0, 0]);
  });

  it('twists by steps, shows the twist and takes it off', async () => {
    const { editor, state } = await pathSetup(true);
    press(editor, 'Twist +45°');
    press(editor, 'Twist +45°');
    expect(state.paths[0]?.path.tilts).toEqual([90, 90]);
    press(editor, 'Twist 90°');
    expect(state.paths[0]?.path.tilts).toBeUndefined();
    expect(button('Twist 0°')).toBeDefined();
    press(editor, 'Twist −45°');
    expect(state.paths[0]?.path.tilts).toEqual([-45, -45]);
  });

  it('does nothing and keeps the undo history when a tool has nothing to change', async () => {
    const { editor, host } = await pathSetup(true);
    press(editor, 'Straight');
    press(editor, 'Twist 0°');
    expect(host.pathWrite).not.toHaveBeenCalled();
    expect(host.changeEnd).not.toHaveBeenCalled();
  });

  it('removes the bar when the tool is left', async () => {
    const { editor } = await pathSetup(true);
    const before = FloatingPanelStack.getPointerBlockSurfaceCount();
    editor.onKeyDown('Escape', new KeyboardEvent('keydown', { code: 'Escape' }));
    editor.onRepaint();
    expect(bar()).toBeNull();
    expect(FloatingPanelStack.getPointerBlockSurfaceCount()).toBe(before - 1);
  });
});

/**
 * Presses a key in the editor and draws the next frame.
 *
 * @param editor Editor window.
 * @param code KeyboardEvent.code.
 * @param modifiers Modifier keys held.
 * @returns True when the key was used.
 */
function key(editor: EditorWindow, code: string, modifiers: KeyboardEventInit = {}): boolean {
  const used = editor.onKeyDown(code, new KeyboardEvent('keydown', { code, ...modifiers }));
  editor.onRepaint();
  return used;
}

describe('Path tools keys', () => {
  it('runs the tools from the keyboard, each as one undo step', async () => {
    const { editor, host, state } = await pathSetup(true);
    expect(key(editor, 'KeyK')).toBe(true);
    expect(state.paths[0]?.path.points).toHaveLength(3);
    key(editor, 'Digit2', { shiftKey: true });
    expect(state.paths[0]?.path.segments.map((each) => each.kind)).toEqual(['Smooth', 'Smooth']);
    key(editor, 'Digit5', { shiftKey: true });
    expect(state.paths[0]?.path.segments.map((each) => each.kind)).toEqual(['Quadratic', 'Quadratic']);
    key(editor, 'KeyC');
    expect(state.paths[0]?.path.closed).toBe(true);
    key(editor, 'BracketRight');
    key(editor, 'BracketRight', { shiftKey: true });
    expect(state.paths[0]?.path.tilts).toEqual([0, 60, 0]);
    key(editor, 'KeyT', { altKey: true });
    expect(state.paths[0]?.path.tilts).toBeUndefined();
    expect(host.changeEnd).toHaveBeenCalledTimes(7);
  });

  it('selects every point or none, and adds after the last selected point', async () => {
    const { editor, state } = await pathSetup(true);
    key(editor, 'KeyA', { ctrlKey: true });
    expect(pathEditSelected()).toMatchObject({ points: [0, 1], segments: [] });
    key(editor, 'KeyE');
    expect(state.paths[0]?.path.points.at(-1)).toEqual([2, 0, 0]);
    key(editor, 'KeyA', { altKey: true });
    expect(pathEditSelected()).toMatchObject({ points: [], segments: [] });
  });

  it('takes the key of a disabled tool without acting, so no other tool gets it', async () => {
    const { editor, host } = await pathSetup(true);
    expect(key(editor, 'KeyC')).toBe(true);
    expect(host.pathWrite).not.toHaveBeenCalled();
  });

  it('leaves the keys to other tools while no path is selected', async () => {
    const { editor, host } = await pathSetup();
    key(editor, 'KeyK');
    key(editor, 'BracketRight');
    expect(host.pathWrite).not.toHaveBeenCalled();
  });

  it('names each button with its keys in the hover text', async () => {
    await pathSetup(true);
    expect(button('Reverse').title.split('\n')[0]).toBe('Reverse (Shift+R)');
    expect(button('Twist +45°').title).toContain('Hold Shift for 15° steps');
    expect(button('Add Point').getAttribute('aria-keyshortcuts')).toBe('E');
    expect(button('Add Point').innerHTML).toContain('<svg');
  });
});

describe('Path line double click', () => {
  it('adds a point where the line is double clicked, keeping it straight', async () => {
    const { editor, host, state } = await pathSetup();
    await click(editor, [130, 50], [130, 50]);
    expect(state.paths[0]?.path.points).toHaveLength(2);
    await click(editor, [130, 50], [130, 50]);
    expect(state.paths[0]?.path.points[1]).toEqual([0.6, 0, 0]);
    expect(pathEditSelected()).toMatchObject({ points: [1], segments: [] });
    expect(host.changeEnd).toHaveBeenCalledTimes(1);
  });

  it('takes two slow clicks as two single clicks', async () => {
    const { editor, state } = await pathSetup();
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    await click(editor, [130, 50], [130, 50]);
    now.mockReturnValue(2000);
    await click(editor, [130, 50], [130, 50]);
    expect(state.paths[0]?.path.points).toHaveLength(2);
    expect(pathEditSelected()).toMatchObject({ points: [], segments: [0] });
  });
});

describe('Path bar buttons', () => {
  it('reads a dash while the touched points twist differently', () => {
    const path = { ...railPath().path, tilts: [0, 30] };
    expect(generatorPathBarTwistText(path, { points: [], segments: [] })).toBe('—');
    expect(generatorPathBarTwistText(path, { points: [1], segments: [] })).toBe('30°');
  });

  it('lights no kind while the touched stretches differ', () => {
    const path = {
      points: [
        [0, 0, 0],
        [1, 0, 0],
        [2, 0, 0],
      ] as const,
      segments: [{ kind: 'Straight' as const }, { kind: 'Arc' as const, degrees: 90, axis: [0, 1, 0] as const }],
      closed: false,
    };
    const buttons = generatorPathBarButtons(path, { points: [], segments: [] });
    expect(buttons.filter((each) => each.key.startsWith('kind:') && each.pressed)).toEqual([]);
    expect(buttons.every((each) => each.title.length > 0 && each.label.length > 0)).toBe(true);
  });
});
