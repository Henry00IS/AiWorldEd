import * as THREE from 'three';
import type { PlayerCharacterHandTargets } from './player_character_hand_targets.js';
import type { PlayerLocomotionBody } from './locomotion/player_locomotion_body.js';

/**
 * Stands a character on any surface. The character animates upright in its
 * gravity frame, where the surface walked on is the floor: its root moves there
 * by the steps the feet take, and the parent group then turns the finished pose
 * onto the surface around the feet. Walking onto a wall thus keeps the gait,
 * the planted feet and the inverse kinematics unchanged.
 */
export class PlayerCharacterGravityPivot {
  /** Parent of the character root. */
  readonly group = new THREE.Group();
  private readonly rotation = new THREE.Quaternion();
  private readonly inverse = new THREE.Quaternion();
  private readonly frameFeet = new THREE.Vector3();
  private readonly lastFeet = new THREE.Vector3();
  private readonly anchor = new THREE.Vector3();
  private readonly step = new THREE.Vector3();
  private isPlaced = false;

  /** Forgets the feet (after a teleport the frame-space feet start afresh). */
  reset(): void {
    this.isPlaced = false;
  }

  /**
   * Starts a frame: stands the group upright and moves the frame-space feet by
   * the step the feet took, seen in the frame.
   *
   * @param feet World feet position.
   * @param frame Rotation from the frame to the world.
   * @returns Frame-space feet (live reference) for the character root.
   */
  begin(feet: THREE.Vector3, frame: THREE.Quaternion): THREE.Vector3 {
    this.rotation.copy(frame);
    this.inverse.copy(frame).invert();
    if (this.isPlaced) this.frameFeet.add(this.step.subVectors(feet, this.lastFeet).applyQuaternion(this.inverse));
    else this.frameFeet.copy(feet).applyQuaternion(this.inverse);
    this.isPlaced = true;
    this.lastFeet.copy(feet);
    this.anchor.copy(this.frameFeet).applyQuaternion(this.rotation).negate().add(feet);
    this.group.position.set(0, 0, 0);
    this.group.quaternion.identity();
    this.group.updateMatrixWorld(true);
    return this.frameFeet;
  }

  /** Ends a frame: turns the animated character onto the surface. */
  end(): void {
    this.group.position.copy(this.anchor);
    this.group.quaternion.copy(this.rotation);
    this.group.updateMatrixWorld(true);
  }

  /**
   * Writes a world direction as seen in the frame.
   *
   * @param direction World direction.
   * @param target Destination (may be the direction).
   * @returns The target.
   */
  toFrameDirection(direction: THREE.Vector3, target: THREE.Vector3): THREE.Vector3 {
    return target.copy(direction).applyQuaternion(this.inverse);
  }

  /**
   * Writes a world point as seen in the frame.
   *
   * @param point World point.
   * @param target Destination (may be the point).
   * @returns The target.
   */
  toFramePoint(point: THREE.Vector3, target: THREE.Vector3): THREE.Vector3 {
    return target.subVectors(point, this.anchor).applyQuaternion(this.inverse);
  }

  /**
   * Writes a frame point in the world.
   *
   * @param point Frame point.
   * @param target Destination (may be the point).
   * @returns The target.
   */
  toWorldPoint(point: THREE.Vector3, target: THREE.Vector3): THREE.Vector3 {
    return target.copy(point).applyQuaternion(this.rotation).add(this.anchor);
  }
}

/** A body's motion seen in a character's gravity frame. */
export class PlayerCharacterFrameBody implements PlayerLocomotionBody {
  private source: PlayerLocomotionBody | null = null;

  /**
   * Creates a view of bodies through a pivot.
   *
   * @param pivot Pivot whose frame the motion is seen in.
   */
  constructor(private readonly pivot: PlayerCharacterGravityPivot) {}

  /**
   * Sets the body seen.
   *
   * @param source Body.
   * @returns This view.
   */
  of(source: PlayerLocomotionBody): this {
    this.source = source;
    return this;
  }

  /**
   * Returns the planar speed.
   *
   * @returns Meters per second.
   */
  getPlanarSpeed(): number {
    return this.source?.getPlanarSpeed() ?? 0;
  }

  /**
   * Returns whether the body stands on the ground.
   *
   * @returns Grounded state.
   */
  getIsGrounded(): boolean {
    return this.source?.getIsGrounded() ?? true;
  }

  /**
   * Returns whether the body asks to run.
   *
   * @returns Run request.
   */
  getWantsRun(): boolean {
    return this.source?.getWantsRun() ?? false;
  }

  /**
   * Returns the velocity along the up.
   *
   * @returns Meters per second.
   */
  getVerticalVelocity(): number {
    return this.source?.getVerticalVelocity() ?? 0;
  }

  /**
   * Returns whether the body pushes against a wall.
   *
   * @returns Wall push state.
   */
  getIsWallPushing(): boolean {
    return this.source?.getIsWallPushing() ?? false;
  }

  /**
   * Writes the outward wall normal in the frame.
   *
   * @param target Destination.
   * @returns The target.
   */
  copyWallNormalTo(target: THREE.Vector3): THREE.Vector3 {
    return this.pivot.toFrameDirection(this.source?.copyWallNormalTo(target) ?? target.set(0, 0, 0), target);
  }

  /**
   * Writes the move intent in the frame.
   *
   * @param target Destination.
   * @returns The target.
   */
  copyMoveIntentTo(target: THREE.Vector3): THREE.Vector3 {
    return this.pivot.toFrameDirection(this.source?.copyMoveIntentTo(target) ?? target.set(0, 0, 0), target);
  }

  /**
   * Writes the velocity across the up in the frame.
   *
   * @param target Destination.
   * @returns The target.
   */
  copyHorizontalVelocityTo(target: THREE.Vector3): THREE.Vector3 {
    return this.pivot.toFrameDirection(this.source?.copyHorizontalVelocityTo(target) ?? target.set(0, 0, 0), target);
  }
}

/** World hand targets seen in a character's gravity frame. */
export class PlayerCharacterFrameHands implements PlayerCharacterHandTargets {
  private source: PlayerCharacterHandTargets | null = null;

  /**
   * Creates a view of hand targets through a pivot.
   *
   * @param pivot Pivot whose frame the targets are seen in.
   */
  constructor(private readonly pivot: PlayerCharacterGravityPivot) {}

  /**
   * Sets the targets seen.
   *
   * @param source World targets, or null.
   * @returns This view, or null without targets.
   */
  of(source: PlayerCharacterHandTargets | null): this | null {
    this.source = source;
    return source ? this : null;
  }

  /**
   * Copies the wrist targets in the frame.
   *
   * @param left Left wrist destination.
   * @param right Right wrist destination.
   * @returns False when the hands are free.
   */
  copyHandTargetsTo(left: THREE.Vector3, right: THREE.Vector3): boolean {
    if (!this.source?.copyHandTargetsTo(left, right)) return false;
    this.pivot.toFramePoint(left, left);
    this.pivot.toFramePoint(right, right);
    return true;
  }
}
