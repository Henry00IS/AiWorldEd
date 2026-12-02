import * as THREE from 'three';
import type { VrContactPlate } from '@/vr/look/vr_contact_shadows.js';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import type { VrHand } from '@/vr/hands/vr_hand.js';
import { VR_HAND_INDEX_TIP } from '@/vr/hands/vr_hand_joints.js';
import type { VrHandedness } from '@/vr/input/vr_hand_slot.js';
import { VR_HAPTIC_PRESS, VR_HAPTIC_TICK, vrHapticPulse } from '@/vr/input/vr_haptics.js';
import { VrNumpadModel } from '@/vr/numpad/vr_numpad_model.js';
import { VrPanelPlacer, type VrPanelBench } from '@/vr/panel/vr_panel_place.js';
import { VR_POINTER_OWNER } from '@/vr/pointer/vr_pointer_feature.js';
import { vrPointerPanelKeyAt, type VrPointerPanel } from '@/vr/pointer/vr_pointer_panel.js';
import type { VrFeature, VrFrameContext } from '@/vr/vr_feature.js';
import { VR_THEME } from '@/vr/vr_theme.js';
import { VrWorkbenchPoke } from '@/vr/workbench/vr_workbench_poke.js';
import { VrTextEntry, vrTextCommitValue, type VrTextField } from './vr_textpad_field.js';
import {
  VR_TEXTPAD_DEPTH,
  VR_TEXTPAD_DISPLAY_DEPTH,
  VR_TEXTPAD_DISPLAY_Z,
  VR_TEXTPAD_KEY_HEIGHT,
  VR_TEXTPAD_WIDTH,
  vrTextpadButtons,
  vrTextpadKeyLabel,
  type VrTextpadKey,
} from './vr_textpad_layout.js';

/** What the keyboard needs from the session. */
export interface VrTextpadHost {
  /** Helper layer. */
  layer: PlayerHelperLayer;
  /**
   * Returns the bench the keyboard rides on while the bench is out.
   *
   * @returns Its root and visibility, or null without a bench.
   */
  bench: () => VrPanelBench | null;
  /**
   * Returns the hand that pressed the field last (the keyboard opens on the
   * other side).
   *
   * @returns Hand.
   */
  typing?: () => VrHandedness;
  /**
   * Runs editor work right after the headset frame.
   *
   * @param run Work.
   */
  defer: (run: () => void) => void;
}

/**
 * The floating text keyboard for names: a compact QWERTY in the number pad's
 * style, poked with a fingertip or pressed with the laser. It opens on the
 * field's text; Enter writes the trimmed text as one undo step (the original
 * name when left empty, as the desktop's inline rename does), Cancel drops it.
 */
export class VrTextpadFeature implements VrFeature, VrPointerPanel {
  private readonly layout = vrTextpadButtons();
  private readonly model = new VrNumpadModel(this.layout, {
    name: 'VR Text Keyboard',
    width: VR_TEXTPAD_WIDTH,
    depth: VR_TEXTPAD_DEPTH,
    displayZ: VR_TEXTPAD_DISPLAY_Z,
    displayDepth: VR_TEXTPAD_DISPLAY_DEPTH,
  });
  private readonly poke = new VrWorkbenchPoke(this.layout, VR_TEXTPAD_KEY_HEIGHT);
  private readonly entry = new VrTextEntry();
  private readonly placer = new VrPanelPlacer();
  private readonly inverse = new THREE.Matrix4();
  private readonly tip = new THREE.Vector3();
  private readonly head = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private field: VrTextField | null = null;
  private original = '';

  /**
   * Creates the keyboard (hidden until a field opens it).
   *
   * @param host Session host.
   */
  constructor(private readonly host: VrTextpadHost) {
    this.model.root.visible = false;
    host.layer.helperAdd(this.model.root);
  }

  /**
   * Opens the keyboard on a field (or closes it when that field is already
   * open).
   *
   * @param field Field.
   */
  open(field: VrTextField): void {
    if (this.field?.key === field.key) return this.close();
    const text = field.read();
    if (text === null) return;
    this.field = field;
    this.original = text;
    this.entry.reset(text);
    this.placer.request();
  }

  /** Closes the keyboard without writing. */
  close(): void {
    this.field = null;
    this.model.root.visible = false;
  }

  /**
   * Describes the open pad's key tops for contact shadows.
   *
   * @returns Plate, or null while closed.
   */
  contactPlate(): VrContactPlate | null {
    return this.field ? this.model.contactPlate() : null;
  }

  /**
   * Returns the key of the field being typed into.
   *
   * @returns Field key, or null while closed.
   */
  getFieldKey(): string | null {
    return this.field?.key ?? null;
  }

