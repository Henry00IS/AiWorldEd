import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { EditorWindow } from '@/editor/window/editor_window.js';
import { pathEditSelect } from '@/path/edit/path_edit_selection.js';
import { managerMouseCursor } from '@/input/manager_mouse_cursor.js';
import { GENERATOR_PATH_TWIST_COLOR } from '@/editor/tools/generator/generator_path_twist.js';
import type { ModifierStackPath } from '@/modifier/stack/widgets/modifier_stack_path_record.js';
import { click, drag, railPath, setup } from './generator_tool_harness.js';

/**
 * Enters the Generator tool on an object with one path.
 *
 * @param path Path input; the rail from (0,0,0) to (1,0,0) by default.
 * @returns Setup parts.
 */
async function pathSetup(path: ModifierStackPath = railPath()) {
  const parts = setup(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
  await click(parts.editor, [100, 50], [100, 50]);
  parts.state.paths = [path];
  parts.editor.onRepaint();
  return parts;
}

/**
 * Selects points of the Rail path and draws the next frame.
 *
 * @param editor Editor window.
 * @param points Point indices.
 */
function pick(editor: EditorWindow, points: number[]): void {
  pathEditSelect({ stepId: 's', name: 'Rail', points, segments: [] });
  editor.onRepaint();
}

/**
 * Returns the shown twist lines and handles.
 *
 * @returns Lines and handles.
 */
function twistShown(): { lines: HTMLElement[]; handles: HTMLElement[] } {
  const shown = [...document.querySelectorAll<HTMLElement>('body > div')].filter(
    (each) => !each.hidden && each.style.borderColor === 'rgb(232, 163, 61)',
  );
  return {
    lines: shown.filter((each) => each.dataset['pathLine'] === 'true'),
    handles: shown.filter((each) => each.dataset['pathTwist'] !== undefined),
  };
}

/**
 * Moves the pointer during a press.
 *
 * @param editor Editor window.
 * @param to Pointer point.
 */
function move(editor: EditorWindow, to: [number, number]): void {
  [editor.lastPointerClientX, editor.lastPointerClientY] = to;
  editor.onGlobalMouseDrag(0, new THREE.Vector2(), new THREE.Vector2());
}

/**
 * Returns a path from (-1,0,0) to (1,0,0) that then runs away from the camera
 * to (1,0,-2), so its last point is seen end on.
 *
 * @returns Path input.
 */
function bentPath(): ModifierStackPath {
  const rail = railPath();
  return {
    ...rail,
    path: {
      points: [
        [-1, 0, 0],
        [1, 0, 0],
        [1, 0, -2],
      ],
      segments: [{ kind: 'Straight' }, { kind: 'Straight' }],
      closed: false,
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  pathEditSelect(null);
  managerMouseCursor.reset();
  document.body.replaceChildren();
});

describe('Twist in the scene', () => {
  it('shows no twist on a plain path until a point is selected, then its up line and a handle', async () => {
    const { editor } = await pathSetup();
    expect(twistShown().lines).toEqual([]);
    pick(editor, [1]);
    expect(twistShown().lines).toHaveLength(1);
    expect(twistShown().handles).toHaveLength(1);
    expect(GENERATOR_PATH_TWIST_COLOR).toBe('#e8a33d');
  });

  it('shows the up line of every point and a coil on a twisted path', async () => {
    const rail = railPath();
    await pathSetup({ ...rail, path: { ...rail.path, tilts: [0, 720] } });
    const { lines, handles } = twistShown();
    expect(handles).toEqual([]);
    expect(lines.length).toBe(2 + 720 / 15);
  });

  it('twists the selected point by pushing the tip of its up line, snapped, as one undo step', async () => {
    const { editor, host, state } = await pathSetup();
    pick(editor, [1]);
    drag(editor, [150, 37.5], [150, 37.5 - 20 * (Math.PI / 2)]);
    expect(state.paths[0]?.path.tilts).toEqual([0, 90]);
    move(editor, [150, 37.5 - 20 * (Math.PI / 2) - 1]);
    expect(state.paths[0]?.path.tilts).toEqual([0, 90]);
    editor.onGlobalMouseUp(0);
    expect(host.changeEnd).toHaveBeenCalledTimes(1);
  });

  it('takes a twist back with Escape', async () => {
    const { editor, host } = await pathSetup();
    pick(editor, [1]);
    drag(editor, [150, 37.5], [150, 10]);
    editor.onKeyDown('Escape', new KeyboardEvent('keydown', { code: 'Escape' }));
    expect(host.changeCancel).toHaveBeenCalledTimes(1);
    expect(host.changeEnd).not.toHaveBeenCalled();
  });

  it('follows the pointer round a point seen end on, through more than a full turn', async () => {
    const { editor, state } = await pathSetup(bentPath());
    pick(editor, [2]);
    drag(editor, [150, 25], [175, 50]);
    expect(state.paths[0]?.path.tilts).toEqual([0, 0, 90]);
    for (const point of [
      [150, 75],
      [125, 50],
      [150, 25],
      [175, 50],
    ] as [number, number][])
      move(editor, point);
    expect(state.paths[0]?.path.tilts).toEqual([0, 0, 450]);
    for (const point of [
      [150, 25],
      [125, 50],
    ] as [number, number][])
      move(editor, point);
    expect(state.paths[0]?.path.tilts).toEqual([0, 0, 270]);
  });

  it('twists every selected point together', async () => {
    const { editor, state } = await pathSetup();
    pick(editor, [0, 1]);
    drag(editor, [150, 37.5], [150, 37.5 - 20 * (Math.PI / 4)]);
    expect(state.paths[0]?.path.tilts).toEqual([45, 45]);
  });
});
