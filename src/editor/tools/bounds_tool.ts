import type { Object3D } from 'three';
import { TransformMode } from '@/types/transform_mode.js';
import { BoxSelectTool } from './box_select_tool.js';
import { BoundsWidget } from '@/editor/widgets/bounds_widget.js';
import { widgetsClaimClickAt } from '@/editor/widgets/widget.js';
import { GeneratorEditButton } from '@/editor/widgets/generator_edit_button.js';
import { GeneratorTool } from './generator/generator_tool.js';
import { GeneratorDrawWidget } from './generator/generator_draw_widget.js';

/**
 * Permanent bounds tool (Shape Editor-style tool + widget): object selection
 * via BoxSelectTool base, bounds gizmo owned by BoundsWidget only, and the Edit
 * button that enters the Generator tool for a selected generator. Selecting a
 * Path object while in Bounds enters the Generator tool by itself; coming back
 * to Bounds, as with Escape, stays there until the selection changes or the
 * Path object is clicked again, in a pane or in the Outliner.
 */
export class BoundsTool extends BoxSelectTool {
  private readonly boundsWidget: BoundsWidget;
  private readonly editButton: GeneratorEditButton;
  private readonly generatorTool: GeneratorTool;
  private readonly drawings = new GeneratorDrawWidget();
  /** Path object the Generator tool was last entered for by selecting it. */
  private pathEntered: Object3D | null = null;
  /** Picks counted when the selected Path object was last looked at. */
  private picksSeen = 0;

  /** Creates a bounds tool. */
  constructor() {
    super();
    this.boundsWidget = new BoundsWidget();
    this.generatorTool = new GeneratorTool();
    this.editButton = new GeneratorEditButton(() => this.editGenerator());
  }

  /** Called when the tool is activated. */
  override onActivate(): void {
    super.onActivate();
    this.pathEntered = this.selectedPath();
    this.picksSeen = this.picks();
    this.activateBoundsWidgetPath();
  }

  /** Called when the tool is deactivated. */
  override onDeactivate(): void {
    super.onDeactivate();
    this.editButton.hide();
  }

  /** Called when the tool is rendered. */
  override onRender(): void {
    super.onRender();
    this.updateBoundsWidgetVisibility();
    this.enterSelectedPath();
  }

  /**
   * Selects on a click, except a click on the Edit button.
   *
   * @param button Mouse button index.
   */
  override onGlobalMouseUp(button: number): void {
    if (
      button === 0 &&
      this.editor &&
      widgetsClaimClickAt(this.editor.getWidgets(), this.editor.lastPointerClientX, this.editor.lastPointerClientY)
    ) {
      return;
    }
    super.onGlobalMouseUp(button);
  }

  /** Permanent path: bounds mode and BoundsWidget (Shape Editor AddWidget). */
  private activateBoundsWidgetPath(): void {
    const services = this.editor?.getServices();
    if (!services || !this.editor) {
      return;
    }
    services.setWidgetMode(TransformMode.BOUNDS);
    services.refreshGizmoPresentation();
    services.setStatusMessage('Bounds');
    this.editor.addWidget(this.boundsWidget);
    this.editor.addWidget(this.editButton);
    this.editor.addWidget(this.drawings);
    this.updateBoundsWidgetVisibility();
  }

  /** Shows the bounds widget when there is a selection. */
  private updateBoundsWidgetVisibility(): void {
    if (!this.editor) {
      return;
    }
    this.boundsWidget.visible = this.editor.selectedSegmentsCount > 0;
  }

  /**
   * Enters the Generator tool when a Path object has just been selected on its
   * own outside mesh edit mode, or picked again while it stays selected.
   */
  private enterSelectedPath(): void {
    const path = this.selectedPath();
    const picks = this.picks();
    const fresh = path !== null && (path !== this.pathEntered || picks !== this.picksSeen);
    this.pathEntered = path;
    this.picksSeen = picks;
    if (fresh) this.editGenerator();
  }

  /**
   * Returns how many times the user has picked objects.
   *
   * @returns Pick count, or 0 outside the editor.
   */
  private picks(): number {
    return this.editor?.getServices()?.getGeneratorEditHost?.()?.picks() ?? 0;
  }

  /**
   * Returns the selected Path object, when it is selected on its own outside
   * mesh edit mode.
   *
   * @returns Path object, or null.
   */
  private selectedPath(): Object3D | null {
    const services = this.editor?.getServices();
    const host = services?.getGeneratorEditHost?.() ?? null;
    const editable = host && !services?.isEditModeActive() ? host.selectedEditable() : null;
    return editable && host?.pathOnly() ? editable : null;
  }

  /** Enters the Generator tool while Bounds is still the active tool. */
  private editGenerator(): void {
    if (this.editor?.activeTool === this) this.editor.switchTool(this.generatorTool);
  }
}
