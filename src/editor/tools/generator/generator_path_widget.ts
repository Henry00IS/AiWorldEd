import * as THREE from 'three';
import { Widget } from '@/editor/widgets/widget.js';
import { WidgetScreenElements } from '@/editor/widgets/screen_button/widget_screen_elements.js';
import { WidgetScreenCanvas } from '@/editor/widgets/screen_button/widget_screen_canvas.js';
import { widgetScreenPass } from '@/editor/widgets/screen_button/widget_screen_rect.js';
import type { EditorViewportPickContext } from '@/editor/window/editor_viewport_pick_context.js';
import type { ModifierStackPath } from '@/modifier/stack/widgets/modifier_stack_path_record.js';
import { pathAssetPointInsert } from '@/path/model/path_asset_edit.js';
import { pathEditDelete } from '@/path/edit/path_edit_actions.js';
import {
  pathEditSelect,
  pathEditSelected,
  pathEditSelectionChange,
  type PathEditSelection,
  type PathEditSelectMode,
} from '@/path/edit/path_edit_selection.js';
import { TransformModalAxis, transformModalAxisToggle } from '@/transform/modal/transform_modal_axis.js';
import type { GeneratorEditHost } from './generator_edit_host.js';
import {
  GeneratorShiftWatch,
  generatorAxisIndex,
  generatorAxisUnit,
  generatorAxisKey,
  generatorSelectMode,
  generatorShiftHeld,
} from './generator_drag_keys.js';
import {
  generatorPathAxisPoint,
  generatorPathPlanePoint,
  generatorPathScript,
  generatorPathWorld,
} from './generator_path_geometry.js';
import {
  generatorPathDraw,
  generatorPathHit,
  generatorPathPicked,
  type GeneratorPathTarget,
} from './generator_path_draw.js';
import {
  generatorPathBox,
  generatorPathBoxed,
  generatorPathDragged,
  generatorPathMarqueeShow,
  type GeneratorPathGrab,
} from './generator_path_grab.js';
import { GeneratorPathDoubleClick, generatorPathInsertAt, generatorPathLinePart } from './generator_path_insert.js';
import { generatorPathClickStays, generatorPathOutcomeApply } from './generator_path_target.js';
import {
  generatorPathTwistDraw,
  generatorPathTwistHandles,
  generatorPathTwistLabelCreate,
  generatorPathTwistLabelsSpread,
  type GeneratorPathTwistLayers,
} from './generator_path_twist.js';
import { GeneratorPathCoilLayer } from './generator_path_coil_layer.js';
import { GeneratorPathTwistDrag } from './generator_path_twist_drag.js';

/** Pointer travel in pixels below which a press and release is a still click. */
const GENERATOR_PATH_STILL_PX = 2;

/** Cursor over what can be dragged on a path, as over the aim arrows. */
const GENERATOR_PATH_HOVER_CURSORS: Readonly<Partial<Record<string, string>>> = {
  point: 'move',
  handle: 'move',
  twist: 'grab',
};

/** Cursor while dragging part of a path. */
const GENERATOR_PATH_DRAG_CURSORS: Readonly<Partial<Record<string, string>>> = {
  points: 'move',
  handle: 'move',
  twist: 'grabbing',
};

/** What a press decides at once; the rest of a grab follows from the pointer. */
type GeneratorPathPress = Omit<GeneratorPathGrab, 'mode' | 'x' | 'y' | 'moved' | 'axis'>;

/**
 * The paths of the object being edited, picked and moved as in the curve
 * editor. Clicking a point or the line of a stretch selects it, Shift adds to
 * the selection and Ctrl toggles, and a drag on empty space box-selects points.
 * Dragging a selected point moves every selected point together, and dragging a
 * handle of a shown stretch bends it, on the grid plane facing the camera; X, Y
 * or Z locks the drag to that world axis and Shift turns grid snapping the
 * other way; a dragged point or handle lands on a vertex, edge or face under
 * the pointer when snapping reaches one. Each drag is one undo step. A still
 * Ctrl click on empty space adds a point after the last selected one, a double
 * click on the line of a stretch adds a point there, Delete removes the
 * selected points, and Escape takes back a drag or clears the selection.
 */
