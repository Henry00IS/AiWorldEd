import type * as THREE from 'three';
import type { ManagerSelection } from '@/selection/object/manager_selection.js';
import type { CommandStack } from '@/commands/command_stack.js';
import type { TextureLockSettings } from '@/texture/lock/texture_lock_settings.js';
import { PanelGroupBase } from '@/ui/panel_group/panel_group_base.js';
import { PanelProperties, type SolidBrushPropertyHandlers } from '@/ui/properties/panel_properties.js';

/**
 * Every open Inspector pane. All copies follow the shared selection; handlers
 * set here reach Inspectors opened later too.
 */
export class PanelPropertiesGroup extends PanelGroupBase<PanelProperties> {
  private readonly selectionManager: ManagerSelection;

  /**
   * Creates an empty group; Inspector panes open through panelCreate.
   *
   * @param selectionManager Shared selection manager.
   */
  constructor(selectionManager: ManagerSelection) {
    super();
    this.selectionManager = selectionManager;
  }

  /**
   * Sets the solid brush operation and rebuild handlers.
   *
   * @param handlers Brush property handlers, or null to clear.
   */
  setSolidBrushHandlers(handlers: SolidBrushPropertyHandlers | null): void {
    this.settingApply('solidBrush', (panel) => panel.setSolidBrushHandlers(handlers));
  }

  /**
   * Sets the callback run after position, rotation and scale edits commit.
   *
   * @param callback Receives the edited objects, or null.
   */
  setAfterTransformCommit(callback: ((objects: THREE.Object3D[]) => void) | null): void {
    this.settingApply('afterTransform', (panel) => panel.setAfterTransformCommit(callback));
  }

  /**
   * Sets the undo stack for property edits.
   *
   * @param stack Command stack.
   */
  setCommandStack(stack: CommandStack): void {
    this.settingApply('commandStack', (panel) => panel.setCommandStack(stack));
  }

  /**
   * Sets texture lock settings for scale edits.
   *
   * @param settings Shared texture lock settings, or null.
   */
  setTextureLockSettings(settings: TextureLockSettings | null): void {
    this.settingApply('textureLock', (panel) => panel.setTextureLockSettings(settings));
  }

  /** Re-reads transform values in every open Inspector (live during drags). */
  refreshBoundObject(): void {
    this.panelsEach((panel) => panel.refreshBoundObject());
  }

  /** Repaints every open Inspector for the active theme. */
  refreshThemeChrome(): void {
    this.panelsEach((panel) => panel.refreshThemeChrome());
  }

  /**
   * Constructs one Inspector.
   *
   * @param host Element that receives the Inspector.
   * @returns New Inspector.
   */
  protected panelConstruct(host: HTMLElement): PanelProperties {
    return new PanelProperties(host, this.selectionManager);
  }

  /**
   * Shows the current selection in a newly opened Inspector.
   *
   * @param panel New Inspector.
   */
  protected panelOpened(panel: PanelProperties): void {
    panel.syncFromSelection();
  }
}
