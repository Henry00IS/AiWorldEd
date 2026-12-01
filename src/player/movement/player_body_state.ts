import * as THREE from 'three';
import {
  PLAYER_AIR_ACCELERATION_METERS_PER_SECOND_SQUARED,
  PLAYER_AIR_DECELERATION_METERS_PER_SECOND_SQUARED,
  PLAYER_COLLIDER_HEIGHT_METERS,
  PLAYER_COYOTE_TIME_SECONDS,
  PLAYER_FACING_TURN_RATE_RADIANS_PER_SECOND,
  PLAYER_GRAVITY_METERS_PER_SECOND_SQUARED,
  PLAYER_GROUND_ACCELERATION_METERS_PER_SECOND_SQUARED,
  PLAYER_GROUND_DECELERATION_METERS_PER_SECOND_SQUARED,
  PLAYER_JUMP_SPEED_METERS_PER_SECOND,
  PLAYER_RUN_SPEED_METERS_PER_SECOND,
} from '@/player/player_constants.js';
import type { PlayerCollisionWorld } from '@/player/collision/player_collision_world.js';
import {
  createPlayerCollisionScratch,
  playerCollisionForgetSafeFeet,
  playerCollisionIntegrateStep,
  playerCollisionIsStandingOnGround,
  type PlayerCollisionScratch,
} from '@/player/collision/player_collision_resolve.js';
import type { PlayerLookState } from '@/player/look/player_look_state.js';
import {
  playerMovementIsJumpHeld,
  playerMovementReadAxes,
  playerMovementResolveSpeed,
} from './player_movement_input.js';
import type { ManagerInput } from '@/input/manager_input.js';
import {
  PLAYER_GRAPPLE_CLIMB_AFTER_RELEASE_SECONDS,
  PLAYER_GRAPPLE_FLIGHT_DRAG_PER_SECOND,
  PLAYER_GRAPPLE_WALL_FRICTION_PER_SECOND,
} from '@/player/grapple/player_grapple_constants.js';
import { playerGrappleClimb } from '@/player/grapple/player_grapple_physics.js';
import type { PlayerBodyGravity, PlayerBodyStance } from './player_body_hooks.js';
import {
  PLAYER_GRAVITY_VIEW_AIR_RATE_PER_SECOND,
  PLAYER_GRAVITY_VIEW_RATE_PER_SECOND,
} from '@/player/gravity/player_gravity_constants.js';

/** The surface a pull brings the body to: a point on it and its normal. */
export interface PlayerBodyPullSurface {
  /** Point on the surface. */
  point: THREE.Vector3;
  /** Unit normal of the surface, facing the body. */
  normal: THREE.Vector3;
}

/** Something pulling the body, such as the grapple beam. */
export interface PlayerBodyPull {
  /**
   * Changes the velocity for one step while pulling.
   *
   * @param feet Feet position.
   * @param velocity Body velocity (changed).
   * @param grounded Whether the body stands on the ground.
   * @param climbing Whether Space is held (climb while pulled).
   * @param deltaSeconds Step in seconds.
   * @returns True while pulling.
   */
  pull(
    feet: THREE.Vector3,
    velocity: THREE.Vector3,
    grounded: boolean,
    climbing: boolean,
    deltaSeconds: number,
  ): boolean;

  /**
   * Returns the surface pulled to once the body has arrived near it (the pull
   * slows down).
   *
   * @returns Surface, or null while still far or not pulling.
   */
  arrival(): PlayerBodyPullSurface | null;

  /** Pulls the feet onto the surface from now on (the boots latch onto it). */
  latch(): void;

  /** Lets go of the body. */
  letGo(): void;
}

/**
 * Live play-mode body transform, velocity, and facing. Horizontal and vertical
 * are relative to the body's up: world up, unless gravity boots stand the body
 * on a wall or a ceiling. Facing yaw is measured in the look's gravity frame
 * carried onto that up.
 */