export class GeneratorPathWidget extends Widget {
  /** Point and handle dots by pane and key. */
  private readonly dots = new WidgetScreenCanvas('5', 'pathDots');
  /** Line pieces by pane and key. */
  private readonly lines = new WidgetScreenCanvas('4', 'pathLines');
  /** Turn labels of coils by pane and key. */
  private readonly labels = new WidgetScreenElements(generatorPathTwistLabelCreate);
  /** Coils round twisting stretches. */
  private readonly coils = new GeneratorPathCoilLayer();
  /** Press in progress, or null. */
  private grab: GeneratorPathGrab | null = null;
  /** Box-select rectangle, once shown. */
  private marquee: HTMLElement | null = null;
  /** Client point of the last press on a point, handle, line or added point. */
  private claimed: { x: number; y: number } | null = null;
  /** Twist drag in progress, or null. */
  private twisting: GeneratorPathTwistDrag | null = null;
  /** Tells a double click on the line of a stretch from two clicks. */
  private readonly double = new GeneratorPathDoubleClick();
  /** Turns snapping over at once when Shift changes during a drag. */
  private readonly shift = new GeneratorShiftWatch(() => {
    if (this.grab?.moved) this.dragApply(this.grab);
  });

  /** Draws every path of this frame, with its twist, and hides the rest. */
  override onRender(): void {
    widgetScreenPass(() => this.draw(this.host()));
  }

  /**
   * Draws every path of the edited object in every pane, with its twist, and
   * the cursor over what can be dragged.
   *
   * @param host Edit host, or null outside the editor.
   */
  private draw(host: GeneratorEditHost | null): void {
    const shown = new Set<HTMLElement>();
    this.dots.begin();
    this.lines.begin();
    const paths = host?.paths() ?? [];
    for (const pane of host?.panes() ?? [])
      for (const path of paths) {
        generatorPathDraw({ dots: this.dots, lines: this.lines }, pane, path);
        generatorPathTwistDraw(this.twistLayers(), pane, path, shown);
      }
    generatorPathTwistLabelsSpread(shown);
    this.hideOthers(shown);
    if (host) this.cursorShow(host);
  }

  /**
   * Shows the move cursor over a point or handle and a hand over a twist tip,
   * and keeps it while one is dragged.
   *
   * @param host Edit host.
   */
  private cursorShow(host: GeneratorEditHost): void {
    const editor = this.editor;
    if (!editor) return;
    const grab = this.grab;
    if (grab) {
      const cursor = grab.moved || grab.kind === 'twist' ? GENERATOR_PATH_DRAG_CURSORS[grab.kind] : undefined;
      if (cursor) editor.setMouseCursor(cursor, grab.pane.pickElement);
      return;
    }
    const hit = generatorPathHit(host, editor.lastPointerClientX, editor.lastPointerClientY, false);
    const cursor = hit ? GENERATOR_PATH_HOVER_CURSORS[hit.kind] : undefined;
    if (hit && cursor) editor.setMouseCursor(cursor, hit.pane.pickElement);
  }

  /**
   * Returns the elements twists are drawn with.
   *
   * @returns Layers.
   */
  private twistLayers(): GeneratorPathTwistLayers {
    return { dots: this.dots, lines: this.lines, labels: this.labels, coils: this.coils };
  }

  /**
   * Ends the frame of the dot and line canvases and hides every label and coil
   * not shown this frame.
   *
   * @param shown Elements shown this frame.
   */
  private hideOthers(shown: ReadonlySet<HTMLElement>): void {
    this.dots.end();
    this.lines.end();
    this.labels.hideOthers(shown);
    this.coils.hideOthers();
  }

