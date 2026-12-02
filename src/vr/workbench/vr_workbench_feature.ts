import * as THREE from 'three';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import type { VrHand } from '@/vr/hands/vr_hand.js';
import { VR_HAND_INDEX_TIP } from '@/vr/hands/vr_hand_joints.js';
import { VR_HAPTIC_PRESS, VR_HAPTIC_TICK, vrHapticPulse } from '@/vr/input/vr_haptics.js';
import { VR_POINTER_OWNER } from '@/vr/pointer/vr_pointer_feature.js';
import type { VrFeature, VrFrameContext } from '@/vr/vr_feature.js';
import { VR_THEME } from '@/vr/vr_theme.js';
import type { VrToolgunLoad } from './vr_toolgun_load.js';
import { vrWorkbenchCatalog, type VrWorkbenchCatalogHost } from './vr_workbench_catalog.js';
import { VrWorkbenchGrab } from './vr_workbench_grab.js';
import {
  VR_WORKBENCH_BUTTON_HEIGHT,
  VR_WORKBENCH_TOP_HEIGHT,
  vrWorkbenchButtons,
  type VrWorkbenchButtonRole,
} from './vr_workbench_layout.js';
import {
  VR_WORKBENCH_HOLSTER,
  VR_WORKBENCH_HOLSTER_YAW,
  VrWorkbenchModel,
  vrWorkbenchSummonLift,
  type VrWorkbenchButtonLook,
} from './vr_workbench_model.js';
import { VrWorkbenchPages } from './vr_workbench_pages.js';
import { VrWorkbenchPoke } from './vr_workbench_poke.js';
import type { VrWorkbenchTool } from './vr_workbench_tool.js';

/** How far in front of the head the bench appears (meters). */
const VR_WORKBENCH_SUMMON_DISTANCE = 0.45;

/** How often the labels follow the editor (enabled states, live menus). */
const VR_WORKBENCH_REFRESH_SECONDS = 0.5;

/**
 * Label drawing time per frame in milliseconds: a page of long names draws over
 * a few frames instead of one long one.
 */
const VR_WORKBENCH_DRAW_BUDGET_MS = 3;

/**
 * Arrow labels by role and step. Rows run away from the player, so the next
 * page (the button at the back) points away and the previous one (in front)
 * points back.
 */
export const VR_WORKBENCH_ARROWS: Readonly<Record<string, string>> = {
  'tabs:-1': '◀',
  'tabs:1': '▶',
  'page:-1': '▼',
  'page:1': '▲',
};

/** What the workbench needs from the session. */
export interface VrWorkbenchHost extends VrWorkbenchCatalogHost {
  /** Helper layer. */
  layer: PlayerHelperLayer;
  /** The toolgun's loaded tool. */
  load: VrToolgunLoad;
  /**
   * Shows a status message.
   *
   * @param message Message.
   */
  showStatusMessage: (message: string) => void;
  /**
   * Runs editor work right after the headset frame (tools can rebuild CSG).
   *
   * @param run Work.
   */
  defer: (run: () => void) => void;
}

/**
 * The 3D workbench: summoned to waist height in front of the player with the
 * right B button, moved by its side handles, and carrying the editor's whole
 * arsenal on poke buttons: category tabs along the front edge, a page of tool
 * tiles behind them. Poking a tile runs that tool through the editor's own
 * entry point and loads it into the toolgun.
 */
