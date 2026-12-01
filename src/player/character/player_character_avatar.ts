import * as THREE from 'three';
import type { PlayerBodyState } from '@/player/movement/player_body_state.js';
import type { PlayerViewMode } from '@/player/player_mode.js';
import { playerCharacterApplyRoomTint } from './player_character_tint.js';
import { playerCharacterEnsureModelLoaded } from './player_character_model_loader.js';
import {
  playerCharacterBuildRig,
  playerCharacterCopyRightHand,
  playerCharacterDisposeRig,
  type PlayerCharacterRig,
} from './player_character_rig.js';
import { PlayerCharacterAnimator } from './player_character_animator.js';
import type { PlayerCharacterHandTargets } from './player_character_hand_targets.js';
import { PlayerToyHeld, type PlayerToyHeldKind } from '@/player/toy/player_toy_held.js';
import { playerCharacterTagHelperTree } from './player_character_model_prepare.js';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import type { PlayerStanceKind } from '@/player/stance/player_stance_kind.js';
import { NotificationGlobal } from '@/audio/notification/notification_global.js';
import {
  PlayerCharacterFrameBody,
  PlayerCharacterFrameHands,
  PlayerCharacterGravityPivot,
} from './player_character_gravity_pivot.js';
import { PLAYER_CHARACTER_HOLD_HANDS_GRIP_SPEED, PlayerCharacterHoldHands } from './player_character_hold_hands.js';
import { PlayerCharacterGearWear } from './player_character_gear_wear.js';
import { PLAYER_GRAVITY_GEAR_DEFAULT, type PlayerGravityGear } from '@/player/gravity/player_gravity_gear.js';

/**
 * Play-mode avatar: exclusive-state gait and footstep audio in first and third
 * person, plus third-person skeletal IK. It animates upright in the player's
 * gravity frame and is turned onto the surface walked on, and wears metal boots
 * while the gravity boots are on (steel gloves with the wall climbing kit).
 */
export class PlayerCharacterAvatar {
  private readonly layer: PlayerHelperLayer;
  private rig: PlayerCharacterRig | null;
  private readonly animator: PlayerCharacterAnimator;
  /** Pose root for gait/footsteps when the mesh rig is not ready. */
  private readonly locomotionRoot: THREE.Object3D;
  private readonly held: PlayerToyHeld;
  /** Point the right arm reaches for (the grapple beam's anchor), or null. */
  private reach: THREE.Vector3 | null = null;
  private heldColor: number;
  private isAttached: boolean;
  private isDisposed: boolean;
  private loadPromise: Promise<void> | null;
  private roomColor: number | null;
  private originalMaterials: Map<THREE.Mesh, THREE.Material | THREE.Material[]> | null;
  private tintedMaterials: THREE.Material[];
  private readonly pivot = new PlayerCharacterGravityPivot();
  private readonly frameBody = new PlayerCharacterFrameBody(this.pivot);
  private readonly frameHands = new PlayerCharacterFrameHands(this.pivot);
  private readonly holdHands = new PlayerCharacterHoldHands((at) =>
    NotificationGlobal.onPlayerFootstep(at.x, at.y, at.z, PLAYER_CHARACTER_HOLD_HANDS_GRIP_SPEED, false),
  );
  private handTargets: PlayerCharacterHandTargets | null = null;
  private readonly frameReach = new THREE.Vector3();
  private readonly stepWorld = new THREE.Vector3();
  private gear: PlayerGravityGear = PLAYER_GRAVITY_GEAR_DEFAULT;
  private wear: PlayerCharacterGearWear | null = null;

  /**
   * Creates an avatar that can be attached to the editor overlay layer.
   *
   * @param layer Overlay layer for the character mesh, outside the level.
   */
  constructor(layer: PlayerHelperLayer) {
    this.layer = layer;
    this.rig = null;
    this.animator = new PlayerCharacterAnimator((x, y, z, speed) => this.footstep(x, y, z, speed));
    this.locomotionRoot = new THREE.Object3D();
    this.locomotionRoot.name = 'PlayerLocomotionRoot';
    this.pivot.group.name = 'PlayerGravityPivot';
    this.pivot.group.add(this.locomotionRoot);
    playerCharacterTagHelperTree(this.pivot.group);
    this.held = new PlayerToyHeld(playerCharacterTagHelperTree);
    this.heldColor = 0;
    this.isAttached = false;
    this.isDisposed = false;
    this.loadPromise = null;
    this.roomColor = null;
    this.originalMaterials = null;
    this.tintedMaterials = [];
    this.beginModelLoad();
  }