export class PlayerBodyState {
  private readonly feetPosition: THREE.Vector3;
  private verticalVelocity: number;
  private isGrounded: boolean;
  private jumpWasHeld: boolean;
  private coyoteTimeRemaining: number;
  /** Seconds remaining where ground snap is forced off after a jump. */
  private groundSnapSuppressionTimeRemaining: number;
  private isWallPushing: boolean;
  private readonly wallNormal: THREE.Vector3;
  private readonly moveIntent: THREE.Vector3;
  private readonly horizontalVelocity: THREE.Vector3;
  private planarSpeed: number;
  private facingYawRadians: number;
  private lockedYawRadians: number | null = null;
  private puller: PlayerBodyPull | null = null;
  private isPulled = false;
  /** Seconds the climb still lifts after the pull ended with Space held. */
  private climbRemaining = 0;
  private wantsRun: boolean;
  private readonly horizontalDelta: THREE.Vector3;
  private readonly scratchForward: THREE.Vector3;
  private readonly scratchRight: THREE.Vector3;
  private readonly scratchHeading = new THREE.Vector3();
  private readonly scratchTargetVelocity: THREE.Vector3;
  private readonly scratchVelocity = new THREE.Vector3();
  private readonly collisionScratch: PlayerCollisionScratch;
  private readonly up: THREE.Vector3;
  private readonly acceleration = new THREE.Vector3(0, -PLAYER_GRAVITY_METERS_PER_SECOND_SQUARED, 0);
  private readonly basis = new THREE.Quaternion();
  private readonly basisInverse = new THREE.Quaternion();
  private gravity: PlayerBodyGravity | null = null;
  private stance: PlayerBodyStance | null = null;
  private isHolding = false;
  private readonly viewShift = new THREE.Vector3();

  /** Creates a body at the world origin. */
  constructor() {
    this.feetPosition = new THREE.Vector3();
    this.verticalVelocity = 0;
    this.isGrounded = false;
    this.jumpWasHeld = false;
    this.coyoteTimeRemaining = 0;
    this.groundSnapSuppressionTimeRemaining = 0;
    this.isWallPushing = false;
    this.wallNormal = new THREE.Vector3();
    this.moveIntent = new THREE.Vector3();
    this.horizontalVelocity = new THREE.Vector3();
    this.planarSpeed = 0;
    this.facingYawRadians = 0;
    this.wantsRun = false;
    this.horizontalDelta = new THREE.Vector3();
    this.scratchForward = new THREE.Vector3();
    this.scratchRight = new THREE.Vector3();
    this.scratchTargetVelocity = new THREE.Vector3();
    this.collisionScratch = createPlayerCollisionScratch();
    this.up = this.collisionScratch.up;
  }

  /**
   * Teleports the body to a feet position without snapping to the ground.
   *
   * @param feetPosition World-space feet position.
   * @param world Collision world used to sample grounded state in place.
   * @param jumpKeyCurrentlyHeld True when Space is already held at spawn.
   * @param facingYawRadians Optional initial body facing yaw.
   */
  resetAt(
    feetPosition: THREE.Vector3,
    world: PlayerCollisionWorld,
    jumpKeyCurrentlyHeld: boolean = false,
    facingYawRadians: number = 0,
  ): void {
    this.feetPosition.copy(feetPosition);
    this.verticalVelocity = 0;
    this.jumpWasHeld = jumpKeyCurrentlyHeld;
    this.coyoteTimeRemaining = 0;
    this.groundSnapSuppressionTimeRemaining = 0;
    this.isWallPushing = false;
    this.wallNormal.set(0, 0, 0);
    this.moveIntent.set(0, 0, 0);
    this.horizontalVelocity.set(0, 0, 0);
    this.planarSpeed = 0;
    this.facingYawRadians = facingYawRadians;
    this.wantsRun = false;
    this.isPulled = false;
    this.climbRemaining = 0;
    this.isHolding = false;
    this.viewShift.set(0, 0, 0);
    this.up.copy(THREE.Object3D.DEFAULT_UP);
    this.acceleration.set(0, -PLAYER_GRAVITY_METERS_PER_SECOND_SQUARED, 0);
    this.basis.identity();
    this.basisInverse.identity();
    world.getCharacterRig()?.orient(this.up);
    playerCollisionForgetSafeFeet(this.collisionScratch);
    this.isGrounded = playerCollisionIsStandingOnGround(world, this.feetPosition);
  }