export class VrWorkbenchFeature implements VrFeature {
  readonly model: VrWorkbenchModel;
  private readonly layout = vrWorkbenchButtons();
  private readonly pages = new VrWorkbenchPages();
  private readonly poke = new VrWorkbenchPoke(this.layout, VR_WORKBENCH_TOP_HEIGHT + VR_WORKBENCH_BUTTON_HEIGHT);
  private readonly grab: VrWorkbenchGrab;
  private readonly inverse = new THREE.Matrix4();
  private readonly tip = new THREE.Vector3();
  private readonly head = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly holsterTurn = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    VR_WORKBENCH_HOLSTER_YAW,
  );
  private isShown = false;
  private refreshAt = 0;
  private isDrawPending = false;

  /**
   * Creates the bench (hidden until summoned) and draws its labels now, before
   * the first headset frame, so the first summon does not draw them all at
   * once.
   *
   * @param host Session host.
   */
  constructor(private readonly host: VrWorkbenchHost) {
    this.model = new VrWorkbenchModel(this.layout);
    this.model.root.visible = false;
    this.grab = new VrWorkbenchGrab(this.model);
    host.layer.helperAdd(this.model.root);
    this.refresh(0, true, Infinity);
  }

  /** @inheritdoc */
  update(context: VrFrameContext): void {
    if (context.hands.right.slot.input.wasPressed('secondary')) this.summonToggle(context);
    if (!this.isShown) return;
    this.grab.update(context.hands.both);
    this.model.root.updateMatrixWorld(true);
    this.inverse.copy(this.model.root.matrixWorld).invert();
    this.pokeUpdate(context.hands.both);
    if (this.isDrawPending || context.nowSeconds >= this.refreshAt)
      this.refresh(context.nowSeconds, !this.isDrawPending);
  }

  /**
   * Tells whether the bench is out.
   *
   * @returns True when shown.
   */
  isVisible(): boolean {
    return this.isShown;
  }

  /**
   * Writes where the toolgun rests.
   *
   * @param position World position.
   * @param quaternion World orientation.
   */
  holsterWorld(position: THREE.Vector3, quaternion: THREE.Quaternion): void {
    this.model.root.updateMatrixWorld(true);
    position.copy(VR_WORKBENCH_HOLSTER).applyMatrix4(this.model.root.matrixWorld);
    this.model.root.getWorldQuaternion(quaternion).multiply(this.holsterTurn);
  }

  /**
   * Brings the bench in front of the player with its top a comfortable drop
   * below the eyes (or at the height the player last carried it to), or sends
   * it away.
   *
   * @param context Frame context.
   */
  summonToggle(context: VrFrameContext): void {
    if (this.isShown) return this.show(false);
    context.rig.copyHeadWorldTo(this.head);
    context.rig.camera.getWorldDirection(this.forward).setY(0);
    if (this.forward.lengthSq() < 1e-6) this.forward.set(0, 0, -1);
    this.forward.normalize();
    const root = this.model.root;
    root.position.copy(this.head).addScaledVector(this.forward, VR_WORKBENCH_SUMMON_DISTANCE);
    const floorY = context.rig.root.position.y;
    const lift = this.grab.getIsLiftChosen() ? this.model.getLift() : vrWorkbenchSummonLift(this.head.y - floorY);
    root.position.y = floorY + this.model.liftSet(lift);
    root.rotation.set(0, Math.atan2(-this.forward.x, -this.forward.z), 0);
    this.show(true);
    this.refresh(context.nowSeconds, true);
  }

  /**
   * Shows or hides the bench.
   *
   * @param isShown Whether it is out.
   */
  private show(isShown: boolean): void {
    this.isShown = isShown;
    this.model.root.visible = isShown;
    if (!isShown) this.grab.cancel();
  }

  /**
   * Feeds the index fingertips of free hands to the buttons.
   *
   * @param hands Both hands.
   */
  private pokeUpdate(hands: readonly VrHand[]): void {
    this.poke.begin();
    for (const hand of hands) {
      if (!hand.pose.isValid() || (hand.owner !== null && hand.owner !== VR_POINTER_OWNER)) continue;
      hand.pose.copyJointTo(VR_HAND_INDEX_TIP, this.tip).applyMatrix4(this.inverse);
      const pressed = this.poke.tip(this.tip, hand.pose.radii[VR_HAND_INDEX_TIP] ?? 0.008);
      if (pressed >= 0) this.buttonPressed(pressed, hand);
    }
    this.poke.end();
    for (let index = 0; index < this.layout.length; index++) this.model.buttonPress(index, this.poke.isHeld(index));
  }

  /**
   * Acts on a poked button.
   *
   * @param index Button index.
   * @param hand Poking hand.
   */
  private buttonPressed(index: number, hand: VrHand): void {
    const role = this.layout[index]?.role;
    if (!role) return;
    vrHapticPulse(hand.slot, VR_HAPTIC_TICK);
    if (role.kind === 'tool') this.toolUse(this.pages.toolAt(role.slot), hand);
    else if (role.kind === 'tab') this.pages.tabPick(role.slot);
    else if (role.kind === 'tabs') this.pages.tabsStep(role.step);
    else this.pages.pageStep(role.step);
    this.refresh(0, true);
  }

  /**
   * Runs a tool and loads it into the toolgun; a toggle only flips (the toolgun
   * keeps its tool, as firing a switch on every trigger pull would be a trap).
   *
   * @param tool Tool on the tile, or null.
   * @param hand Poking hand.
   */
  private toolUse(tool: VrWorkbenchTool | null, hand: VrHand): void {
    if (!tool) return;
    if (!tool.isEnabled()) return this.host.showStatusMessage(`${tool.label} is not available right now`);
    this.host.defer(tool.run);
    if (tool.kind !== 'toggle') this.host.load.set(tool);
    vrHapticPulse(hand.slot, VR_HAPTIC_PRESS);
    this.host.showStatusMessage(`VR: ${tool.label}`);
  }

  /**
   * Redraws the labels that changed, after reading the catalog again when
   * asked: on opening, navigating and the periodic refresh (a fraction of a
   * millisecond), so menu choices checked on the desktop, such as the current
   * mode, light their tiles; never while finishing a page's labels. A new page
   * of long names draws over a few frames within a time budget, so turning it
   * never hitches.
   *
   * @param now Time in seconds.
   * @param isCatalogRead Whether to read the catalog again.
   * @param budgetMs Drawing time allowed now; the rest follows next frame.
   */
  private refresh(now: number, isCatalogRead: boolean, budgetMs = VR_WORKBENCH_DRAW_BUDGET_MS): void {
    this.refreshAt = now + VR_WORKBENCH_REFRESH_SECONDS;
    if (isCatalogRead) this.pages.catalogSet(vrWorkbenchCatalog(this.host));
    const drawn = vrWorkbenchDrawWithin(
      this.layout.length,
      (index) => {
        const button = this.layout[index];
        if (button) this.buttonDraw(index, button.role);
      },
      budgetMs,
    );
    this.isDrawPending = !drawn;
    const loaded = this.host.load.get();
    this.model.display.draw(`${loaded ? `Toolgun: ${loaded.label}` : 'Poke A Tool'}   ·   ${this.pages.describe()}`, {
      background: VR_THEME.displayBackground,
      color: VR_THEME.displayText,
      size: 0.42,
      accent: '#e86a17',
    });
  }

  /**
   * Draws one button for the current page.
   *
   * @param index Button index.
   * @param role Its role.
   */
  private buttonDraw(index: number, role: VrWorkbenchButtonRole): void {
    if (role.kind === 'tool') {
      const tool = this.pages.toolAt(role.slot);
      return this.model.buttonSet(index, tool?.label ?? '', vrWorkbenchToolLook(tool, this.host.load.get()));
    }
    if (role.kind === 'tab') {
      const category = this.pages.tabAt(role.slot);
      const look: VrWorkbenchButtonLook = !category ? 'empty' : category === this.pages.getCategory() ? 'on' : 'idle';
      return this.model.buttonSet(index, category ?? '', look);
    }
    this.model.buttonSet(index, VR_WORKBENCH_ARROWS[`${role.kind}:${role.step}`] ?? '', 'idle');
  }

  /** @inheritdoc */
  dispose(): void {
    this.host.layer.helperRemove(this.model.root);
    this.model.dispose();
  }
}

