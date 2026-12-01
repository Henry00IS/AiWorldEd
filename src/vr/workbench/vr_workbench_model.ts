import * as THREE from 'three';
import { VrLabelCanvas } from '@/vr/ui/vr_label_canvas.js';
import { VR_THEME } from '@/vr/vr_theme.js';
import {
  VR_WORKBENCH_BUTTON_HEIGHT,
  VR_WORKBENCH_DEPTH,
  VR_WORKBENCH_TOP_HEIGHT,
  VR_WORKBENCH_TOP_THICKNESS,
  VR_WORKBENCH_WIDTH,
  type VrWorkbenchButton,
} from './vr_workbench_layout.js';

/** How far a pressed button sinks (meters). */
const VR_WORKBENCH_PRESS_TRAVEL = 0.005;

/** Side handle offset beyond the bench ends. */
export const VR_WORKBENCH_HANDLE_OFFSET = 0.05;

/** Where the toolgun's grip rests, in bench space (on the player's right). */
export const VR_WORKBENCH_HOLSTER = new THREE.Vector3(
  VR_WORKBENCH_WIDTH / 2 - 0.2,
  VR_WORKBENCH_TOP_HEIGHT + 0.045,
  -0.19,
);

/** The resting toolgun points to the player's right, along the bench. */
export const VR_WORKBENCH_HOLSTER_YAW = -Math.PI / 2;

/** Lowest lift: the top at 0.60 m, for a seated player. */
export const VR_WORKBENCH_LIFT_MIN = 0.6 - VR_WORKBENCH_TOP_HEIGHT;

/** Highest lift: the top at 1.10 m. */
export const VR_WORKBENCH_LIFT_MAX = 1.1 - VR_WORKBENCH_TOP_HEIGHT;

/**
 * How far below the eyes the top goes when summoned: forearms rest low, about
 * at the hips.
 */
export const VR_WORKBENCH_EYE_DROP = 0.7;

/**
 * Returns the lift that puts the top a comfortable distance below the eyes.
 *
 * @param eyeHeight Eye height above the floor.
 * @returns Clamped lift.
 */
export function vrWorkbenchSummonLift(eyeHeight: number): number {
  const lift = eyeHeight - VR_WORKBENCH_EYE_DROP - VR_WORKBENCH_TOP_HEIGHT;
  return THREE.MathUtils.clamp(lift, VR_WORKBENCH_LIFT_MIN, VR_WORKBENCH_LIFT_MAX);
}

/** Button looks. */
export type VrWorkbenchButtonLook = 'idle' | 'on' | 'disabled' | 'empty';

/** One drawn button: its box, label and material. */
interface VrWorkbenchButtonMesh {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  label: VrLabelCanvas;
  restY: number;
}

/**
 * The workbench: a waist-high table with side handles, a back display, poke
 * buttons with text labels and a cradle for the toolgun. Labels redraw only
 * when their text changes.
 */