  /**
   * Returns a live reference to the feet position vector.
   *
   * @returns Feet position.
   */
  getFeetPosition(): THREE.Vector3 {
    return this.feetPosition;
  }

  /**
   * Returns whether the body is currently grounded.
   *
   * @returns True when on a floor.
   */
  getIsGrounded(): boolean {
    return this.isGrounded;
  }

  /**
   * Returns whether the body is pushing into a wall this frame.
   *
   * @returns True while blocked against a wall with move intent.
   */
  getIsWallPushing(): boolean {
    return this.isWallPushing;
  }

  /**
   * Copies the last wall contact normal into the target.
   *
   * @param target Destination vector.
   * @returns The target vector.
   */
  copyWallNormalTo(target: THREE.Vector3): THREE.Vector3 {
    return target.copy(this.wallNormal);
  }

  /**
   * Copies the planar move intent direction into the target.
   *
   * @param target Destination vector.
   * @returns The target vector.
   */
  copyMoveIntentTo(target: THREE.Vector3): THREE.Vector3 {
    return target.copy(this.moveIntent);
  }

  /**
   * Copies the current horizontal velocity into the target.
   *
   * @param target Destination vector.
   * @returns The target vector.
   */
  copyHorizontalVelocityTo(target: THREE.Vector3): THREE.Vector3 {
    return target.copy(this.horizontalVelocity);
  }

  /**
   * Copies the full velocity (across and along the up) into the target.
   *
   * @param target Destination vector.
   * @returns The target vector.
   */
  copyVelocityTo(target: THREE.Vector3): THREE.Vector3 {
    return target.copy(this.horizontalVelocity).addScaledVector(this.up, this.verticalVelocity);
  }

  /**
   * Replaces the full velocity, split across and along the up.
   *
   * @param velocity New velocity in world space.
   */
  setVelocity(velocity: THREE.Vector3): void {
    this.verticalVelocity = velocity.dot(this.up);
    this.horizontalVelocity.copy(velocity).addScaledVector(this.up, -this.verticalVelocity);
  }

  /**
   * Returns the body's up direction.
   *
   * @returns Unit up (live reference, do not change).
   */
  getUp(): THREE.Vector3 {
    return this.up;
  }

  /**
   * Returns the acceleration pulling the body while airborne.
   *
   * @returns Acceleration in world space (live reference, change to set it).
   */
  getAcceleration(): THREE.Vector3 {
    return this.acceleration;
  }

  /**
   * Turns the body's up by a rotation. A standing body carries its velocity
   * along (walking over a bend); an airborne one keeps it as it was, so
   * momentum survives the turn. A standing body turns about its feet, an
   * airborne one about its middle (righting under a ceiling swings the feet
   * down instead of the head up into it).
   *
   * @param turn World rotation.
   * @param carryVelocity Whether the velocity turns too.
   * @param aboutMiddle Whether to turn about the middle of the body.
   */
  turnUp(turn: THREE.Quaternion, carryVelocity: boolean, aboutMiddle = false): void {
    const velocity = this.copyVelocityTo(this.scratchVelocity);
    const half = aboutMiddle ? PLAYER_COLLIDER_HEIGHT_METERS / 2 : 0;
    if (carryVelocity) velocity.applyQuaternion(turn);
    this.feetPosition.addScaledVector(this.up, half);
    this.up.applyQuaternion(turn).normalize();
    this.feetPosition.addScaledVector(this.up, -half);
    this.setVelocity(velocity);
  }

  /**
   * Moves the feet to a new spot on the ground (stepping onto another surface).
   *
   * @param feet New feet position.
   */
  placeFeet(feet: THREE.Vector3): void {
    this.viewShift.add(this.feetPosition).sub(feet);
    this.feetPosition.copy(feet);
    this.isGrounded = true;
    this.coyoteTimeRemaining = PLAYER_COYOTE_TIME_SECONDS;
    this.verticalVelocity = 0;
    playerCollisionForgetSafeFeet(this.collisionScratch);
  }

