import * as THREE from 'three';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import type { VrHand } from '@/vr/hands/vr_hand.js';
import { VR_HAND_INDEX_TIP } from '@/vr/hands/vr_hand_joints.js';
import { VR_HAPTIC_PRESS, VR_HAPTIC_TICK, vrHapticPulse } from '@/vr/input/vr_haptics.js';
import { VR_POINTER_OWNER } from '@/vr/pointer/vr_pointer_feature.js';
import { vrPointerPanelKeyAt, type VrPointerPanel } from '@/vr/pointer/vr_pointer_panel.js';
import type { VrFeature, VrFrameContext } from '@/vr/vr_feature.js';
import { VR_THEME } from '@/vr/vr_theme.js';
import { VrWorkbenchPoke } from '@/vr/workbench/vr_workbench_poke.js';
import { VrNumpadEntry, vrNumpadClamp, vrNumpadFormat, vrNumpadNudge, type VrNumpadField } from './vr_numpad_field.js';
import { VR_NUMPAD_KEY_HEIGHT, vrNumpadButtons, vrNumpadKeyLabel, type VrNumpadKey } from './vr_numpad_layout.js';
import { VrNumpadModel } from './vr_numpad_model.js';

/** Where the pad rides on the bench: beside its right handle, tilted to you. */
const VR_NUMPAD_ON_BENCH = new THREE.Vector3(0.8, 0.95, 0.12);
const VR_NUMPAD_ON_BENCH_TURN = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.65, -0.55, 0, 'YXZ'));

/** Without the bench: this far ahead of the eyes and this far below them. */
const VR_NUMPAD_AHEAD = 0.42;
const VR_NUMPAD_BELOW_EYES = 0.38;

/** Tilt of the pad toward the eyes when it floats on its own (radians). */
const VR_NUMPAD_TILT = 0.75;

/** What the pad needs from the session. */
export interface VrNumpadHost {
  /** Helper layer. */
  layer: PlayerHelperLayer;
  /**
   * Returns the bench the pad rides on while the bench is out.
   *
   * @returns Its root and visibility, or null without a bench.
   */
  bench: () => { root: THREE.Object3D; isVisible(): boolean } | null;
  /**
   * Runs editor work right after the headset frame.
   *
   * @param run Work.
   */
  defer: (run: () => void) => void;
}

/**
 * The floating number pad for typing a value into a field: digits, point, sign,
 * backspace, Enter and Cancel, and nudges by the field's grid step. Poke its
 * keys like the bench's, or press them with the laser. Enter writes the typed
 * value as one undo step; each nudge writes one step too.
 */
export class VrNumpadFeature implements VrFeature, VrPointerPanel {
  private readonly layout = vrNumpadButtons();
  private readonly model = new VrNumpadModel(this.layout);
  private readonly poke = new VrWorkbenchPoke(this.layout, VR_NUMPAD_KEY_HEIGHT);
  private readonly entry = new VrNumpadEntry();
  private readonly inverse = new THREE.Matrix4();
  private readonly tip = new THREE.Vector3();
  private readonly head = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private field: VrNumpadField | null = null;
  private isPlacePending = false;

  /**
   * Creates the pad (hidden until a field opens it).
   *
   * @param host Session host.
   */
  constructor(private readonly host: VrNumpadHost) {
    this.model.root.visible = false;
    host.layer.helperAdd(this.model.root);
  }

  /**
   * Opens the pad on a field (or closes it when that field is already open).
   *
   * @param field Field.
   */
  open(field: VrNumpadField): void {
    if (this.field?.key === field.key) return this.close();
    this.field = field;
    this.entry.reset();
    this.isPlacePending = true;
  }

