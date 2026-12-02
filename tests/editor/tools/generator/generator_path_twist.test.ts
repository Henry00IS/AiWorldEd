import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { EditorWindow } from '@/editor/window/editor_window.js';
import { pathEditSelect } from '@/path/edit/path_edit_selection.js';
import { managerMouseCursor } from '@/input/manager_mouse_cursor.js';
import {
  GENERATOR_PATH_TWIST_COLOR,
  generatorPathTwistLabelCreate,
  generatorPathTwistLabelsSpread,
  generatorPathTwistTurnsText,
} from '@/editor/tools/generator/generator_path_twist.js';
import type { ModifierStackPath } from '@/modifier/stack/widgets/modifier_stack_path_record.js';
import { click, drag, pathShapes, railPath, setup } from './generator_tool_harness.js';
import type { WidgetScreenShape } from '@/editor/widgets/screen_button/widget_screen_canvas.js';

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
function twistShown(): { lines: WidgetScreenShape[]; handles: WidgetScreenShape[] } {
  const shown = pathShapes();
  return {
    lines: shown.filter(
      (each) => each.kind === 'line' && each.tag.role === 'up' && each.color === GENERATOR_PATH_TWIST_COLOR,
    ),
    handles: shown.filter(
      (each) => each.kind === 'dot' && each.tag.role === 'twist' && each.fill === GENERATOR_PATH_TWIST_COLOR,
    ),
  };
}

/**
 * Returns the texts of the shown turn labels.
 *
 * @returns Label texts.
 */
function coilLabels(): string[] {
  return [...document.querySelectorAll<HTMLElement>('[data-path-twist-turns]')]
    .filter((each) => !each.hidden)
    .map((each) => each.textContent ?? '');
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
    expect(GENERATOR_PATH_TWIST_COLOR).toBe('#a77bff');
  });

  it('shows the up line of every point and a coil on a twisted path, labelled with its turns', async () => {
    const rail = railPath();
    await pathSetup({ ...rail, path: { ...rail.path, tilts: [0, 720] } });
    const { lines, handles } = twistShown();
    expect(handles).toEqual([]);
    expect(lines).toHaveLength(2);
    const strokes = [...document.querySelectorAll<SVGPathElement>('path[data-path-coil]')];
    expect(strokes.map((each) => each.dataset['pathCoil']).sort()).toEqual(['back', 'front']);
    expect(
      strokes.every((each) => each.style.display !== 'none' && /^M[\d.-]+ [\d.-]+L/.test(each.getAttribute('d')!)),
    ).toBe(true);
    expect(coilLabels()).toEqual(['2 turns']);
  });

  it('puts a turn label just above its coil, clear of it', async () => {
    const rail = railPath();
    await pathSetup({ ...rail, path: { ...rail.path, tilts: [0, 720] } });
    const label = [...document.querySelectorAll<HTMLElement>('[data-path-twist-turns]')].find((each) => !each.hidden)!;
    expect(parseFloat(label.style.left)).toBeCloseTo(125, 0);
    expect(parseFloat(label.style.top)).toBeLessThanOrEqual(50 - 5 - 10);
  });

  it('leaves out a turn label that would spill over the top of its pane', async () => {
    const rail = railPath();
    const points: [number, number, number][] = [
      [0, 0.7, 0],
      [1, 0.7, 0],
    ];
    const { editor, state } = await pathSetup({ ...rail, path: { ...rail.path, points, tilts: [0, 720] } });
    expect(coilLabels()).toEqual([]);
    state.paths = [{ ...rail, path: { ...rail.path, tilts: [0, 720] } }];
    editor.onRepaint();
    expect(coilLabels()).toEqual(['2 turns']);
  });

  it('keeps a heavily twisted short stretch readable but unlabelled, with no room for a label', async () => {
    const rail = railPath();
    const points: [number, number, number][] = [
      [0, 0, 0],
      [0.2, 0, 0],
    ];
    await pathSetup({ ...rail, path: { ...rail.path, points, tilts: [0, 3600] } });
    expect(coilLabels()).toEqual([]);
    const front = document.querySelector<SVGPathElement>('path[data-path-coil="front"]')!;
    const ys = [...front.getAttribute('d')!.matchAll(/[ML][\d.-]+ ([\d.-]+)/g)].map((match) => Number(match[1]));
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThanOrEqual(9);
  });

  it('labels no coil under a whole turn, and hides coils and labels once the twist is gone', async () => {
    const rail = railPath();
    const { editor, state } = await pathSetup({ ...rail, path: { ...rail.path, tilts: [0, 90] } });
    expect(document.querySelectorAll('path[data-path-coil]')).toHaveLength(2);
    expect(coilLabels()).toEqual([]);
    state.paths = [{ ...rail, path: { ...rail.path, tilts: [0, 3600] } }];
    editor.onRepaint();
    expect(coilLabels()).toEqual(['10 turns']);
    state.paths = [rail];
    editor.onRepaint();
    expect(coilLabels()).toEqual([]);
    const strokes = [...document.querySelectorAll<SVGPathElement>('path[data-path-coil]')];
    expect(strokes.every((each) => each.style.display === 'none')).toBe(true);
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

  it('shows a move cursor over a point, a hand over the twist tip and a closed hand while twisting', async () => {
    const { editor, pick: surface } = await pathSetup();
    const cursorAt = (x: number, y: number): string | undefined => {
      [editor.lastPointerClientX, editor.lastPointerClientY] = [x, y];
      editor.onRepaint();
      managerMouseCursor.update();
      return surface?.style.cursor;
    };
    expect(cursorAt(150, 50)).toBe('move');
    expect(cursorAt(125, 90)).toBe('');
    pick(editor, [1]);
    expect(cursorAt(150, 37.5)).toBe('grab');
    drag(editor, [150, 37.5], [150, 20]);
    editor.onRepaint();
    managerMouseCursor.update();
    expect(surface?.style.cursor).toBe('grabbing');
    editor.onGlobalMouseUp(0);
    expect(cursorAt(10, 10)).toBe('');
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

describe('Turn labels', () => {
  it('reads whole and part turns, either way', () => {
    expect(generatorPathTwistTurnsText(1)).toBe('1 turn');
    expect(generatorPathTwistTurnsText(-2.5)).toBe('2.5 turns');
    expect(generatorPathTwistTurnsText(10)).toBe('10 turns');
    expect(generatorPathTwistTurnsText(1.04)).toBe('1 turn');
  });

  it('hides the label of fewer turns where two would cover each other, and keeps labels apart', () => {
    const at = (x: number, y: number, text: string): HTMLElement => {
      const label = generatorPathTwistLabelCreate(document);
      Object.assign(label.style, { left: `${x}px`, top: `${y}px` });
      label.textContent = text;
      return label;
    };
    const [fewer, more, apart, below, same] = [
      at(100, 100, '2 turns'),
      at(110, 104, '6 turns'),
      at(200, 100, '1 turn'),
      at(100, 130, '3 turns'),
      at(205, 98, '1 turn'),
    ];
    const other = document.createElement('div');
    const shown = new Set([fewer, more, apart, below, same, other]);
    generatorPathTwistLabelsSpread(shown);
    expect([...shown]).toEqual([more, apart, below, other]);
  });
});