  /**
   * Lets go of the ground so the body falls (gear taken off while standing on a
   * wall, or jumping off a climbed wall).
   */
  detach(): void {
    this.isGrounded = false;
    this.coyoteTimeRemaining = 0;
    this.groundSnapSuppressionTimeRemaining = Math.max(this.groundSnapSuppressionTimeRemaining, 0.1);
  }

  /**
   * Writes where the camera and the character see the feet: the feet, except
   * that a step onto another surface glides over instead of jumping.
   *
   * @param target Destination.
   * @returns The target.
   */
  copyViewFeetTo(target: THREE.Vector3): THREE.Vector3 {
    return target.copy(this.feetPosition).add(this.viewShift);
  }

  /**
   * Holds the body still in the air (a stance took over) or lets it fall.
   *
   * @param feet Feet position while held.
   */
  holdAt(feet: THREE.Vector3): void {
    this.feetPosition.copy(feet);
    this.horizontalVelocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.isGrounded = false;
    this.coyoteTimeRemaining = 0;
  }

  /**
   * Returns whether a stance (climbing, hanging) holds the body.
   *
   * @returns True while holding on.
   */
  getIsHolding(): boolean {
    return this.isHolding;
  }

  /**
   * Returns whether something (the grapple beam) pulled the body at the last
   * step.
   *
   * @returns True while pulled.
   */
  getIsPulled(): boolean {
    return this.isPulled;
  }

  /**
   * Returns whether the jump key was held at the last step.
   *
   * @returns True while Space is held.
   */
  getJumpHeld(): boolean {
    return this.jumpWasHeld;
  }

  /**
   * Faces a world direction across the up at once.
   *
   * @param direction Direction to face.
   */
  faceToward(direction: THREE.Vector3): void {
    this.facingYawRadians = this.yawOf(direction);
  }

  /**
   * Returns the facing yaw of a world direction, measured in the body's frame.
   *
   * @param direction World direction.
   * @returns Yaw in radians.
   */
  yawOf(direction: THREE.Vector3): number {
    const local = this.scratchVelocity.copy(direction).applyQuaternion(this.basisInverse);
    return Math.atan2(local.x, local.z);
  }

  /**
   * Returns the rotation from the world onto the body's frame (the look's
   * gravity frame carried onto the body's up).
   *
   * @returns Rotation (live reference, do not change).
   */
  getBasis(): THREE.Quaternion {
    return this.basis;
  }

  /**
   * Lets a gravity source decide the pull and the up, or plain world gravity.
   *
   * @param gravity Gravity source, or null.
   */
  setGravity(gravity: PlayerBodyGravity | null): void {
    this.gravity = gravity;
  }

  /**
   * Lets a stance take over the motion while it holds on (climbing, ledge
   * hanging), or none.
   *
   * @param stance Stance, or null.
   */
  setStance(stance: PlayerBodyStance | null): void {
    this.stance = stance;
  }

  /**
   * Returns horizontal speed in meters per second for animation blending.
   *
   * @returns Planar speed.
   */
  getPlanarSpeed(): number {
    return this.planarSpeed;
  }

  /**
   * Returns vertical velocity for jump/fall animation selection.
   *
   * @returns Vertical velocity meters per second.
   */
  getVerticalVelocity(): number {
    return this.verticalVelocity;
  }

  /**
   * Holds the body in place facing a direction (playing a keyboard: the
   * movement and jump keys play notes instead), or frees it. Gravity and
   * collision still apply.
   *
   * @param yawRadians Facing yaw, or null to move again.
   */
  lockInPlace(yawRadians: number | null): void {
    this.lockedYawRadians = yawRadians;
  }

  /**
   * Lets something pull the body (the grapple beam), or nothing.
   *
   * @param puller Puller, or null.
   */
  setPull(puller: PlayerBodyPull | null): void {
    this.puller = puller;
  }

  /**
   * Returns the surface the body was pulled to once it arrived near it.
   *
   * @returns Surface, or null when not pulled or still far.
   */
  getPullArrival(): PlayerBodyPullSurface | null {
    return this.isPulled ? (this.puller?.arrival() ?? null) : null;
  }