export class VrWorkbenchModel {
  readonly root = new THREE.Group();
  readonly legs = new THREE.Group();
  private lift = 0;
  readonly display = new VrLabelCanvas(1024, 96);
  private readonly buttons: VrWorkbenchButtonMesh[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly colors: Record<VrWorkbenchButtonLook, THREE.Color> = {
    idle: new THREE.Color(0x2a3344),
    on: new THREE.Color(VR_THEME.accent),
    disabled: new THREE.Color(0x161b24),
    empty: new THREE.Color(0x10141b),
  };

  /**
   * Builds the bench.
   *
   * @param layout Buttons on the top.
   */
  constructor(layout: readonly VrWorkbenchButton[]) {
    this.root.name = 'VR Workbench';
    this.tableBuild();
    this.displayBuild();
    layout.forEach((button) => this.buttonBuild(button));
    this.root.traverse((child) => {
      child.raycast = () => undefined;
    });
  }

  /**
   * Raises or lowers the top above the bench's floor point; the legs stretch so
   * they still stand on the floor. The caller moves the root by the same lift.
   *
   * @param lift Meters above the standard height (clamped to the allowed
   *   range).
   * @returns The clamped lift.
   */
  liftSet(lift: number): number {
    this.lift = THREE.MathUtils.clamp(lift, VR_WORKBENCH_LIFT_MIN, VR_WORKBENCH_LIFT_MAX);
    const legHeight = VR_WORKBENCH_TOP_HEIGHT - VR_WORKBENCH_TOP_THICKNESS;
    this.legs.position.y = -this.lift;
    this.legs.scale.y = (legHeight + this.lift) / legHeight;
    return this.lift;
  }

  /**
   * Returns how far the top sits above the standard height.
   *
   * @returns Lift in meters.
   */
  getLift(): number {
    return this.lift;
  }

  /** Builds the top, trim, legs, handles and the toolgun cradle. */
  private tableBuild(): void {
    const top = this.material(VR_THEME.benchTop, 0.6);
    const frame = this.material(VR_THEME.benchFrame, 0.5);
    const trim = this.material(VR_THEME.benchTrim, 0.35);
    const topY = VR_WORKBENCH_TOP_HEIGHT - VR_WORKBENCH_TOP_THICKNESS / 2;
    this.box(VR_WORKBENCH_WIDTH, VR_WORKBENCH_TOP_THICKNESS, VR_WORKBENCH_DEPTH, new THREE.Vector3(0, topY, 0), top);
    this.box(VR_WORKBENCH_WIDTH + 0.01, 0.012, 0.012, new THREE.Vector3(0, topY + 0.016, VR_WORKBENCH_DEPTH / 2), trim);
    const legY = (VR_WORKBENCH_TOP_HEIGHT - VR_WORKBENCH_TOP_THICKNESS) / 2;
    [-1, 1].forEach((sx) =>
      [-1, 1].forEach((sz) => {
        const at = new THREE.Vector3((sx * VR_WORKBENCH_WIDTH) / 2.2, legY, (sz * VR_WORKBENCH_DEPTH) / 2.4);
        this.box(0.04, legY * 2, 0.04, at, frame, this.legs);
      }),
    );
    this.root.add(this.legs);
    [-1, 1].forEach((side) => this.handleBuild(side, frame, trim));
    this.box(
      0.2,
      0.02,
      0.09,
      VR_WORKBENCH_HOLSTER.clone()
        .setY(VR_WORKBENCH_TOP_HEIGHT + 0.01)
        .setX(VR_WORKBENCH_HOLSTER.x + 0.08),
      frame,
    );
  }

  /**
   * Builds one side handle.
   *
   * @param side -1 left, 1 right.
   * @param frame Frame material.
   * @param trim Trim material.
   */
  private handleBuild(side: number, frame: THREE.Material, trim: THREE.Material): void {
    const x = side * (VR_WORKBENCH_WIDTH / 2 + VR_WORKBENCH_HANDLE_OFFSET);
    const geometry = this.keep(new THREE.CylinderGeometry(0.016, 0.016, 0.26, 12).rotateX(Math.PI / 2));
    const bar = new THREE.Mesh(geometry, trim);
    bar.position.set(x, VR_WORKBENCH_TOP_HEIGHT - 0.02, 0);
    this.root.add(bar);
    [-0.1, 0.1].forEach((z) =>
      this.box(
        VR_WORKBENCH_HANDLE_OFFSET,
        0.02,
        0.02,
        new THREE.Vector3(x - (side * VR_WORKBENCH_HANDLE_OFFSET) / 2, VR_WORKBENCH_TOP_HEIGHT - 0.02, z),
        frame,
      ),
    );
  }

  /** Builds the tilted display along the back edge. */
  private displayBuild(): void {
    const material = new THREE.MeshBasicMaterial({ map: this.display.texture });
    this.materials.push(material);
    const panel = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(0.62, 0.058)), material);
    panel.position.set(0.17, VR_WORKBENCH_TOP_HEIGHT + 0.045, -VR_WORKBENCH_DEPTH / 2 + 0.05);
    panel.rotation.x = -0.35;
    this.root.add(panel);
  }

  /**
   * Builds one poke button with its label on top.
   *
   * @param button Layout.
   */
  private buttonBuild(button: VrWorkbenchButton): void {
    const material = this.material(0x2a3344, 0.5);
    const restY = VR_WORKBENCH_TOP_HEIGHT + VR_WORKBENCH_BUTTON_HEIGHT / 2;
    const mesh = this.box(
      button.width - 0.004,
      VR_WORKBENCH_BUTTON_HEIGHT,
      button.depth - 0.004,
      new THREE.Vector3(button.x, restY, button.z),
      material,
    );
    const label = new VrLabelCanvas(256, Math.round((256 * button.depth) / button.width));
    const labelMaterial = new THREE.MeshBasicMaterial({ map: label.texture, transparent: true });
    this.materials.push(labelMaterial);
    const plane = new THREE.Mesh(
      this.keep(new THREE.PlaneGeometry(button.width - 0.014, button.depth - 0.014)),
      labelMaterial,
    );
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = VR_WORKBENCH_BUTTON_HEIGHT / 2 + 0.0006;
    mesh.add(plane);
    this.buttons.push({ mesh, material, label, restY });
  }

  /**
   * Sets a button's label and look.
   *
   * @param index Button index.
   * @param text Label text.
   * @param look Look.
   */
  buttonSet(index: number, text: string, look: VrWorkbenchButtonLook): void {
    const button = this.buttons[index];
    if (!button) return;
    button.material.color.copy(this.colors[look]);
    button.label.draw(text, {
      background: look === 'on' ? '#3a1d08' : VR_THEME.displayBackground,
      color: look === 'disabled' || look === 'empty' ? VR_THEME.displayMuted : '#e8edf5',
      size: 0.34,
      accent: look === 'on' ? '#e86a17' : null,
    });
  }

  /**
   * Sinks a held button.
   *
   * @param index Button index.
   * @param isHeld Whether it is held.
   */
  buttonPress(index: number, isHeld: boolean): void {
    const button = this.buttons[index];
    if (button) button.mesh.position.y = button.restY - (isHeld ? VR_WORKBENCH_PRESS_TRAVEL : 0);
  }

  /**
   * Builds a box mesh.
   *
   * @param width Width.
   * @param height Height.
   * @param depth Depth.
   * @param position Center.
   * @param material Material.
   * @param parent Group the box goes into.
   * @returns Mesh.
   */
  private box(
    width: number,
    height: number,
    depth: number,
    position: THREE.Vector3,
    material: THREE.Material,
    parent: THREE.Object3D = this.root,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(this.keep(new THREE.BoxGeometry(width, height, depth)), material);
    mesh.position.copy(position);
    parent.add(mesh);
    return mesh;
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
    this.materials.push(material);
    return material;
  }

  /**
   * Keeps a geometry for disposal.
   *
   * @param geometry Geometry.
   * @returns The geometry.
   */
  private keep<T extends THREE.BufferGeometry>(geometry: T): T {
    this.geometries.push(geometry);
    return geometry;
  }

  /** Frees every geometry, material and label. */
  dispose(): void {
    this.root.removeFromParent();
    this.geometries.forEach((geometry) => geometry.dispose());
    this.materials.forEach((material) => material.dispose());
    this.buttons.forEach((button) => button.label.dispose());
    this.display.dispose();
  }
}
