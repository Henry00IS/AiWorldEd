import * as THREE from 'three';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import { VR_THEME } from '@/vr/vr_theme.js';

/** Laser look by state. */
export type VrPointerLook = 'idle' | 'hit' | 'widget' | 'pressed';

/** Laser thickness (meters). */
const VR_POINTER_LASER_RADIUS = 0.0018;

/** Cursor dot size as a share of its distance from the head (a constant look). */
const VR_POINTER_CURSOR_ANGULAR = 0.009;

/** Cursor growth over a widget (a grabbable thing reads at a glance). */
const VR_POINTER_WIDGET_CURSOR_SCALE = 1.7;

/**
 * Draws the editing laser: a thin beam from the hand to what it points at and a
 * cursor dot there that stays the same apparent size at any distance, blue when
 * it points at nothing, light orange on a surface and the editor's orange while
 * pressed.
 */
export class VrPointerView {
  private readonly group = new THREE.Group();
  private readonly beam: THREE.Mesh;
  private readonly cursor: THREE.Mesh;
  private readonly beamMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false });
  private readonly cursorMaterial = new THREE.MeshBasicMaterial({ depthTest: false, transparent: true });
  private readonly colors: Record<VrPointerLook, THREE.Color> = {
    idle: new THREE.Color(VR_THEME.laserIdle),
    hit: new THREE.Color(VR_THEME.laser),
    widget: new THREE.Color(VR_THEME.laserWidget),
    pressed: new THREE.Color(VR_THEME.accent),
  };
  private readonly end = new THREE.Vector3();
  private readonly forward = new THREE.Vector3(0, 0, -1);

  /**
   * Creates the laser.
   *
   * @param layer Helper layer.
   */
  constructor(private readonly layer: PlayerHelperLayer) {
    const beamGeometry = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.5);
    this.beam = new THREE.Mesh(beamGeometry, this.beamMaterial);
    this.cursor = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), this.cursorMaterial);
    this.cursor.renderOrder = 10;
    [this.beam, this.cursor].forEach((mesh) => {
      mesh.frustumCulled = false;
      mesh.raycast = () => undefined;
    });
    this.group.name = 'VR Laser';
    this.group.add(this.beam, this.cursor);
    this.group.visible = false;
    layer.helperAdd(this.group);
  }

  /**
   * Shows the laser.
   *
   * @param origin Hand.
   * @param direction Unit aim.
   * @param length Beam length.
   * @param head Head position (sizes the cursor).
   * @param look State color.
   */
  show(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    length: number,
    head: THREE.Vector3,
    look: VrPointerLook,
  ): void {
    this.group.visible = true;
    this.beam.position.copy(origin);
    this.beam.quaternion.setFromUnitVectors(this.forward, direction);
    this.beam.scale.set(VR_POINTER_LASER_RADIUS, VR_POINTER_LASER_RADIUS, length);
    this.end.copy(origin).addScaledVector(direction, length);
    this.cursor.position.copy(this.end);
    const grow = look === 'widget' ? VR_POINTER_WIDGET_CURSOR_SCALE : 1;
    this.cursor.scale.setScalar(Math.max(0.004, this.end.distanceTo(head) * VR_POINTER_CURSOR_ANGULAR) * grow);
    this.cursor.visible = look !== 'idle';
    this.beamMaterial.color.copy(this.colors[look]);
    this.cursorMaterial.color.copy(this.colors[look]);
  }

  /** Hides the laser. */
  hide(): void {
    this.group.visible = false;
  }

  /** Removes the laser. */
  dispose(): void {
    this.layer.helperRemove(this.group);
    this.beam.geometry.dispose();
    this.cursor.geometry.dispose();
    this.beamMaterial.dispose();
    this.cursorMaterial.dispose();
  }
}