  /**
   * Starts a left press: on a point, handle or line it selects and grabs, and
   * on empty space it starts a box select or, with Ctrl, a point to add.
   *
   * @param button Mouse button index.
   */
  override onMouseDown(button: number): void {
    const editor = this.editor;
    const host = this.host();
    if (button !== 0 || !editor || !host || this.grab) return;
    const [x, y] = [editor.lastPointerClientX, editor.lastPointerClientY];
    const mode = generatorSelectMode(editor);
    const hit = generatorPathHit(host, x, y);
    const press = hit ? this.hitPress(hit, mode) : this.emptyPress(host, x, y, mode);
    this.claimed = hit || press?.kind === 'add' ? { x, y } : null;
    if (!press) return;
    this.grab = { ...press, mode, x, y, moved: false, axis: TransformModalAxis.None };
    this.shift.start(editor, press.pane.pickElement.ownerDocument.defaultView);
    this.latchWantsActiveFromGizmoState(true);
  }

  /** Moves what is grabbed, or stretches the box select, with the pointer. */
  override onGlobalMouseDrag(): void {
    const grab = this.grab;
    const editor = this.editor;
    if (!grab || !editor) return;
    const { lastPointerClientX: x, lastPointerClientY: y } = editor;
    if (Math.hypot(x - grab.x, y - grab.y) > GENERATOR_PATH_STILL_PX) grab.moved = true;
    if (!grab.moved) return;
    if (grab.kind === 'add' || grab.kind === 'marquee')
      this.marquee = generatorPathMarqueeShow(grab.pane.pickElement.ownerDocument, generatorPathBox(grab, x, y));
    else this.dragApply(grab);
  }

  /**
   * Ends a press: a drag becomes one undo step, a box select selects the points
   * inside it, and a still click does what clicking there does.
   *
   * @param button Mouse button index.
   */
  override onGlobalMouseUp(button: number): void {
    const grab = this.grab;
    const host = this.host();
    const editor = this.editor;
    if (button !== 0 || !grab || !host || !editor) return;
    this.grabStop();
    if (!grab.moved) this.click(host, grab);
    else if (grab.kind === 'points' || grab.kind === 'handle' || grab.kind === 'twist') host.changeEnd();
    else if (grab.kind !== 'still') this.boxSelect(host, grab, editor.lastPointerClientX, editor.lastPointerClientY);
  }

  /**
   * Returns whether a release ends a press on the path, so the tool does not
   * also pick what lies under it.
   *
   * @param clientX Release client X.
   * @param clientY Release client Y.
   * @returns True after a press on a point, handle, line or a Ctrl click.
   */
  override claimsClickAt(clientX: number, clientY: number): boolean {
    return this.claimed?.x === clientX && this.claimed.y === clientY;
  }

  /**
   * Handles X, Y and Z, which lock a drag to that world axis or free it again,
   * Escape, which takes back a press or else clears the selection, and Delete,
   * which removes the selected points.
   *
   * @param keyCode Key code.
   * @returns True when the key was used.
   */
  override onKeyDown(keyCode: string): boolean {
    const host = this.host();
    const axis = generatorAxisKey(keyCode);
    if (axis) return this.axisLock(axis);
    if (keyCode === 'Escape') return this.escape(host);
    return (keyCode === 'Delete' || keyCode === 'Backspace') && host !== null && this.pointsRemove(host);
  }

  /**
   * Returns whether something on a path is being dragged or box selected.
   *
   * @returns True once a press has moved.
   */
  dragging(): boolean {
    return this.grab?.moved === true;
  }

  /**
   * Takes back a press in progress, keeping the selection.
   *
   * @returns True when a press was running.
   */
  pressCancel(): boolean {
    return this.grab !== null && this.escape(this.host());
  }

  /** Takes back a drag and hides the paths when the tool is left. */
  override onDeactivate(): void {
    this.escape(this.host());
    pathEditSelect(null);
    this.dots.begin();
    this.lines.begin();
    this.hideOthers(new Set());
    super.onDeactivate();
  }

