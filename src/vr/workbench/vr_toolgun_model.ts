import * as THREE from 'three';
import { VR_LOOK_HARD, vrLookShade } from '@/vr/look/vr_look_shade.js';
import { VrLabelCanvas } from '@/vr/ui/vr_label_canvas.js';
import { VR_THEME } from '@/vr/vr_theme.js';
import { vrToolgunGeometryBuild } from './vr_toolgun_geometry.js';

/**
 * Characters drawn once when the gun is built, so the first tool name shown in
 * the headset does not pay for rasterizing the glyphs (several ms).
 */
const VR_TOOLGUN_GLYPH_WARM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ 0123456789 :&/()+-.,';

/** Display scroll speed (texture widths per second). */
const VR_TOOLGUN_SCROLL_SPEED = 0.07;

/** Visible screen size on the back of the gun (meters). */
const VR_TOOLGUN_SCREEN_WIDTH = 0.042;

/** Visible screen height (meters). */
const VR_TOOLGUN_SCREEN_HEIGHT = 0.022;

/** What the display reads while the editor works on a fired tool. */
const VR_TOOLGUN_WORKING_TEXT = 'WORKING...';

/** Glow pulses per second while the editor works. */
const VR_TOOLGUN_WORKING_PULSE_HZ = 2.5;

/** How long the muzzle flash shows (seconds). */
const VR_TOOLGUN_FLASH_SECONDS = 0.07;

/**
 * The toolgun: a Garry's Mod style tool pistol (bevelled receiver, raked grip,
 * ringed barrel, trigger and guard, glowing emitter) with the loaded tool's
 * name scrolling across a display on its back. Three merged meshes plus the
 * screen and the flash. Its origin is the grip (held in the palm, aiming down
 * -Z).
 */
export class VrToolgunModel {
  readonly root = new THREE.Group();
  readonly muzzle = new THREE.Object3D();
  private readonly display = new VrLabelCanvas(1024, 128);
  private readonly flash: THREE.Mesh;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly glowMaterial: THREE.MeshBasicMaterial;
  private readonly glowColor = new THREE.Color(VR_THEME.laser);
  private readonly workingColor = new THREE.Color(VR_THEME.accent);
  private flashUntil = 0;
  private name = '';
  private isWorking = false;

  /** Builds the gun. */
  constructor() {
    this.root.name = 'VR Toolgun';
    const shape = vrToolgunGeometryBuild();
    this.part(shape.body, this.material(0x3a4456, 0.42, 0.3), 0, 0, 0);
    this.part(shape.trim, this.material(VR_THEME.accent, 0.35, 0.2), 0, 0, 0);
    this.glowMaterial = new THREE.MeshBasicMaterial({ color: VR_THEME.laser, toneMapped: false });
    this.materials.push(this.glowMaterial);
    this.part(shape.glow, this.glowMaterial, 0, 0, 0);
    this.displayBuild();
    this.muzzle.position.set(0, 0.046, -0.215);
    this.root.add(this.muzzle);
    const flashMaterial = new THREE.MeshBasicMaterial({ color: VR_THEME.laser, transparent: true, opacity: 0.9 });
    this.materials.push(flashMaterial);
    this.flash = this.part(new THREE.SphereGeometry(0.022, 10, 8), flashMaterial, 0, 0.046, -0.22);
    this.flash.visible = false;
    this.root.traverse((child) => {
      child.raycast = () => undefined;
    });
  }

  /**
   * Builds the screen on the back of the gun: a dark bezel and, set into it, a
   * strip that shows part of the scrolling name texture at its true aspect.
   */
  private displayBuild(): void {
    const texture = this.display.texture;
    texture.wrapS = THREE.RepeatWrapping;
    texture.repeat.set((VR_TOOLGUN_SCREEN_WIDTH / VR_TOOLGUN_SCREEN_HEIGHT) * (128 / 1024), 1);
    const screen = new THREE.Group();
    screen.position.set(0, 0.05, 0.074);
    screen.rotation.x = -0.3;
    this.root.add(screen);
    const bezelMaterial = this.material(0x0b0f16, 0.6);
    const bezel = this.part(new THREE.BoxGeometry(0.048, 0.03, 0.008), bezelMaterial, 0, 0, -0.004);
    screen.add(bezel);
    const material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
    this.materials.push(material);
    const panel = this.part(
      new THREE.PlaneGeometry(VR_TOOLGUN_SCREEN_WIDTH, VR_TOOLGUN_SCREEN_HEIGHT),
      material,
      0,
      0,
      0.0005,
    );
    screen.add(panel);
    this.nameSet(VR_TOOLGUN_GLYPH_WARM);
    this.nameSet('');
  }