  /** Shows the avatar on the overlay layer if not already attached. */
  attach(): void {
    if (this.isDisposed || this.isAttached) {
      return;
    }
    this.isAttached = true;
    this.animator.reset();
    this.pivot.reset();
    this.beginModelLoad();
    this.layer.helperAdd(this.pivot.group);
  }

  /** Removes the avatar from the overlay layer without disposing resources. */
  detach(): void {
    if (!this.isAttached) {
      return;
    }
    this.layer.helperRemove(this.pivot.group);
    this.isAttached = false;
  }

  /**
   * Advances exclusive locomotion and, in third person, torso pose plus IK, in
   * the gravity frame, then turns the character onto the surface.
   *
   * @param body Player body state.
   * @param viewMode First or third person.
   * @param deltaSeconds Frame delta.
   * @param feet Feet where the character is drawn.
   * @param frame Rotation from the gravity frame to the world.
   * @param stance How the player holds on (hands on the edge or the wall).
   */
  update(
    body: PlayerBodyState,
    viewMode: PlayerViewMode,
    deltaSeconds: number,
    feet: THREE.Vector3,
    frame: THREE.Quaternion,
    stance: PlayerStanceKind,
  ): void {
    if (!this.isAttached) {
      return;
    }
    const frameFeet = this.pivot.begin(feet, frame);
    const root = this.resolveLocomotionRoot(frameFeet, body.getFacingYawRadians(), viewMode);
    const reach = this.reach ? this.pivot.toFramePoint(this.reach, this.frameReach) : null;
    this.animator.setReach(reach);
    this.animator.setHandTargets(
      this.holdHands.update(root, stance, deltaSeconds) ?? this.frameHands.of(this.handTargets),
    );
    this.animator.setLegsFree(stance !== 'none');
    this.animator.update(root, this.frameBody.of(body), deltaSeconds);
    if (viewMode === 'third_person' && this.rig) {
      this.animator.pose(this.rig, this.frameBody);
      this.held.update(this.rig, reach);
    }
    this.pivot.end();
  }

  /**
   * Shows the gear worn; footsteps clang in metal boots, else sound like plain
   * shoes.
   *
   * @param gear Gear worn.
   */
  setGear(gear: PlayerGravityGear): void {
    this.gear = gear;
    this.wear?.wear(gear);
  }

  /**
   * Plays a planted foot where it is in the world.
   *
   * @param x Frame-space X.
   * @param y Frame-space Y.
   * @param z Frame-space Z.
   * @param planarSpeed Planar speed at the plant.
   */
  private footstep(x: number, y: number, z: number, planarSpeed: number): void {
    const world = this.pivot.toWorldPoint(this.stepWorld.set(x, y, z), this.stepWorld);
    NotificationGlobal.onPlayerFootstep(world.x, world.y, world.z, planarSpeed, this.gear === 'boots');
  }

  /**
   * Tints the local third-person character toward the member's room color, or
   * restores the default colors outside a room.
   *
   * @param color Member color, or null when not in a room.
   */
  setRoomColor(color: number | null): void {
    if (this.isDisposed) {
      return;
    }
    if (this.roomColor === color) {
      return;
    }
    this.roomColor = color;
    this.applyRoomColor();
  }

  /**
   * Puts the character's hands on targets (the keys of a placed keyboard), or
   * frees them.
   *
   * @param targets Hand targets, or null.
   */
  setHandTargets(targets: PlayerCharacterHandTargets | null): void {
    this.handTargets = targets;
  }

  /**
   * Makes the right arm reach for a point (the grapple beam's anchor), or not.
   *
   * @param point Point, or null.
   */
  setReach(point: THREE.Vector3 | null): void {
    this.reach = point;
  }