  /**
   * Selects what a press hit and returns what the press grabs: the selected
   * points from a selected point, a handle, or nothing to drag.
   *
   * @param hit Point, handle or line pressed.
   * @param mode How the press changes the selection.
   * @returns Press.
   */
  private hitPress(hit: GeneratorPathTarget, mode: PathEditSelectMode): GeneratorPathPress {
    const base = { ...hit, kind: 'still' as const, points: [], collapse: false };
    if (hit.kind === 'handle') return { ...base, kind: 'handle' };
    if (hit.kind === 'twist') return this.twistPress(hit, base);
    if (hit.kind === 'segment') {
      this.select(hit.path, { points: [], segments: [hit.point] }, mode);
      return { ...base, kind: 'line' };
    }
    const current = pathEditSelected();
    const kept = mode === 'replace' && current && this.holds(current, hit.path, hit.point) ? current : null;
    const next = kept ?? this.select(hit.path, { points: [hit.point], segments: [] }, mode);
    return next.points.includes(hit.point) ? { ...base, kind: 'points', points: next.points, collapse: !!kept } : base;
  }

  /**
   * Returns what a press on empty space does: a Ctrl press adds a point when it
   * stays still, and any other press starts a box select. Without a path to
   * edit, the press only clears the selection.
   *
   * @param host Edit host.
   * @param x Press client X.
   * @param y Press client Y.
   * @param mode How the press changes the selection.
   * @returns Press, or null.
   */
  private emptyPress(
    host: GeneratorEditHost,
    x: number,
    y: number,
    mode: PathEditSelectMode,
  ): GeneratorPathPress | null {
    const pane = host.panes().find((each) => generatorPathPaneHas(each, x, y));
    const path = generatorPathPicked(host)?.path ?? host.paths()[0];
    if (!pane || !path) {
      if (pathEditSelected()) pathEditSelect(null);
      return null;
    }
    const selected = generatorPathPicked(host)?.selection.points ?? [];
    const point = selected.length > 0 ? Math.max(...selected) : path.path.points.length - 1;
    const anchor = generatorPathWorld(path, path.path.points[point] ?? [0, 0, 0]);
    const kind = mode === 'toggle' ? ('add' as const) : ('marquee' as const);
    return { kind, path, point, handle: null, points: [], anchor, pane, collapse: false };
  }

  /**
   * Moves the grabbed points or handle to the pointer: onto the vertex, edge or
   * face under it when one is in reach, else on the grid plane through the
   * grabbed one, or along the locked axis.
   *
   * @param grab Point or handle drag.
   */
  private dragApply(grab: GeneratorPathGrab): void {
    const host = this.host();
    if (host && this.twisting && grab.kind === 'twist') return this.twistApply(host, this.twisting);
    if (!host || !this.editor || !grab.path || (grab.kind !== 'points' && grab.kind !== 'handle')) return;
    const world = this.pointerWorld(host, grab.pane, grab.anchor, grab.axis);
    const moved = world ? generatorPathDragged(grab, world) : null;
    if (moved) host.pathWrite(grab.path, moved);
  }

  /**
   * Starts a twist of the selected points by the tip of a point's up line.
   *
   * @param hit Tip pressed.
   * @param base Press without a drag.
   * @returns Press.
   */
  private twistPress(hit: GeneratorPathTarget, base: GeneratorPathPress): GeneratorPathPress {
    const line = generatorPathTwistHandles(hit.path).find((each) => each.point === hit.point);
    const points = generatorPathPicked(this.host()!)?.selection.points ?? [hit.point];
    const press = new THREE.Vector2(this.editor!.lastPointerClientX, this.editor!.lastPointerClientY);
    if (!line) return base;
    this.twisting = new GeneratorPathTwistDrag(hit.path, points, line, hit.pane, press);
    return { ...base, kind: 'twist', points };
  }

  /**
   * Twists the grabbed points as far as the pointer went round, snapped by the
   * rotation step.
   *
   * @param host Edit host.
   * @param twisting Twist drag.
   */
  private twistApply(host: GeneratorEditHost, twisting: GeneratorPathTwistDrag): void {
    const editor = this.editor!;
    const invert = generatorShiftHeld(editor);
    const pointer = new THREE.Vector2(editor.lastPointerClientX, editor.lastPointerClientY);
    host.pathWrite(
      twisting.path,
      twisting.follow(pointer, (degrees) => host.snapAngle(degrees, invert)),
    );
  }

