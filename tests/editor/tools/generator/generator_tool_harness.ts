import { vi } from 'vitest';
import * as THREE from 'three';
import { EditorWindow } from '@/editor/window/editor_window.js';
import type { EditorServices } from '@/editor/window/editor_services.js';
import type { GeneratorEditHost, GeneratorEditSnapSample } from '@/editor/tools/generator/generator_edit_host.js';
import type { ModifierStackPath } from '@/modifier/stack/widgets/modifier_stack_path_record.js';
import type { PathAsset } from '@/path/model/path_asset.js';
import type { ModifierStackSlider } from '@/modifier/stack/widgets/modifier_stack_slider_record.js';
import type { ModifierStackDraw } from '@/modifier/stack/widgets/modifier_stack_draw_record.js';
import type { ModifierStackButton } from '@/modifier/stack/widgets/modifier_stack_button_record.js';
import type { ModifierStackAim } from '@/modifier/stack/widgets/modifier_stack_aim_record.js';
import {
  widgetScreenCanvasShapes,
  type WidgetScreenDotShape,
  type WidgetScreenLineShape,
  type WidgetScreenShape,
} from '@/editor/widgets/screen_button/widget_screen_canvas.js';

/** Pane rectangle; the generator at the origin projects to its center. */
const PANE = { left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100, x: 0, y: 0 };

/**
 * Builds an editor in the Bounds tool with one pane and a host whose selection
 * is the given generator.
 *
 * @param selected Generator the host reports as selected.
 * @returns Editor, host spies, the click selection spy and the pane element.
 */
export function setup(selected: THREE.Object3D | null) {
  const pick = document.createElement('div');
  document.body.append(pick);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this === pick) return PANE as DOMRect;
    const x = parseFloat(this.style.left);
    const y = parseFloat(this.style.top);
    return { left: x - 20, right: x + 20, top: y - 10, bottom: y + 10, width: 40, height: 20, x, y } as DOMRect;
  });
  const camera = new THREE.OrthographicCamera(-2, 2, 1, -1, 0.1, 100);
  camera.position.set(0, 0, 10);
  camera.updateMatrixWorld();
  const state: {
    selected: THREE.Object3D | null;
    sliders: ModifierStackSlider[];
    paths: ModifierStackPath[];
    draws: ModifierStackDraw[];
    buttons: ModifierStackButton[];
    aims: ModifierStackAim[];
    orientation: THREE.Quaternion;
    snapAt: ((sample: GeneratorEditSnapSample) => THREE.Vector3 | null) | null;
    pathOnly: boolean;
    picks: number;
  } = {
    selected,
    sliders: [],
    paths: [],
    draws: [],
    buttons: [],
    aims: [],
    orientation: new THREE.Quaternion(),
    snapAt: null,
    pathOnly: false,
    picks: 0,
  };
  const host: GeneratorEditHost = {
    selectedEditable: () => state.selected,
    panes: () => [{ camera, pickElement: pick }],
    pickEditable: vi.fn(),
    hitsOther: vi.fn(() => false),
    setEditing: vi.fn(),
    sliders: () => state.sliders,
    paths: () => state.paths,
    pathOnly: () => state.pathOnly,
    picks: () => state.picks,
    draws: () => state.draws,
    buttons: () => state.buttons,
    press: vi.fn(),
    aims: () => state.aims,
    aim: vi.fn(),
    pathWrite: vi.fn((path: ModifierStackPath, asset: PathAsset) => {
      state.paths = state.paths.map((each) => (each.key === path.key ? { ...each, path: asset } : each));
    }),
    snapDistance: (distance, invert) => (invert ? distance : Math.round(distance * 2) / 2),
    snapAngle: (degrees, invert) => (invert ? degrees : Math.round(degrees / 15) * 15),
    axisOrientation: () => state.orientation,
    snapPoint: vi.fn((sample: GeneratorEditSnapSample) => state.snapAt?.(sample) ?? null),
    snapEnd: vi.fn(),
    slide: vi.fn((slider: ModifierStackSlider, value: number) => {
      state.sliders = state.sliders.map((each) =>
        each.key === slider.key ? { ...each, value: Math.min(value, 1) } : each,
      );
    }),
    changeEnd: vi.fn(),
    changeCancel: vi.fn(),
    changing: vi.fn(() => false),
  };
  const applyClick = vi.fn();
  const known: Partial<EditorServices> = {
    getGeneratorEditHost: () => host,
    applyObjectClickSelectionAtClientPoint: applyClick,
    getSelectedCount: () => (state.selected ? 1 : 0),
  };
  const services = new Proxy(known, {
    get: (target, key) => (key in target ? target[key as keyof EditorServices] : () => false),
  }) as EditorServices;
  const editor = new EditorWindow();
  editor.setServices(services);
  editor.validateTools();
  editor.userSwitchToBoundsTool();
  editor.onRepaint();
  return { editor, host, applyClick, state, pick };
}

/**
 * Presses and releases the left button the way the browser and editor do.
 *
 * @param editor Editor window.
 * @param down Press point.
 * @param up Release point.
 */
export async function click(editor: EditorWindow, down: [number, number], up: [number, number]): Promise<void> {
  [editor.lastPointerClientX, editor.lastPointerClientY] = down;
  document.dispatchEvent(new MouseEvent('pointerdown', { clientX: down[0], clientY: down[1], button: 0 }));
  editor.onMouseDown(0);
  [editor.lastPointerClientX, editor.lastPointerClientY] = up;
  document.dispatchEvent(new MouseEvent('pointerup', { clientX: up[0], clientY: up[1], button: 0 }));
  editor.onGlobalMouseUp(0);
  await new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Returns a path input from (0,0,0) to (1,0,0) placed at the world origin.
 *
 * @returns Path input.
 */
export function railPath(): ModifierStackPath {
  return {
    stepId: 's',
    key: 's:Rail',
    name: 'Rail',
    label: 'Rail',
    path: {
      points: [
        [0, 0, 0],
        [1, 0, 0],
      ],
      segments: [{ kind: 'Straight' }],
      closed: false,
    },
    frame: new THREE.Matrix4(),
  };
}

/**
 * Returns every shape the shown path canvases draw.
 *
 * @returns Shapes, lines first.
 */
export function pathShapes(): WidgetScreenShape[] {
  const canvases = [...document.querySelectorAll<HTMLCanvasElement>('canvas[data-screen-canvas]')];
  return canvases.flatMap((canvas) => [...widgetScreenCanvasShapes(canvas)]);
}

/**
 * Returns the shown dots of path points and handles.
 *
 * @returns Dots.
 */
export function pathPoints(): WidgetScreenDotShape[] {
  return pathShapes().filter((each): each is WidgetScreenDotShape => each.kind === 'dot' && each.tag.role !== 'twist');
}

/**
 * Returns the shown lines of path stretches, handles and up lines.
 *
 * @param role Role of the lines wanted.
 * @returns Lines.
 */
export function pathLines(role: string): WidgetScreenLineShape[] {
  return pathShapes().filter((each): each is WidgetScreenLineShape => each.kind === 'line' && each.tag.role === role);
}

/**
 * Presses the left button and drags the pointer, without releasing.
 *
 * @param editor Editor window.
 * @param from Press point.
 * @param to Pointer point after the drag.
 */
export function drag(editor: EditorWindow, from: [number, number], to: [number, number]): void {
  [editor.lastPointerClientX, editor.lastPointerClientY] = from;
  editor.onMouseDown(0);
  [editor.lastPointerClientX, editor.lastPointerClientY] = to;
  editor.onGlobalMouseDrag(0, new THREE.Vector2(), new THREE.Vector2());
}
