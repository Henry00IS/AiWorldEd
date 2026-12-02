import * as THREE from 'three';
import { VrLabelCanvas } from '@/vr/ui/vr_label_canvas.js';
import { VR_THEME } from '@/vr/vr_theme.js';

/** Display scroll speed (texture widths per second). */
const VR_TOOLGUN_SCROLL_SPEED = 0.07;

/** Visible screen size on the back of the gun (meters). */
const VR_TOOLGUN_SCREEN_WIDTH = 0.05;

/** Visible screen height (meters). */
const VR_TOOLGUN_SCREEN_HEIGHT = 0.022;

/** How long the muzzle flash shows (seconds). */
const VR_TOOLGUN_FLASH_SECONDS = 0.07;

/**
 * The toolgun: a chunky handheld emitter with the loaded tool's name scrolling
 * across a display on its back, Garry's Mod style. Its origin is the grip (held
 * in the palm, aiming down -Z).
 */
export class VrToolgunModel {
  readonly root = new THREE.Group();
  readonly muzzle = new THREE.Object3D();
  private readonly display = new VrLabelCanvas(1024, 128);
  private readonly flash: THREE.Mesh;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private flashUntil = 0;
  private name = '';

  /** Builds the gun. */
  constructor() {
    this.root.name = 'VR Toolgun';
    const body = this.material(0x1b2333, 0.45);
    const trim = this.material(VR_THEME.accent, 0.3);
    this.part(new THREE.BoxGeometry(0.036, 0.05, 0.17), body, 0, 0.045, -0.055);
    this.part(new THREE.BoxGeometry(0.03, 0.1, 0.04), body, 0, -0.005, 0.005).rotation.x = -0.25;
    this.part(new THREE.CylinderGeometry(0.012, 0.016, 0.05, 14).rotateX(Math.PI / 2), trim, 0, 0.045, -0.155);
    this.part(new THREE.BoxGeometry(0.038, 0.006, 0.12), trim, 0, 0.072, -0.06);
    this.displayBuild();
    this.muzzle.position.set(0, 0.045, -0.185);
    this.root.add(this.muzzle);
    const flashMaterial = new THREE.MeshBasicMaterial({ color: VR_THEME.laser, transparent: true, opacity: 0.9 });
    this.materials.push(flashMaterial);
    this.flash = this.part(new THREE.SphereGeometry(0.022, 10, 8), flashMaterial, 0, 0.045, -0.19);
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
    screen.position.set(0, 0.074, 0.03);
    screen.rotation.x = -0.65;
    this.root.add(screen);
    const bezelMaterial = this.material(0x0b0f16, 0.6);
    const bezel = this.part(new THREE.BoxGeometry(0.058, 0.03, 0.008), bezelMaterial, 0, 0, -0.004);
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
    this.display.drawMarquee(name ? name.toUpperCase() : 'NO TOOL', {
      background: VR_THEME.displayBackground,
      color: name ? VR_THEME.displayText : VR_THEME.displayMuted,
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
   * Creates a material kept for disposal.
   *
   * @param color Color.
   * @param roughness Roughness.
   * @returns Material.
   */
  private material(color: number, roughness: number): THREE.MeshStandardMaterial {
    const material = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.35 });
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