  /**
   * Returns the world point under the pointer for a point placed from an
   * anchor: on scene geometry in reach, else snapped to the grid on the plane
   * facing the camera, or along a locked axis.
   *
   * @param host Edit host.
   * @param pane Pane of the pointer.
   * @param anchor World point being placed, as it was when the press started.
   * @param lock Axis lock.
   * @returns World point, or null when the pane looks along the plane or axis.
   */
  private pointerWorld(
    host: GeneratorEditHost,
    pane: EditorViewportPickContext,
    anchor: THREE.Vector3,
    lock: TransformModalAxis,
  ): THREE.Vector3 | null {
    const editor = this.editor!;
    const { lastPointerClientX: x, lastPointerClientY: y } = editor;
    const invert = generatorShiftHeld(editor);
    const snapped = host.snapPoint({ pane, clientX: x, clientY: y, source: anchor, axis: lock, invert });
    if (snapped) return snapped;
    const snap = (value: number): number => host.snapDistance(value, invert);
    const axis = generatorAxisIndex(lock);
    if (axis === null) return generatorPathPlanePoint(pane, x, y, anchor, snap);
    return generatorPathAxisPoint(pane, x, y, anchor, generatorAxisUnit(axis, host.axisOrientation()), snap);
  }

  /**
   * Finishes a still click: a Ctrl click on empty space adds a point, a click
   * on empty space clears the selection and picks what lies under it, a click
   * on a point of a larger selection selects only that point, and a double
   * click on the line of a stretch adds a point there.
   *
   * @param host Edit host.
   * @param grab Still press.
   */
  private click(host: GeneratorEditHost, grab: GeneratorPathGrab): void {
    if (grab.kind === 'line') this.lineClick(host, grab);
    else if (grab.kind === 'add') this.pointAdd(host, grab);
    else if (grab.kind === 'marquee' && grab.mode === 'replace') this.emptyClick(host, grab);
    else if (grab.collapse && grab.path) this.select(grab.path, { points: [grab.point], segments: [] }, 'replace');
  }

  /**
   * Clears the selection after a still click on empty space, and selects what
   * lies under it, as a click does outside the path.
   *
   * @param host Edit host.
   * @param grab Still press.
   */
  private emptyClick(host: GeneratorEditHost, grab: GeneratorPathGrab): void {
    if (generatorPathClickStays(host, grab.x, grab.y)) return;
    pathEditSelect(null);
    host.pickEditable(grab.x, grab.y);
  }

  /**
   * Selects the points inside a box select, of the selected path first; a Ctrl
   * box select toggles them.
   *
   * @param host Edit host.
   * @param grab Box select.
   * @param x Release client X.
   * @param y Release client Y.
   */
  private boxSelect(host: GeneratorEditHost, grab: GeneratorPathGrab, x: number, y: number): void {
    const mode = grab.kind === 'add' ? 'toggle' : grab.mode;
    const preferred = generatorPathPicked(host)?.path;
    const paths = preferred ? [preferred, ...host.paths().filter((each) => each !== preferred)] : host.paths();
    const boxed = generatorPathBoxed(paths, grab.pane, generatorPathBox(grab, x, y));
    if (boxed) this.select(boxed.path, { points: boxed.points, segments: [] }, mode);
    else if (mode === 'replace') pathEditSelect(null);
  }

  /**
   * Locks a drag to a world axis, or frees it when the same axis is locked, and
   * moves the drag at once.
   *
   * @param axis Axis of the key pressed.
   * @returns True during a point or handle press.
   */
  private axisLock(axis: TransformModalAxis.X | TransformModalAxis.Y | TransformModalAxis.Z): boolean {
    const grab = this.grab;
    if (!grab || (grab.kind !== 'points' && grab.kind !== 'handle')) return false;
    grab.axis = transformModalAxisToggle(grab.axis, axis);
    if (grab.moved) this.dragApply(grab);
    return true;
  }

  /**
   * Takes back a press, or else clears the selection.
   *
   * @param host Edit host, or null.
   * @returns True when there was a press or a selection.
   */
  private escape(host: GeneratorEditHost | null): boolean {
    const grab = this.grab;
    if (grab) {
      if (grab.moved && (grab.kind === 'points' || grab.kind === 'handle' || grab.kind === 'twist'))
        host?.changeCancel();
      this.grabStop();
      return true;
    }
    if (!pathEditSelected()) return false;
    pathEditSelect(null);
    return true;
  }

