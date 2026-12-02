import * as THREE from 'three';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import type { VrFeature, VrFrameContext } from '@/vr/vr_feature.js';
import type { VrHand } from '@/vr/hands/vr_hand.js';
import { VR_HAND_INDEX_TIP } from '@/vr/hands/vr_hand_joints.js';
import type { PhysicsLevelQueryHit } from '@/physics/level/physics_level_query_hit.js';
import { VR_LOOK_KEY_DIRECTION } from './vr_look_shade.js';
import {
  VR_CONTACT_HAND,
  VR_CONTACT_TIP,
  VR_CONTACT_TOOLGUN,
  VR_CONTACT_TOY,
  VrContactBlob,
  vrContactFalloff,
  vrContactLook,
  type VrContactShape,
} from './vr_contact_blob.js';

/** A flat top a fingertip, hand or toolgun can shadow: the bench or a pad. */
export interface VrContactPlate {
  /** Frame of the plate (its top faces local +Y). */
  root: THREE.Object3D;
  /** Size across local X. */
  width: number;
  /** Size across local Z. */
  depth: number;
  /** Height of the top (key tops) in local Y. */
  top: number;
}

/** Level geometry a downward ray can hit. */
export interface VrContactLevel {
  raycastNearest(origin: THREE.Vector3, direction: THREE.Vector3, maxDistance: number): PhysicsLevelQueryHit | null;
}

/** What the contact shadows read. */
export interface VrContactHost {
  /** Helper layer. */
  layer: PlayerHelperLayer;
  /** Plates shown this frame. */
  plates: () => readonly VrContactPlate[];
  /** The toolgun's root, when shown. */
  toolgun: () => THREE.Object3D | null;
  /** Toys in the world (thrown balls and planes). */
  toys: () => Iterable<THREE.Object3D>;
}

/** Where a shadow lands: surface point, normal and the caster's height. */
interface VrContactSpot {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  height: number;
}

/**
 * Direction shadows fall: away from the look shading's key light (the editor's
 * shared directional light), so they sit beside what casts them, as in the
 * room, not hidden straight under it.
 */
export const VR_CONTACT_FALL = VR_LOOK_KEY_DIRECTION.clone().negate();

/** Straight down, for casters whose cue lands right below them. */
const VR_CONTACT_DOWN = new THREE.Vector3(0, -1, 0);

/**
 * Cheap contact shadows: a soft dark disc under each hand, the toolgun and each
 * thrown toy on the nearest surface below (the bench or a pad top, level
 * geometry by one short ray, or the floor you stand on), and a small sharp dot
 * under each index fingertip over the bench or a pad before it touches a key.
 * No shadow maps: one quad per caster, no depth write, at most one ray each.
 */
export class VrContactShadowFeature implements VrFeature {
  private readonly geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private readonly falloff = vrContactFalloff();
  private readonly blobs: VrContactBlob[] = [];
  private readonly root = new THREE.Group();
  private readonly caster = new THREE.Vector3();
  private readonly local = new THREE.Vector3();
  private readonly inverse = new THREE.Matrix4();
  private readonly fall = new THREE.Vector3();
  private readonly spot: VrContactSpot = { point: new THREE.Vector3(), normal: new THREE.Vector3(), height: 0 };
  private plates: readonly VrContactPlate[] = [];
  private level: VrContactLevel | null = null;
  private floorY = 0;
  private used = 0;

  /**
   * Adds the shadow group to the scene.
   *
   * @param host Host.
   */
  constructor(private readonly host: VrContactHost) {
    this.root.name = 'VR Contact Shadows';
    host.layer.helperAdd(this.root);
  }

  /** @inheritdoc */
  update(context: VrFrameContext): void {
    this.used = 0;
    this.plates = this.host.plates();
    this.level = context.world;
    this.floorY = context.rig.root.getWorldPosition(this.caster).y;
    this.handCast(context.hands.left);
    this.handCast(context.hands.right);
    this.objectCast(this.host.toolgun(), VR_CONTACT_TOOLGUN, 1);
    for (const toy of this.host.toys()) this.objectCast(toy, VR_CONTACT_TOY, vrContactToySize(toy));
    for (let index = this.used; index < this.blobs.length; index++) this.hide(index);
  }

  /**
   * Hides an unused blob.
   *
   * @param index Blob index.
   */
  private hide(index: number): void {
    const blob = this.blobs[index];
    if (blob) blob.mesh.visible = false;
  }

  /**
   * Casts a hand's palm shadow and its fingertip glow (straight below the tip,
   * as light from the tip would land, so the finger never hides it).
   *
   * @param hand Hand.
   */
  private handCast(hand: VrHand): void {
    if (!hand.pose.isValid()) return;
    this.cast(hand.copyPalmTo(this.caster), VR_CONTACT_HAND, 1);
    hand.pose.copyJointTo(VR_HAND_INDEX_TIP, this.caster);
    if (this.plateFind(this.caster, VR_CONTACT_TIP.reach, VR_CONTACT_TIP.isStraight)) this.blobPlace(VR_CONTACT_TIP, 1);
  }

  /**
   * Casts the shadow of an object at its world position.
   *
   * @param object Object, or null.
   * @param shape Shadow shape.
   * @param scale Caster size.
   */
  private objectCast(object: THREE.Object3D | null, shape: VrContactShape, scale: number): void {
    if (!object?.visible) return;
    this.cast(object.getWorldPosition(this.caster), shape, scale);
  }