  /** Closes the pad without writing. */
  close(): void {
    this.field = null;
    this.entry.reset();
    this.model.root.visible = false;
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
   * Places the pad, takes pokes and redraws it; closes it once its field has
   * nothing to show (the selection or the modifier went away).
   *
   * @param context Frame context.
   */
  update(context: VrFrameContext): void {
    const field = this.field;
    if (!field) return;
    if (field.read() === null) return this.close();
    this.place(context);
    this.model.root.updateMatrixWorld(true);
    this.inverse.copy(this.model.root.matrixWorld).invert();
    this.pokeUpdate(context.hands.both);
    if (this.field) this.draw(this.field);
  }

  /** @inheritdoc */
  rayHit(origin: THREE.Vector3, direction: THREE.Vector3): number | null {
    if (!this.field) return null;
    return vrPointerPanelKeyAt(this.model.root, origin, direction, VR_NUMPAD_KEY_HEIGHT, this.layout)?.distance ?? null;
  }

  /** @inheritdoc */
  rayPress(origin: THREE.Vector3, direction: THREE.Vector3, hand: VrHand): void {
    if (!this.field) return;
    const hit = vrPointerPanelKeyAt(this.model.root, origin, direction, VR_NUMPAD_KEY_HEIGHT, this.layout);
    const key = hit ? this.layout[hit.index]?.key : undefined;
    if (key) this.keyPressed(key, hand);
  }

  /**
   * Puts the pad beside the bench while the bench is out (following it), or
   * once in front of the player when it opens without the bench.
   *
   * @param context Frame context.
   */
  private place(context: VrFrameContext): void {
    const root = this.model.root;
    const bench = this.host.bench();
    root.visible = true;
    if (bench?.isVisible()) {
      bench.root.updateMatrixWorld(true);
      root.position.copy(VR_NUMPAD_ON_BENCH).applyMatrix4(bench.root.matrixWorld);
      bench.root.getWorldQuaternion(root.quaternion).multiply(VR_NUMPAD_ON_BENCH_TURN);
      return;
    }
    if (!this.isPlacePending) return;
    this.isPlacePending = false;
    this.placeAhead(context);
  }

  /**
   * Floats the pad ahead of the player at a low, relaxed height.
   *
   * @param context Frame context.
   */
  private placeAhead(context: VrFrameContext): void {
    context.rig.copyHeadWorldTo(this.head);
    context.rig.camera.getWorldDirection(this.forward).setY(0);
    if (this.forward.lengthSq() < 1e-6) this.forward.set(0, 0, -1);
    this.forward.normalize();
    const root = this.model.root;
    root.position.copy(this.head).addScaledVector(this.forward, VR_NUMPAD_AHEAD);
    root.position.y -= VR_NUMPAD_BELOW_EYES;
    root.rotation.set(VR_NUMPAD_TILT, Math.atan2(-this.forward.x, -this.forward.z), 0, 'YXZ');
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
      const key = pressed >= 0 ? this.layout[pressed]?.key : undefined;
      if (key) this.keyPressed(key, hand);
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
  private keyPressed(key: VrNumpadKey, hand: VrHand): void {
    const field = this.field;
    if (!field) return;
    vrHapticPulse(hand.slot, key.kind === 'enter' || key.kind === 'nudge' ? VR_HAPTIC_PRESS : VR_HAPTIC_TICK);
    if (key.kind === 'char') this.entry.type(key.char);
    else if (key.kind === 'back') this.entry.backspace();
    else if (key.kind === 'cancel') this.close();
    else if (key.kind === 'enter') this.enter(field);
    else this.nudge(field, key.direction);
  }

  /**
   * Writes the typed value (when anything valid was typed) and closes.
   *
   * @param field Field.
   */
  private enter(field: VrNumpadField): void {
    const typed = this.entry.value();
    if (typed !== null) {
      const value = vrNumpadClamp(field, typed);
      this.host.defer(() => field.commit(value));
    }
    this.close();
  }

  /**
   * Writes the value one grid step up or down (one undo step), from what was
   * typed or else the field's value; the pad stays open.
   *
   * @param field Field.
   * @param direction -1 or 1.
   */
  private nudge(field: VrNumpadField, direction: number): void {
    const base = this.entry.value() ?? field.read();
    if (base === null) return;
    const value = vrNumpadClamp(field, vrNumpadNudge(base, field.step(), direction));
    this.entry.reset();
    this.host.defer(() => field.commit(value));
  }

  /**
   * Draws the display and the keys (labels repaint only when they change).
   *
   * @param field Field.
   */
  private draw(field: VrNumpadField): void {
    const unit = field.unit ?? '';
    const typed = this.entry.getIsTyped();
    const text = `${field.title}:  ${this.entry.display(field.read())}${typed ? '▍' : unit}`;
    this.model.display.draw(text, {
      background: VR_THEME.displayBackground,
      color: typed ? VR_THEME.displayWorking : VR_THEME.displayText,
      size: 0.5,
      accent: '#e86a17',
    });
    const step = `${vrNumpadFormat(field.step())}${unit}`;
    this.layout.forEach((button, index) =>
      this.model.keySet(index, vrNumpadKeyLabel(button.key, step), button.key.kind === 'enter' ? 'on' : 'idle'),
    );
  }

  /** @inheritdoc */
  dispose(): void {
    this.host.layer.helperRemove(this.model.root);
    this.model.dispose();
  }
}