  /**
   * Shows a tool name scrolling across the screen, Garry's Mod style.
   *
   * @param name Tool label, or empty for none.
   */
  nameSet(name: string): void {
    if (name === this.name && this.display.texture.image) return;
    this.name = name;
    this.displayDraw();
  }

  /**
   * Shows that the editor is working on a fired tool: the display reads
   * WORKING... and the glow pulses until it is done.
   *
   * @param isWorking Whether the editor is working.
   */
  workingSet(isWorking: boolean): void {
    if (isWorking === this.isWorking) return;
    this.isWorking = isWorking;
    this.displayDraw();
    if (!isWorking) this.glowMaterial.color.copy(this.glowColor);
  }

  /** Draws the working notice or the tool name on the display. */
  private displayDraw(): void {
    const name = this.name;
    this.display.drawMarquee(this.isWorking ? VR_TOOLGUN_WORKING_TEXT : name ? name.toUpperCase() : 'NO TOOL', {
      background: VR_THEME.displayBackground,
      color: this.isWorking ? VR_THEME.displayWorking : name ? VR_THEME.displayText : VR_THEME.displayMuted,
      size: 0.56,
      accent: null,
    });
  }

  /**
   * Scrolls the display and fades the flash.
   *
   * @param deltaSeconds Frame time.
   * @param now Time in seconds.
   */
  update(deltaSeconds: number, now: number): void {
    const texture = this.display.texture;
    texture.offset.x = (texture.offset.x + VR_TOOLGUN_SCROLL_SPEED * deltaSeconds) % 1;
    this.flash.visible = now < this.flashUntil;
    if (this.isWorking) this.workingPulse(now);
  }

  /**
   * Pulses the glow between the laser and accent colors.
   *
   * @param now Time in seconds.
   */
  private workingPulse(now: number): void {
    const blend = 0.5 + 0.5 * Math.sin(now * Math.PI * 2 * VR_TOOLGUN_WORKING_PULSE_HZ);
    this.glowMaterial.color.copy(this.glowColor).lerp(this.workingColor, blend);
  }

  /**
   * Whether the display shows the working notice.
   *
   * @returns True while working.
   */
  isShowingWorking(): boolean {
    return this.isWorking;
  }

  /**
   * Flashes the muzzle (a tool fired).
   *
   * @param now Time in seconds.
   */
  fire(now: number): void {
    this.flashUntil = now + VR_TOOLGUN_FLASH_SECONDS;
  }

  /**
   * Adds a part mesh.
   *
   * @param geometry Geometry.
   * @param material Material.
   * @param x X.
   * @param y Y.
   * @param z Z.
   * @returns Mesh.
   */
  private part(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
    this.geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    this.root.add(mesh);
    return mesh;
  }

  /**
   * Creates a material kept for disposal, with the hard-surface look shading so
   * it sits with the hands.
   *
   * @param color Color.
   * @param roughness Roughness.
   * @param metalness Metalness.
   * @returns Material.
   */
  private material(color: number, roughness: number, metalness = 0.35): THREE.MeshStandardMaterial {
    const material = vrLookShade(new THREE.MeshStandardMaterial({ color, roughness, metalness }), VR_LOOK_HARD);
    this.materials.push(material);
    return material;
  }

  /** Frees every geometry, material and the display. */
  dispose(): void {
    this.root.removeFromParent();
    this.geometries.forEach((geometry) => geometry.dispose());
    this.materials.forEach((material) => material.dispose());
    this.display.dispose();
  }
}