  /**
   * Places the keyboard, takes pokes and redraws it; closes it once its field
   * has nothing to edit or now reads something else (the selection went away or
   * moved to another object), so Enter never renames the wrong object.
   *
   * @param context Frame context.
   */
  update(context: VrFrameContext): void {
    const field = this.field;
    if (!field) return;
    if (field.read() !== this.original) return this.close();
    this.place(context);
    this.model.root.updateMatrixWorld(true);
    this.inverse.copy(this.model.root.matrixWorld).invert();
    this.pokeUpdate(context.hands.both);
    if (this.field) this.draw(this.field);
  }

  /** @inheritdoc */
  rayHit(origin: THREE.Vector3, direction: THREE.Vector3): number | null {
    if (!this.field) return null;
    return (
      vrPointerPanelKeyAt(this.model.root, origin, direction, VR_TEXTPAD_KEY_HEIGHT, this.layout)?.distance ?? null
    );
  }

  /** @inheritdoc */
  rayPress(origin: THREE.Vector3, direction: THREE.Vector3, hand: VrHand): void {
    if (!this.field) return;
    const hit = vrPointerPanelKeyAt(this.model.root, origin, direction, VR_TEXTPAD_KEY_HEIGHT, this.layout);
    const key = hit ? this.layout[hit.index]?.key : undefined;
    if (key) this.keyPressed(key, hand);
  }

  /**
   * Presses a key by its place in the layout (tests and the simulator harness).
   *
   * @param index Key index.
   * @param hand Pressing hand.
   */
  keyPressedAt(index: number, hand: VrHand): void {
    const key = this.layout[index]?.key;
    if (key) this.keyPressed(key, hand);
  }

  /**
   * Places the keyboard when it opens, then carries it with the bench.
   *
   * @param context Frame context.
   */
  private place(context: VrFrameContext): void {
    this.model.root.visible = true;
    context.rig.copyHeadWorldTo(this.head);
    context.rig.camera.getWorldDirection(this.forward).setY(0);
    if (this.forward.lengthSq() < 1e-6) this.forward.set(0, 0, -1);
    this.forward.normalize();
    this.placer.update(this.model.root, this.head, this.forward, this.host.bench(), this.host.typing?.() ?? 'right');
  }

  /**
   * Feeds the index fingertips of free hands to the keys.
   *
   * @param hands Both hands.
   */
  private pokeUpdate(hands: readonly VrHand[]): void {
    this.poke.begin();
    for (const hand of hands) {
      if (!hand.pose.isValid() || (hand.owner !== null && hand.owner !== VR_POINTER_OWNER)) continue;
      hand.pose.copyJointTo(VR_HAND_INDEX_TIP, this.tip).applyMatrix4(this.inverse);
      const pressed = this.poke.tip(this.tip, hand.pose.radii[VR_HAND_INDEX_TIP] ?? 0.008);
      if (pressed >= 0) this.keyPressedAt(pressed, hand);
    }
    this.poke.end();
    for (let index = 0; index < this.layout.length; index++) this.model.keyPress(index, this.poke.isHeld(index));
  }

  /**
   * Acts on a pressed key.
   *
   * @param key Key.
   * @param hand Pressing hand.
   */
  private keyPressed(key: VrTextpadKey, hand: VrHand): void {
    const field = this.field;
    if (!field) return;
    vrHapticPulse(hand.slot, key.kind === 'enter' ? VR_HAPTIC_PRESS : VR_HAPTIC_TICK);
    if (key.kind === 'char') this.entry.type(key.char);
    else if (key.kind === 'back') this.entry.backspace();
    else if (key.kind === 'clear') this.entry.clear();
    else if (key.kind === 'shift') this.entry.shiftToggle();
    else if (key.kind === 'cancel') this.close();
    else this.enter(field);
  }

  /**
   * Writes the typed text (one undo step) and closes.
   *
   * @param field Field.
   */
  private enter(field: VrTextField): void {
    const text = vrTextCommitValue(this.entry.getText(), this.original);
    this.host.defer(() => field.commit(text));
    this.close();
  }

  /**
   * Draws the display and the keys (labels repaint only when they change).
   *
   * @param field Field.
   */
  private draw(field: VrTextField): void {
    this.model.display.draw(`${field.title}:  ${this.entry.getText()}▍`, {
      background: VR_THEME.displayBackground,
      color: VR_THEME.displayWorking,
      size: 0.5,
      accent: '#e86a17',
    });
    const isShift = this.entry.getIsShift();
    this.layout.forEach((button, index) => {
      const isLit = button.key.kind === 'enter' || (button.key.kind === 'shift' && isShift);
      this.model.keySet(index, vrTextpadKeyLabel(button.key, isShift), isLit ? 'on' : 'idle');
    });
  }

  /** @inheritdoc */
  dispose(): void {
    this.host.layer.helperRemove(this.model.root);
    this.model.dispose();
  }
}