  /** Has the puller pull the feet onto its surface (the boots latch onto it). */
  latchPull(): void {
    this.puller?.latch();
  }

  /** Has the puller let go (the boots stand on its surface now). */
  letGoOfPull(): void {
    this.puller?.letGo();
    this.isPulled = false;
  }

  /**
   * Returns the body facing yaw used by the third-person avatar.
   *
   * @returns Facing yaw in radians.
   */
  getFacingYawRadians(): number {
    return this.facingYawRadians;
  }

  /**
   * Writes the world direction the body faces (its heading, across its up), the
   * axis an up turned over rolls about so the heading stays.
   *
   * @param target Destination vector.
   * @returns The target vector.
   */
  copyFacingTo(target: THREE.Vector3): THREE.Vector3 {
    const yaw = this.facingYawRadians;
    return target.set(Math.sin(yaw), 0, Math.cos(yaw)).applyQuaternion(this.basis).normalize();
  }

  /**
   * Returns whether the player is holding run (Shift) this frame.
   *
   * @returns True while run is requested.
   */
  getWantsRun(): boolean {
    return this.wantsRun;
  }

  /**
   * Advances movement, jump, gravity, facing, and collision for one frame.
   *
   * @param inputManager Shared keyboard input.
   * @param look Look state for camera-relative move basis.
   * @param world Collision world.
   * @param deltaSeconds Frame delta in seconds.
   * @param lockFacingToLookYaw When true, body facing follows camera yaw (FP).
   */
  update(
    inputManager: ManagerInput,
    look: PlayerLookState,
    world: PlayerCollisionWorld,
    deltaSeconds: number,
    lockFacingToLookYaw: boolean = false,
  ): void {
    this.tickCoyoteTime(deltaSeconds);
    this.tickGroundSnapSuppression(deltaSeconds);
    this.gravity?.prepare(this, world, look, deltaSeconds);
    this.basisRefresh(look);
    if (this.stanceHold(inputManager, world, deltaSeconds)) return this.facingFinish(look, deltaSeconds, true);
    this.applyJumpEdge(inputManager);
    if (!this.isGrounded || this.groundSnapSuppressionTimeRemaining > 0) this.accelerate(deltaSeconds);
    this.buildHorizontalMotion(inputManager, look, deltaSeconds);
    this.applyPull(deltaSeconds);
    this.horizontalDelta.copy(this.horizontalVelocity).multiplyScalar(deltaSeconds);
    const wasStable = this.isGrounded && this.groundSnapSuppressionTimeRemaining <= 0;
    const result = playerCollisionIntegrateStep(
      world,
      this.feetPosition,
      this.horizontalDelta,
      this.verticalVelocity,
      deltaSeconds,
      this.collisionScratch,
      this.moveIntent,
      wasStable,
    );
    this.verticalVelocity = result.verticalVelocity;
    this.isGrounded = result.isGrounded && this.groundSnapSuppressionTimeRemaining <= 0;
    this.isWallPushing = result.isWallPushing;
    this.wallNormal.copy(result.wallNormal);
    this.killHorizontalVelocityIntoWall(result.wallNormal, deltaSeconds);
    if (this.isGrounded) {
      this.coyoteTimeRemaining = PLAYER_COYOTE_TIME_SECONDS;
      this.verticalVelocity = 0;
    }
    if (!this.isPulled && this.stance?.seek(this, world)) this.isHolding = true;
    this.gravity?.settle(this, world);
    this.facingFinish(look, deltaSeconds, lockFacingToLookYaw);
  }

  /**
   * Gives the step to the stance while it holds the body.
   *
   * @param inputManager Keyboard input.
   * @param world Collision world.
   * @param deltaSeconds Step in seconds.
   * @returns True when the stance moved the body this step.
   */
  private stanceHold(inputManager: ManagerInput, world: PlayerCollisionWorld, deltaSeconds: number): boolean {
    this.isHolding = this.stance?.hold(this, inputManager, world, deltaSeconds) ?? false;
    if (this.isHolding) this.jumpWasHeld = playerMovementIsJumpHeld(inputManager);
    return this.isHolding;
  }

