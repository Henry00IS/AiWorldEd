import { Tool } from '@/editor/tools/tool.js';
import type { GeneratorEditHost } from './generator_edit_host.js';
import { GeneratorPathWidget } from './generator_path_widget.js';
import { GeneratorPathBar } from './generator_path_bar.js';
import { generatorPathClickStays } from './generator_path_target.js';
import { GeneratorSliderWidget } from './generator_slider_widget.js';
import { GeneratorDrawWidget } from './generator_draw_widget.js';
import { GeneratorButtonWidget } from './generator_button_widget.js';
import { GeneratorAimWidget } from './generator_aim_widget.js';
import { widgetsClaimClickAt } from '@/editor/widgets/widget.js';

/**
 * Edits the widgets of the selected object in the scene. Transform gizmos and
 * bounds rulers are hidden, the rail shows its own Generator highlight, a still
 * click only switches to another object with an edit mode, and Escape returns
 * to the Bounds tool.
 */
export class GeneratorTool extends Tool {
  /** Hint last shown in the status bar. */
  private status = '';
  /** Client point of the last left press, or null. */
  private press: { x: number; y: number } | null = null;
  /** Slider handles of the edited object. */
  private readonly sliders = new GeneratorSliderWidget();
  /** Paths of the edited object. */
  private readonly paths = new GeneratorPathWidget();
  /** Path tools, shown while a path is selected. */
  private readonly pathBar = new GeneratorPathBar(() => this.paths.dragging() || this.changing());
  /** Debug drawings of the edited object. */
  private readonly drawings = new GeneratorDrawWidget();
  /** Widget Buttons and Widget Toggles of the edited object. */
  private readonly buttons = new GeneratorButtonWidget();
  /** Widget Direction arrows of the edited object. */
  private readonly aims = new GeneratorAimWidget();

  /** Called when the tool is activated. */
  override onActivate(): void {
    this.host()?.setEditing(true);
    this.editor?.addWidget(this.sliders);
    this.editor?.addWidget(this.paths);
    this.editor?.addWidget(this.pathBar);
    this.editor?.addWidget(this.drawings);
    this.editor?.addWidget(this.buttons);
    this.editor?.addWidget(this.aims);
    this.status = '';
    this.statusShow();
  }

  /** Shows the hint for what is edited now, once it changes. */
  private statusShow(): void {
    const status = generatorToolStatus(this.host());
    if (status === this.status) return;
    this.status = status;
    this.editor?.getServices()?.setStatusMessage(status);
  }

  /** Called when the tool is deactivated. */
  override onDeactivate(): void {
    this.press = null;
    this.host()?.setEditing(false);
  }

  /**
   * Returns to Bounds once no object with an edit mode is selected, as after
   * undo.
   */
  override onRender(): void {
    if (this.editor && !this.host()?.selectedEditable()) return this.editor.userSwitchToBoundsTool();
    this.statusShow();
  }

  /**
   * Remembers where a left press started.
   *
   * @param button Mouse button index.
   */
  override onMouseDown(button: number): void {
    if (button !== 0 || !this.editor) return;
    this.press = { x: this.editor.lastPointerClientX, y: this.editor.lastPointerClientY };
  }

  /** Forgets a press once the pointer moves at all, even if it comes back. */
  override onGlobalMouseDrag(): void {
    const editor = this.editor;
    const press = this.press;
    if (editor && press && (press.x !== editor.lastPointerClientX || press.y !== editor.lastPointerClientY))
      this.press = null;
  }

  /**
   * Switches to the object with an edit mode under a click that did not move,
   * unless a Widget Button takes the click.
   *
   * @param button Mouse button index.
   */
  override onGlobalMouseUp(button: number): void {
    const editor = this.editor;
    const press = this.press;
    if (button !== 0 || !editor || !press) return;
    this.press = null;
    if (press.x !== editor.lastPointerClientX || press.y !== editor.lastPointerClientY) return;
    if (widgetsClaimClickAt(editor.getWidgets(), press.x, press.y)) return;
    const host = this.host();
    if (!host || generatorPathClickStays(host, press.x, press.y)) return;
    host.pickEditable(press.x, press.y);
  }

  /**
   * Lets the paths use Escape and Delete first and the path tools their keys,
   * then returns to the Bounds tool on Escape.
   *
   * @param keyCode Key code string.
   * @param event Keyboard event, when one is known.
   * @returns True when the key was handled.
   */
  override onKeyDown(keyCode: string, event?: KeyboardEvent): boolean {
    if (this.paths.onKeyDown(keyCode)) return true;
    if (this.pathBar.keyed(keyCode, event)) return true;
    if (keyCode !== 'Escape' || !this.editor) return false;
    this.editor.userSwitchToBoundsTool();
    return true;
  }

  /**
   * Returns whether a change such as a drag runs in the edited object.
   *
   * @returns True while a change runs.
   */
  changing(): boolean {
    return this.host()?.changing() === true;
  }

  /**
   * Takes back a change in progress, such as a drag of a slider, aim, point,
   * handle or twist, as when another member holds the object online. The
   * selection and the tool stay.
   *
   * @returns True when a change was running.
   */
  cancelChange(): boolean {
    const host = this.host();
    if (!host?.changing()) return false;
    this.sliders.onKeyDown('Escape');
    this.aims.onKeyDown('Escape');
    this.paths.pressCancel();
    if (host.changing()) host.changeCancel();
    return true;
  }

  /**
   * Returns the scene host, or null outside the editor.
   *
   * @returns Host or null.
   */
  private host(): GeneratorEditHost | null {
    return this.editor?.getServices()?.getGeneratorEditHost?.() ?? null;
  }
}

/**
 * Returns the status bar hint for the edited object: its name, how to draw its
 * paths when it has any, and how to leave.
 *
 * @param host Edit host, or null outside the editor.
 * @returns Hint.
 */
export function generatorToolStatus(host: GeneratorEditHost | null): string {
  const paths = (host?.paths().length ?? 0) > 0;
  const title = paths && host?.pathOnly() ? 'Path' : 'Generator';
  const hint = paths ? ' · Ctrl+Click Adds a Point · Double-Click a Line Inserts One · Drag the Diamond to Twist' : '';
  return `${title}${hint} · Esc Returns to Bounds`;
}
