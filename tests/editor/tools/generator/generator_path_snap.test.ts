import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { EditorWindow } from '@/editor/window/editor_window.js';
import { pathEditSelect, pathEditSelected } from '@/path/edit/path_edit_selection.js';
import { managerMouseCursor } from '@/input/manager_mouse_cursor.js';
import { TransformModalAxis } from '@/transform/modal/transform_modal_axis.js';
import type { GeneratorEditSnapSample } from '@/editor/tools/generator/generator_edit_host.js';
import { click, drag, railPath, setup } from './generator_tool_harness.js';

/**
 * Enters the Generator tool on an object with one path from (0,0,0) to (1,0,0),
 * drawn at (100,50) and (150,50).
 *
 * @returns Setup parts.
 */
async function pathSetup() {
  const parts = setup(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
  await click(parts.editor, [100, 50], [100, 50]);
  parts.state.paths = [railPath()];
  parts.editor.onRepaint();
  return parts;
}

/**
 * Holds or releases Shift and Ctrl as the editor reads them.
 *
 * @param editor Editor window.
 * @param keys Keys held.
 * @param keys.shift Shift held.
 * @param keys.ctrl Ctrl held.
 */
function hold(editor: EditorWindow, keys: { shift?: boolean; ctrl?: boolean }): void {
  editor.updateModifiersFromDomEvent({ shiftKey: !!keys.shift, ctrlKey: !!keys.ctrl, altKey: false, metaKey: false });
}

afterEach(() => {
  vi.restoreAllMocks();
  pathEditSelect(null);
  managerMouseCursor.reset();
  document.body.replaceChildren();
});

describe('Path points snap to scene geometry', () => {
  it('lands a dragged point exactly on the geometry the snap finds, not on the grid', async () => {
    const { editor, state } = await pathSetup();
    state.snapAt = () => new THREE.Vector3(1.234, -0.25, 0.5);
    drag(editor, [150, 50], [174, 26]);
    expect(state.paths[0]?.path.points[1]).toEqual([1.234, -0.25, 0.5]);
  });

  it('moves every selected point by as much as the grabbed one snapped', async () => {
    const { editor, state } = await pathSetup();
    await click(editor, [100, 50], [100, 50]);
    hold(editor, { shift: true });
    await click(editor, [150, 50], [150, 50]);
    hold(editor, {});
    state.snapAt = () => new THREE.Vector3(2, 1, 0);
    drag(editor, [150, 50], [190, 20]);
    expect(state.paths[0]?.path.points).toEqual([
      [1, 1, 0],
      [2, 1, 0],
    ]);
  });

  it('asks from the grabbed point with the axis lock and Shift of the drag', async () => {
    const { editor, host, state } = await pathSetup();
    const samples: GeneratorEditSnapSample[] = [];
    state.snapAt = (sample) => (samples.push(sample), null);
    drag(editor, [150, 50], [174, 26]);
    editor.onKeyDown('KeyY', new KeyboardEvent('keydown', { code: 'KeyY' }));
    hold(editor, { shift: true });
    editor.onGlobalMouseDrag(0, new THREE.Vector2(), new THREE.Vector2());
    hold(editor, {});
    expect(samples[0]?.source.toArray()).toEqual([1, 0, 0]);
    expect(samples[0]).toMatchObject({ clientX: 174, clientY: 26, axis: TransformModalAxis.None, invert: false });
    expect(samples.at(-1)).toMatchObject({ axis: TransformModalAxis.Y, invert: true });
    expect(host.snapEnd).not.toHaveBeenCalled();
  });

  it('falls back to the grid when no geometry is in reach', async () => {
    const { editor, state } = await pathSetup();
    state.snapAt = () => null;
    drag(editor, [150, 50], [174, 26]);
    expect(state.paths[0]?.path.points[1]).toEqual([1.5, 0.5, 0]);
  });

  it('ends the snap when the drag is released or taken back', async () => {
    const { editor, host } = await pathSetup();
    drag(editor, [150, 50], [174, 26]);
    editor.onGlobalMouseUp(0);
    expect(host.snapEnd).toHaveBeenCalledTimes(1);
    drag(editor, [174, 26], [180, 20]);
    editor.onKeyDown('Escape', new KeyboardEvent('keydown', { code: 'Escape' }));
    expect(host.snapEnd).toHaveBeenCalledTimes(2);
  });

  it('snaps a dragged Bezier handle onto the geometry', async () => {
    const { editor, state } = await pathSetup();
    const rail = railPath();
    state.paths = [
      { ...rail, path: { ...rail.path, segments: [{ kind: 'Bezier', out: [0.25, 0, 0], in: [-0.25, 0, 0] }] } },
    ];
    pathEditSelect({ stepId: 's', name: 'Rail', points: [], segments: [0] });
    editor.onRepaint();
    state.snapAt = () => new THREE.Vector3(0.3, 0.7, 0);
    drag(editor, [112.5, 50], [130, 20]);
    expect(state.paths[0]?.path.segments[0]?.out).toEqual([0.3, 0.7, 0]);
  });

  it('adds a point on the geometry under a Ctrl click', async () => {
    const { editor, host, state } = await pathSetup();
    state.snapAt = () => new THREE.Vector3(3, 2, 1);
    await click(editor, [150, 50], [150, 50]);
    hold(editor, { ctrl: true });
    await click(editor, [190, 10], [190, 10]);
    hold(editor, {});
    expect(state.paths[0]?.path.points.at(-1)).toEqual([3, 2, 1]);
    expect(pathEditSelected()?.points).toEqual([2]);
    expect(host.snapEnd).toHaveBeenCalled();
  });

  it('never stores a point that is not a finite number', async () => {
    const { editor, state } = await pathSetup();
    state.snapAt = () => new THREE.Vector3(1e-12, -0, 7.0000004);
    drag(editor, [150, 50], [174, 26]);
    const point = state.paths[0]?.path.points[1] ?? [];
    expect(point.every(Number.isFinite)).toBe(true);
    expect(point).toEqual([0, 0, 7]);
  });
});