  /**
   * Ends a step: the speed for the animation, the facing, then the look's frame
   * eased onto the up (the yaw it hands back turns the facing along).
   *
   * @param look Look state.
   * @param deltaSeconds Step in seconds.
   * @param lockFacingToLookYaw True in first person (a held body keeps its
   *   facing).
   */
  private facingFinish(look: PlayerLookState, deltaSeconds: number, lockFacingToLookYaw: boolean): void {
    this.planarSpeed = this.horizontalVelocity.length();
    if (!this.isHolding) this.updateFacingYaw(look, deltaSeconds, lockFacingToLookYaw);
    const rate = this.isGrounded ? PLAYER_GRAVITY_VIEW_RATE_PER_SECOND : PLAYER_GRAVITY_VIEW_AIR_RATE_PER_SECOND;
    this.facingYawRadians += look.easeFrameToward(this.up, deltaSeconds, rate);
    this.viewShift.multiplyScalar(Math.exp(-PLAYER_GRAVITY_VIEW_RATE_PER_SECOND * deltaSeconds));
    this.basisRefresh(look);
  }

  /**
   * Carries the look's gravity frame onto the body's up.
   *
   * @param look Look state.
   */
  private basisRefresh(look: PlayerLookState): void {
    look.frame.copyBasisFor(this.up, look.copyHorizontalForwardTo(this.scratchHeading), this.basis);
    this.basisInverse.copy(this.basis).invert();
  }

  /**
   * Applies the airborne acceleration, split across and along the up.
   *
   * @param deltaSeconds Step in seconds.
   */
  private accelerate(deltaSeconds: number): void {
    const along = this.acceleration.dot(this.up);
    this.verticalVelocity += along * deltaSeconds;
    this.horizontalVelocity.addScaledVector(this.acceleration, deltaSeconds);
    this.horizontalVelocity.addScaledVector(this.up, -along * deltaSeconds);
  }

  /**
   * Lets the puller change the velocity; while pulled the body is airborne and
   * never snapped to the ground. Space held climbs, and keeps lifting a moment
   * after letting go, so the body clears the ledge it climbed to.
   *
   * @param deltaSeconds Frame delta.
   */
  private applyPull(deltaSeconds: number): void {
    const velocity = this.copyVelocityTo(this.scratchVelocity);
    const climbing = this.jumpWasHeld;
    this.isPulled = this.puller?.pull(this.feetPosition, velocity, this.isGrounded, climbing, deltaSeconds) ?? false;
    if (!this.isPulled) {
      this.climbRemaining = climbing && !this.isGrounded ? Math.max(0, this.climbRemaining - deltaSeconds) : 0;
      if (this.climbRemaining > 0) this.verticalVelocity = playerGrappleClimb(this.verticalVelocity, deltaSeconds);
      return;
    }
    this.climbRemaining = climbing ? PLAYER_GRAPPLE_CLIMB_AFTER_RELEASE_SECONDS : 0;
    this.setVelocity(velocity);
    this.isGrounded = false;
    this.groundSnapSuppressionTimeRemaining = Math.max(this.groundSnapSuppressionTimeRemaining, 0.1);
  }

  /**
   * Counts down the post-jump ground-snap suppression window.
   *
   * @param deltaSeconds Frame delta.
   */
  private tickGroundSnapSuppression(deltaSeconds: number): void {
    if (this.groundSnapSuppressionTimeRemaining <= 0) {
      return;
    }
    this.groundSnapSuppressionTimeRemaining = Math.max(0, this.groundSnapSuppressionTimeRemaining - deltaSeconds);
  }

  /**
   * Removes the into-wall component of planar velocity after wall contact; a
   * pulled body also rubs along the wall, so the pull drags it up the wall
   * instead of swinging it to and fro along it.
   *
   * @param wallNormal Outward wall normal, or zero when no wall.
   * @param deltaSeconds Frame delta.
   */
  private killHorizontalVelocityIntoWall(wallNormal: THREE.Vector3, deltaSeconds: number): void {
    if (wallNormal.lengthSq() < 1e-8) {
      return;
    }
    if (this.isPulled)
      this.horizontalVelocity.multiplyScalar(Math.exp(-PLAYER_GRAPPLE_WALL_FRICTION_PER_SECOND * deltaSeconds));
    const intoWall = this.horizontalVelocity.dot(wallNormal);
    if (intoWall < 0) {
      this.horizontalVelocity.addScaledVector(wallNormal, -intoWall);
    }
  }