  /**
   * Copies where the muzzle of the grapple gun in the hand is as last posed
   * (third person).
   *
   * @param target Destination.
   * @returns False unless the gun is shown in the hand.
   */
  copyMuzzleTo(target: THREE.Vector3): boolean {
    return this.held.copyMuzzleTo(target);
  }

  /**
   * Copies where the right hand is as last posed (third person).
   *
   * @param target Destination.
   * @returns False while the rig is not loaded.
   */
  copyRightHandTo(target: THREE.Vector3): boolean {
    return this.rig !== null && playerCharacterCopyRightHand(this.rig, target);
  }

  /**
   * Shows a toy or the grapple gun in the character's right hand (seen in third
   * person).
   *
   * @param kind Held kind, or null.
   * @param color Member color.
   */
  setHeld(kind: PlayerToyHeldKind | null, color: number): void {
    const changed = kind !== this.held.getKind() || color !== this.heldColor;
    this.heldColor = color;
    if (changed || (this.rig !== null && kind !== null && this.held.getMesh() === null))
      this.held.set(this.rig, kind, color);
  }

  /**
   * Positions the active locomotion root in the gravity frame.
   *
   * @param frameFeet Feet in the gravity frame.
   * @param yawRadians Facing yaw in the frame.
   * @param viewMode First or third person.
   * @returns Root used for gait world conversion and footsteps.
   */
  private resolveLocomotionRoot(
    frameFeet: THREE.Vector3,
    yawRadians: number,
    viewMode: PlayerViewMode,
  ): THREE.Object3D {
    const root = this.rig?.root ?? this.locomotionRoot;
    root.position.copy(frameFeet);
    root.rotation.set(0, yawRadians, 0);
    if (this.rig) this.rig.root.visible = viewMode === 'third_person';
    return root;
  }

  /** Detaches and disposes mesh resources. */
  dispose(): void {
    this.isDisposed = true;
    this.held.clear();
    this.animator.dispose();
    this.detach();
    this.restoreOriginalMaterials();
    this.disposeTintedMaterials();
    this.originalMaterials = null;
    this.wear?.dispose();
    this.wear = null;
    if (this.rig) {
      playerCharacterDisposeRig(this.rig.root);
      this.rig = null;
    }
  }

  /** Starts asynchronous model load when the rig is not ready. */
  private beginModelLoad(): void {
    if (this.rig || this.loadPromise || this.isDisposed) {
      return;
    }
    this.loadPromise = playerCharacterEnsureModelLoaded()
      .then(() => {
        this.onModelLoaded();
      })
      .catch(() => {
        this.loadPromise = null;
      });
  }

  /** Builds the rig after the model template becomes available. */
  private onModelLoaded(): void {
    if (this.isDisposed || this.rig) {
      return;
    }
    this.rig = playerCharacterBuildRig();
    this.applyRoomColor();
    this.held.set(this.rig, this.held.getKind(), this.heldColor);
    this.wear = new PlayerCharacterGearWear(this.rig, playerCharacterTagHelperTree, this.gear);
    this.pivot.group.add(this.rig.root);
  }

  /** Tints or restores the current mesh rig from the stored room color. */
  private applyRoomColor(): void {
    if (!this.rig) {
      return;
    }
    this.captureOriginalMaterials();
    this.restoreOriginalMaterials();
    this.disposeTintedMaterials();
    if (this.roomColor === null) {
      return;
    }
    this.tintedMaterials = playerCharacterApplyRoomTint(
      this.rig.root,
      this.roomColor,
      (mesh) => this.originalMaterials?.has(mesh) === true,
    );
  }

  /** Remembers the shared template materials once, before any local tint. */
  private captureOriginalMaterials(): void {
    if (!this.rig || this.originalMaterials) {
      return;
    }
    const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    this.rig.root.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        originals.set(child, child.material);
      }
    });
    this.originalMaterials = originals;
  }

  /** Puts the shared template materials back on the mesh rig. */
  private restoreOriginalMaterials(): void {
    if (!this.originalMaterials) {
      return;
    }
    this.originalMaterials.forEach((material, mesh) => {
      mesh.material = material;
    });
  }

  /** Frees tinted material copies without touching the shared template. */
  private disposeTintedMaterials(): void {
    for (const material of this.tintedMaterials) {
      material.dispose();
    }
    this.tintedMaterials = [];
  }
}