/**
 * Draws items in order until a time budget runs out (at least one per call).
 *
 * @param count Item count.
 * @param draw Draws one item (cheap when unchanged).
 * @param budgetMs Time allowed in milliseconds.
 * @param clock Millisecond clock.
 * @returns True when every item was drawn.
 */
export function vrWorkbenchDrawWithin(
  count: number,
  draw: (index: number) => void,
  budgetMs: number,
  clock: () => number = () => performance.now(),
): boolean {
  const start = clock();
  for (let index = 0; index < count; index++) {
    draw(index);
    if (index < count - 1 && clock() - start > budgetMs) return false;
  }
  return true;
}

/**
 * Returns how a tool tile looks: lit while its toggle is on, or while it is the
 * tool mode loaded in the toolgun.
 *
 * @param tool Tool, or null for an empty tile.
 * @param loaded Tool loaded in the toolgun, if any.
 * @returns Look.
 */
export function vrWorkbenchToolLook(
  tool: VrWorkbenchTool | null,
  loaded: VrWorkbenchTool | null = null,
): VrWorkbenchButtonLook {
  if (!tool) return 'empty';
  if (tool.isOn?.() || (tool.kind === 'mode' && tool.id === loaded?.id)) return 'on';
  return tool.isEnabled() ? 'idle' : 'disabled';
}