  /**
   * Counts down coyote time while airborne.
   *
   * @param deltaSeconds Frame delta.
   */
  private tickCoyoteTime(deltaSeconds: number): void {
    if (this.isGrounded) {
      return;
    }
    this.coyoteTimeRemaining = Math.max(0, this.coyoteTimeRemaining - deltaSeconds);
  }

  /**
   * Starts a jump on the rising edge of Space while grounded or in coyote time.
   *
   * @param inputManager Shared keyboard input.
   */
  private applyJumpEdge(inputManager: ManagerInput): void {
    const jumpHeld = this.lockedYawRadians === null && playerMovementIsJumpHeld(inputManager);
    const canJump = this.isGrounded || this.coyoteTimeRemaining > 0;
    if (jumpHeld && !this.jumpWasHeld && canJump) {
      this.verticalVelocity = PLAYER_JUMP_SPEED_METERS_PER_SECOND;
      this.isGrounded = false;
      this.coyoteTimeRemaining = 0;
      this.groundSnapSuppressionTimeRemaining = 0.1;
    }
    this.jumpWasHeld = jumpHeld;
  }

  /**
   * Builds camera-relative move intent and accelerates planar velocity.
   *
   * @param inputManager Shared keyboard input.
   * @param look Look state for camera yaw basis.
   * @param deltaSeconds Frame delta.
   */
  private buildHorizontalMotion(inputManager: ManagerInput, look: PlayerLookState, deltaSeconds: number): void {
    const axes = this.lockedYawRadians === null ? playerMovementReadAxes(inputManager) : { forward: 0, right: 0 };
    const targetSpeed = playerMovementResolveSpeed(inputManager);
    this.wantsRun = targetSpeed >= PLAYER_RUN_SPEED_METERS_PER_SECOND * 0.9;
    look.copyHorizontalForwardTo(this.scratchForward, this.basis);
    look.copyHorizontalRightTo(this.scratchRight, this.basis);
    this.moveIntent.set(0, 0, 0);
    this.moveIntent.addScaledVector(this.scratchForward, axes.forward);
    this.moveIntent.addScaledVector(this.scratchRight, axes.right);
    if (this.moveIntent.lengthSq() > 1e-8) {
      this.moveIntent.normalize();
      this.scratchTargetVelocity.copy(this.moveIntent).multiplyScalar(targetSpeed);
    } else {
      this.scratchTargetVelocity.set(0, 0, 0);
    }
    this.accelerateHorizontalVelocity(deltaSeconds, targetSpeed);
  }

  /**
   * Accelerates or decelerates planar velocity toward the target velocity. In
   * the air while pulled or faster than a run (flung by the grapple), the
   * momentum is kept: input only steers and the speed drags off slowly.
   *
   * @param deltaSeconds Frame delta.
   * @param targetSpeed Walk or run speed.
   */
  private accelerateHorizontalVelocity(deltaSeconds: number, targetSpeed: number): void {
    const flying = this.isPulled || this.horizontalVelocity.length() > PLAYER_RUN_SPEED_METERS_PER_SECOND;
    if (!this.isGrounded && flying) return this.steerFlight(deltaSeconds, targetSpeed);
    const hasInput = this.scratchTargetVelocity.lengthSq() > 1e-8;
    const rate = this.resolveAccelerationRate(hasInput);
    const maxStep = rate * deltaSeconds;
    this.scratchForward.subVectors(this.scratchTargetVelocity, this.horizontalVelocity);
    const errorLength = this.scratchForward.length();
    if (errorLength <= maxStep || errorLength < 1e-8) {
      this.horizontalVelocity.copy(this.scratchTargetVelocity);
      return;
    }
    this.horizontalVelocity.addScaledVector(this.scratchForward, maxStep / errorLength);
  }

