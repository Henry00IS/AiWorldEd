import * as THREE from 'three';
import type { VrContactPlate } from '@/vr/look/vr_contact_shadows.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { VrLabelCanvas } from '@/vr/ui/vr_label_canvas.js';
import { VR_THEME } from '@/vr/vr_theme.js';
import { VR_WORKBENCH_KEY_STYLES, type VrWorkbenchButtonLook } from '@/vr/workbench/vr_workbench_model.js';
import type { VrPointerPanelRect } from '@/vr/pointer/vr_pointer_panel.js';
import {
  VR_NUMPAD_DEPTH,
  VR_NUMPAD_DISPLAY_DEPTH,
  VR_NUMPAD_DISPLAY_Z,
  VR_NUMPAD_KEY_HEIGHT,
  VR_NUMPAD_WIDTH,
} from './vr_numpad_layout.js';

/** A floating pad's plate and display strip (meters, keys face +Y). */
export interface VrPadSize {
  /** Object name. */
  name: string;
  /** Plate width. */
  width: number;
  /** Plate depth. */
  depth: number;
  /** Display strip center Z. */
  displayZ: number;
  /** Display strip depth. */
  displayDepth: number;
}

/** The number pad's size. */
export const VR_NUMPAD_SIZE: VrPadSize = {
  name: 'VR Number Pad',
  width: VR_NUMPAD_WIDTH,
  depth: VR_NUMPAD_DEPTH,
  displayZ: VR_NUMPAD_DISPLAY_Z,
  displayDepth: VR_NUMPAD_DISPLAY_DEPTH,
};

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
 * A floating pad (the number pad, the text keyboard): a slate plate with the
 * bench's keys and a display strip along the far edge. Keys face +Y; the
 * feature turns the plate toward the player.
 */
export class VrNumpadModel {
  readonly root = new THREE.Group();
  readonly display: VrLabelCanvas;
  private readonly keys: VrNumpadKeyMesh[] = [];
  private readonly disposables: { dispose(): void }[] = [];

  /**
   * Builds the pad.
   *
   * @param layout Keys.
   * @param size Plate and display size.
   */
  constructor(
    layout: readonly VrPointerPanelRect[],
    private readonly size: VrPadSize = VR_NUMPAD_SIZE,
  ) {
    this.display = new VrLabelCanvas(1024, Math.round((1024 * size.displayDepth) / (size.width - 0.03)));
    this.disposables.push(this.display);
    this.root.name = size.name;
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
      this.keep(new RoundedBoxGeometry(this.size.width, 0.016, this.size.depth, 3, 0.008)),
      plate,
    );
    slab.position.y = -0.008;
    const lip = new THREE.Mesh(
      this.keep(new THREE.BoxGeometry(this.size.width - 0.02, 0.008, 0.005)),
      this.material(VR_THEME.benchTrim, 0.4),
    );
    lip.position.set(0, -0.008, this.size.depth / 2 + 0.002);
    this.root.add(slab, lip);
  }

  /** Builds the display strip. */
  private displayBuild(): void {
    const material = new THREE.MeshBasicMaterial({ map: this.display.texture });
    this.disposables.push(material);
    const panel = new THREE.Mesh(
      this.keep(new THREE.PlaneGeometry(this.size.width - 0.03, this.size.displayDepth)),
      material,
    );
    panel.rotation.x = -Math.PI / 2;
    panel.position.set(0, 0.001, this.size.displayZ);
    this.root.add(panel);
  }

  /**
   * Builds one key with its label on top.
   *
   * @param button Layout.
   */
  private keyBuild(button: VrPointerPanelRect): void {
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

  /**
   * Describes the pad's key tops for contact shadows.
   *
   * @returns Plate.
   */
  contactPlate(): VrContactPlate {
    return { root: this.root, width: this.size.width, depth: this.size.depth, top: VR_NUMPAD_KEY_HEIGHT };
  }

  /** Frees every geometry, material and label. */
  dispose(): void {
    this.root.removeFromParent();
    this.disposables.forEach((item) => item.dispose());
  }
}