  /**
   * Adds a point after the grabbed one under a still Ctrl click, on the scene
   * geometry in reach or else at the grid point, as one undo step, and selects
   * it.
   *
   * @param host Edit host.
   * @param grab Still Ctrl press.
   */
  private pointAdd(host: GeneratorEditHost, grab: GeneratorPathGrab): void {
    const path = grab.path;
    if (!this.editor || !path) return;
    const world = this.pointerWorld(host, grab.pane, grab.anchor, TransformModalAxis.None);
    host.snapEnd();
    if (!world) return;
    host.pathWrite(path, pathAssetPointInsert(path.path, grab.point, generatorPathScript(path, world)));
    host.changeEnd();
    pathEditSelect({ stepId: path.stepId, name: path.name, points: [grab.point + 1], segments: [] });
  }

  /**
   * Adds a point where the line of a stretch is double clicked, keeping the
   * shape, as one undo step, and selects it.
   *
   * @param host Edit host.
   * @param grab Still press on the line.
   */
  private lineClick(host: GeneratorEditHost, grab: GeneratorPathGrab): void {
    const path = grab.path;
    const at = performance.now();
    if (!path || !this.double.clicked({ key: path.key, stretch: grab.point, x: grab.x, y: grab.y, at })) return;
    const part = generatorPathLinePart(path, grab.point, grab.pane, grab.x, grab.y);
    generatorPathOutcomeApply(host, path, generatorPathInsertAt(path, grab.point, part));
  }

  /**
   * Removes the selected points as one undo step; the point after them is
   * selected.
   *
   * @param host Edit host.
   * @returns True when points were removed.
   */
  private pointsRemove(host: GeneratorEditHost): boolean {
    const picked = generatorPathPicked(host);
    return (
      picked !== null &&
      generatorPathOutcomeApply(host, picked.path, pathEditDelete(picked.path.path, picked.selection))
    );
  }

  /**
   * Changes the selection and returns it.
   *
   * @param path Path clicked or boxed.
   * @param picked Points and stretches clicked or boxed.
   * @param mode How the selection changes.
   * @returns New selection.
   */
  private select(
    path: ModifierStackPath,
    picked: { points: readonly number[]; segments: readonly number[] },
    mode: PathEditSelectMode,
  ): PathEditSelection {
    const next = pathEditSelectionChange(pathEditSelected(), path, picked, mode);
    pathEditSelect(next);
    return next;
  }

  /**
   * Returns whether a selection holds a point of a path.
   *
   * @param selection Selection.
   * @param path Path.
   * @param point Point index.
   * @returns True when the point is selected.
   */
  private holds(selection: PathEditSelection, path: ModifierStackPath, point: number): boolean {
    return selection.stepId === path.stepId && selection.name === path.name && selection.points.includes(point);
  }

  /** Forgets the press, hides the box select and gives keys back to the tool. */
  private grabStop(): void {
    this.grab = null;
    this.twisting = null;
    this.host()?.snapEnd();
    this.shift.stop();
    if (this.marquee) this.marquee.hidden = true;
    this.clearWantsActiveLatch();
    const editor = this.editor;
    const tool = editor?.activeTool;
    if (editor && tool && this.isActive) editor.trySwitchActiveEventReceiver(tool);
  }

  /**
   * Returns the edit host.
   *
   * @returns Host, or null outside the layout.
   */
  private host(): GeneratorEditHost | null {
    return this.editor?.getServices()?.getGeneratorEditHost?.() ?? null;
  }
}

/**
 * Returns whether a client point is over a pane.
 *
 * @param pane Pane.
 * @param x Client X.
 * @param y Client Y.
 * @returns True inside the pane.
 */
function generatorPathPaneHas(pane: EditorViewportPickContext, x: number, y: number): boolean {
  const rect = pane.pickElement.getBoundingClientRect();
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}