  /**
   * Air control that keeps momentum: speed is added along the move intent only
   * up to the walk or run speed in that direction, and the rest drags slowly.
   *
   * @param deltaSeconds Frame delta.
   * @param targetSpeed Walk or run speed.
   */
  private steerFlight(deltaSeconds: number, targetSpeed: number): void {
    this.horizontalVelocity.multiplyScalar(Math.exp(-PLAYER_GRAPPLE_FLIGHT_DRAG_PER_SECOND * deltaSeconds));
    if (this.moveIntent.lengthSq() < 1e-8) return;
    const along = this.horizontalVelocity.dot(this.moveIntent);
    const add = THREE.MathUtils.clamp(
      targetSpeed - along,
      0,
      PLAYER_AIR_ACCELERATION_METERS_PER_SECOND_SQUARED * deltaSeconds,
    );
    this.horizontalVelocity.addScaledVector(this.moveIntent, add);
  }

  /**
   * Picks grounded or air accel/decel based on input presence.
   *
   * @param hasInput True when a move direction is held.
   * @returns Acceleration magnitude in m/s².
   */
  private resolveAccelerationRate(hasInput: boolean): number {
    if (this.isGrounded) {
      return hasInput
        ? PLAYER_GROUND_ACCELERATION_METERS_PER_SECOND_SQUARED
        : PLAYER_GROUND_DECELERATION_METERS_PER_SECOND_SQUARED;
    }
    return hasInput
      ? PLAYER_AIR_ACCELERATION_METERS_PER_SECOND_SQUARED
      : PLAYER_AIR_DECELERATION_METERS_PER_SECOND_SQUARED;
  }

  /**
   * Updates body facing for hybrid third-person or locked first-person.
   *
   * @param look Camera look state.
   * @param deltaSeconds Frame delta.
   * @param lockFacingToLookYaw True in first-person.
   */
  private updateFacingYaw(look: PlayerLookState, deltaSeconds: number, lockFacingToLookYaw: boolean): void {
    if (this.lockedYawRadians !== null) {
      this.facingYawRadians = this.lockedYawRadians;
      return;
    }
    if (lockFacingToLookYaw) {
      this.facingYawRadians = look.getYawRadians();
      return;
    }
    const targetYaw = this.resolveHybridFacingTargetYaw();
    this.facingYawRadians = approachAngleRadians(
      this.facingYawRadians,
      targetYaw,
      PLAYER_FACING_TURN_RATE_RADIANS_PER_SECOND * deltaSeconds,
    );
  }

  /**
   * Picks hybrid facing from wall hug, velocity, or move intent.
   *
   * Faces into the wall only while actively wall-pushing (into-wall intent).
   * Mere scrape contact while free-walking faces travel so detaching from the
   * wall does not keep a forced wall-facing pose.
   *
   * @returns Target facing yaw in radians.
   */
  private resolveHybridFacingTargetYaw(): number {
    if (this.isWallPushing && this.wallNormal.lengthSq() > 1e-8) {
      return this.yawOf(this.scratchTargetVelocity.copy(this.wallNormal).negate());
    }
    if (this.horizontalVelocity.lengthSq() > 0.04) {
      return this.yawOf(this.horizontalVelocity);
    }
    if (this.moveIntent.lengthSq() > 1e-6) {
      return this.yawOf(this.moveIntent);
    }
    return this.facingYawRadians;
  }
}

/**
 * Moves a yaw angle toward a target by at most maxDelta radians.
 *
 * @param current Current yaw.
 * @param target Target yaw.
 * @param maxDelta Maximum absolute step.
 * @returns Updated yaw.
 */
function approachAngleRadians(current: number, target: number, maxDelta: number): number {
  let delta = target - current;
  while (delta > Math.PI) {
    delta -= Math.PI * 2;
  }
  while (delta < -Math.PI) {
    delta += Math.PI * 2;
  }
  if (Math.abs(delta) <= maxDelta) {
    return target;
  }
  return current + Math.sign(delta) * maxDelta;
}
