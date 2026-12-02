import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { VrLabelCanvas } from '@/vr/ui/vr_label_canvas.js';
import { VR_THEME } from '@/vr/vr_theme.js';
import { VR_WORKBENCH_KEY_STYLES, type VrWorkbenchButtonLook } from '@/vr/workbench/vr_workbench_model.js';
import {
  VR_NUMPAD_DEPTH,
  VR_NUMPAD_DISPLAY_DEPTH,
  VR_NUMPAD_DISPLAY_Z,
  VR_NUMPAD_KEY_HEIGHT,
  VR_NUMPAD_WIDTH,
  type VrNumpadButton,
} from './vr_numpad_layout.js';

/** Label pixels per meter of key width (as sharp as the bench tiles). */
const VR_NUMPAD_LABEL_PIXELS_PER_METER = 2400;

/** How far a held key sinks (meters). */
const VR_NUMPAD_PRESS_TRAVEL = 0.005;

/** Key colors by look (the bench's). */
const VR_NUMPAD_KEY_COLORS: Record<VrWorkbenchButtonLook, number> = {
  idle: 0x1d2533,
  on: VR_THEME.accent,
  disabled: 0x141922,
  empty: 0x10141b,
};

/** One drawn key. */
interface VrNumpadKeyMesh {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  label: VrLabelCanvas;
}

/**
 * The number pad: a slate plate with the bench's keys and a display strip along
 * the far edge. Keys face +Y; the feature tilts the plate toward the player.
 */
export class VrNumpadModel {
  readonly root = new THREE.Group();
  readonly display = new VrLabelCanvas(1024, Math.round((1024 * VR_NUMPAD_DISPLAY_DEPTH) / (VR_NUMPAD_WIDTH - 0.03)));
  private readonly keys: VrNumpadKeyMesh[] = [];
  private readonly disposables: { dispose(): void }[] = [this.display];

  /**
   * Builds the pad.
   *
   * @param layout Keys.
   */
  constructor(layout: readonly VrNumpadButton[]) {
    this.root.name = 'VR Number Pad';
    this.plateBuild();
    this.displayBuild();
    layout.forEach((button) => this.keyBuild(button));
    this.root.traverse((child) => {
      child.raycast = () => undefined;
    });
  }

  /**
   * Sets a key's caption and look.
   *
   * @param index Key index.
   * @param text Caption.
   * @param look Look.
   */
  keySet(index: number, text: string, look: VrWorkbenchButtonLook): void {
    const key = this.keys[index];
    if (!key) return;
    key.material.color.setHex(VR_NUMPAD_KEY_COLORS[look]);
    key.label.draw(text, VR_WORKBENCH_KEY_STYLES[look]);
  }

  /**
   * Sinks a held key.
   *
   * @param index Key index.
   * @param isHeld Whether it is held.
   */
  keyPress(index: number, isHeld: boolean): void {
    const key = this.keys[index];
    if (key) key.mesh.position.y = VR_NUMPAD_KEY_HEIGHT / 2 - (isHeld ? VR_NUMPAD_PRESS_TRAVEL : 0);
  }

  /** Builds the plate under the keys, with an accent lip along the near edge. */
  private plateBuild(): void {
    const plate = this.material(VR_THEME.benchTop, 0.78);
    const slab = new THREE.Mesh(
      this.keep(new RoundedBoxGeometry(VR_NUMPAD_WIDTH, 0.016, VR_NUMPAD_DEPTH, 3, 0.008)),
      plate,
    );
    slab.position.y = -0.008;
    const lip = new THREE.Mesh(
      this.keep(new THREE.BoxGeometry(VR_NUMPAD_WIDTH - 0.02, 0.008, 0.005)),
      this.material(VR_THEME.benchTrim, 0.4),
    );
    lip.position.set(0, -0.008, VR_NUMPAD_DEPTH / 2 + 0.002);
    this.root.add(slab, lip);
  }

  /** Builds the display strip. */
  private displayBuild(): void {
    const material = new THREE.MeshBasicMaterial({ map: this.display.texture });
    this.disposables.push(material);
    const panel = new THREE.Mesh(
      this.keep(new THREE.PlaneGeometry(VR_NUMPAD_WIDTH - 0.03, VR_NUMPAD_DISPLAY_DEPTH)),
      material,
    );
    panel.rotation.x = -Math.PI / 2;
    panel.position.set(0, 0.001, VR_NUMPAD_DISPLAY_Z);
    this.root.add(panel);
  }

  /**
   * Builds one key with its label on top.
   *
   * @param button Layout.
   */
  private keyBuild(button: VrNumpadButton): void {
    const material = this.material(VR_NUMPAD_KEY_COLORS.idle, 0.55);
    const mesh = new THREE.Mesh(
      this.keep(new THREE.BoxGeometry(button.width - 0.004, VR_NUMPAD_KEY_HEIGHT, button.depth - 0.004)),
      material,
    );
    mesh.position.set(button.x, VR_NUMPAD_KEY_HEIGHT / 2, button.z);
    const pixels = Math.round(button.width * VR_NUMPAD_LABEL_PIXELS_PER_METER);
    const label = new VrLabelCanvas(pixels, Math.round((pixels * button.depth) / button.width));
    const labelMaterial = new THREE.MeshBasicMaterial({ map: label.texture, transparent: true });
    this.disposables.push(label, labelMaterial);
    const face = new THREE.Mesh(
      this.keep(new THREE.PlaneGeometry(button.width - 0.006, button.depth - 0.006)),
      labelMaterial,
    );
    face.rotation.x = -Math.PI / 2;
    face.position.y = VR_NUMPAD_KEY_HEIGHT / 2 + 0.0006;
    mesh.add(face);
    this.root.add(mesh);
    this.keys.push({ mesh, material, label });
  }

  /**
   * Creates a material kept for disposal.
   *
   * @param color Color.
   * @param roughness Roughness.
   * @returns Material.
   */
  private material(color: number, roughness: number): THREE.MeshStandardMaterial {
    const material = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.1 });
    this.disposables.push(material);
    return material;
  }

  /**
   * Keeps a geometry for disposal.
   *
   * @param geometry Geometry.
   * @returns The geometry.
   */
  private keep<T extends THREE.BufferGeometry>(geometry: T): T {
    this.disposables.push(geometry);
    return geometry;
  }

  /** Frees every geometry, material and label. */
  dispose(): void {
    this.root.removeFromParent();
    this.disposables.forEach((item) => item.dispose());
  }
}