  /**
   * Finds the surface under a caster and lays a blob there.
   *
   * @param caster Caster position (world).
   * @param shape Shadow shape.
   * @param scale Caster size.
   */
  private cast(caster: THREE.Vector3, shape: VrContactShape, scale: number): void {
    const isStraight = shape.isStraight === true;
    if (!this.plateFind(caster, shape.reach, isStraight) && !this.levelFind(caster, shape.reach, isStraight)) return;
    this.blobPlace(shape, scale);
  }

  /**
   * Lays the next blob on the found spot.
   *
   * @param shape Shadow shape.
   * @param scale Caster size.
   */
  private blobPlace(shape: VrContactShape, scale: number): void {
    const look = vrContactLook(this.spot.height, shape, scale);
    if (!look) return;
    this.blobAt(this.used++).place(this.spot.point, this.spot.normal, look);
  }

  /**
   * Returns a pooled blob, making it on first use.
   *
   * @param index Index.
   * @returns Blob.
   */
  private blobAt(index: number): VrContactBlob {
    const existing = this.blobs[index];
    if (existing) return existing;
    const blob = new VrContactBlob(this.geometry, this.falloff);
    this.blobs.push(blob);
    this.root.add(blob.mesh);
    return blob;
  }

  /**
   * Finds the nearest plate top under a point within reach.
   *
   * @param caster Caster position (world).
   * @param reach Reach.
   * @param isStraight Lay the spot straight below rather than along the fall.
   * @returns True when found (the spot is set).
   */
  private plateFind(caster: THREE.Vector3, reach: number, isStraight = false): boolean {
    let isFound = false;
    for (const plate of this.plates) {
      plate.root.updateMatrixWorld();
      this.local.copy(caster).applyMatrix4(this.inverse.copy(plate.root.matrixWorld).invert());
      const height = this.local.y - plate.top;
      if (!vrContactIsOver(this.local, plate) || height > reach || (isFound && height >= this.spot.height)) continue;
      this.spotSet(plate, height, isStraight);
      isFound = true;
    }
    return isFound;
  }

  /**
   * Sets the spot on a plate top under the local point.
   *
   * @param plate Plate.
   * @param height Height above it.
   * @param isStraight Straight below rather than along the fall.
   */
  private spotSet(plate: VrContactPlate, height: number, isStraight: boolean): void {
    this.spot.height = height;
    this.fall.copy(VR_CONTACT_FALL).transformDirection(this.inverse);
    const along = !isStraight && this.fall.y < -0.1 ? Math.max(height, 0) / -this.fall.y : 0;
    this.spot.point.copy(this.local).addScaledVector(this.fall, along).setY(plate.top);
    this.spot.point.applyMatrix4(plate.root.matrixWorld);
    this.spot.normal.set(0, 1, 0).transformDirection(plate.root.matrixWorld);
  }

  /**
   * Finds level geometry along the fall direction (or straight down) by one
   * short ray, else the floor you stand on.
   *
   * @param caster Caster position (world).
   * @param reach Reach.
   * @param isStraight Straight down rather than along the fall.
   * @returns True when within reach (the spot is set).
   */
  private levelFind(caster: THREE.Vector3, reach: number, isStraight: boolean): boolean {
    const direction = isStraight ? VR_CONTACT_DOWN : VR_CONTACT_FALL;
    const drop = -direction.y;
    const hit = this.level?.raycastNearest(caster, direction, reach / drop) ?? null;
    if (hit) {
      this.spot.height = hit.distance * drop;
      this.spot.point.copy(hit.point);
      this.spot.normal.copy(hit.normal).normalize();
      return true;
    }
    this.spot.height = caster.y - this.floorY;
    this.spot.point.copy(caster).addScaledVector(direction, Math.max(this.spot.height, 0) / drop);
    this.spot.normal.set(0, 1, 0);
    return this.spot.height <= reach;
  }

  /**
   * Counts the shadows drawn this frame.
   *
   * @returns Count.
   */
  getShownCount(): number {
    return this.blobs.filter((blob) => blob.mesh.visible).length;
  }

  /** @inheritdoc */
  dispose(): void {
    this.host.layer.helperRemove(this.root);
    this.blobs.forEach((blob) => blob.dispose());
    this.geometry.dispose();
    this.falloff.dispose();
  }
}

/**
 * Tells whether a plate-local point lies over the plate.
 *
 * @param local Point in the plate's frame.
 * @param plate Plate.
 * @returns True inside its footprint.
 */
export function vrContactIsOver(local: THREE.Vector3, plate: VrContactPlate): boolean {
  return Math.abs(local.x) <= plate.width / 2 && Math.abs(local.z) <= plate.depth / 2;
}

/**
 * Reads a toy's radius from its geometry and scale.
 *
 * @param toy Toy mesh.
 * @returns Radius (meters).
 */
export function vrContactToySize(toy: THREE.Object3D): number {
  const geometry = toy instanceof THREE.Mesh ? (toy.geometry as THREE.BufferGeometry) : null;
  if (geometry && !geometry.boundingSphere) geometry.computeBoundingSphere();
  return (geometry?.boundingSphere?.radius ?? 0.067) * toy.scale.x;
}
