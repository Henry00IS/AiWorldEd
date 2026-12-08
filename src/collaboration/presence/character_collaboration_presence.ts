import * as THREE from 'three';
import { BodyCollaborationPresence } from '@/collaboration/presence/body_collaboration_presence.js';
import type { PresenceCollaborationItem } from '@/collaboration/presence/camera_collaboration_presence.js';
import {
  lookCollaborationPresenceDecode,
  lookCollaborationPresenceMotion,
  type MotionCollaborationPresence,
} from '@/collaboration/presence/look_collaboration_presence.js';
import { NametagCollaborationPresence } from '@/collaboration/presence/nametag_collaboration_presence.js';
import { PoseCollaborationPresence } from '@/collaboration/presence/pose_collaboration_presence.js';
import {
  SoundCollaborationPresence,
  type SoundCollaborationPresenceKind,
  type SoundCollaborationPresenceSink,
} from '@/collaboration/presence/sound_collaboration_presence.js';
import { presenceCollaborationTag } from '@/collaboration/presence/tag_collaboration_presence.js';
import type { PresenceEntry } from '@/collaboration/shared/presence_frame.js';
import { NotificationGlobal } from '@/audio/notification/notification_global.js';
import { PlayerCharacterAnimator } from '@/player/character/player_character_animator.js';
import { playerCharacterLookApply, playerCharacterLookDistribute } from '@/player/character/player_character_look.js';
import { playerCharacterBuildRig, type PlayerCharacterRig } from '@/player/character/player_character_rig.js';
import type { PlayerCharacterHandTargets } from '@/player/character/player_character_hand_targets.js';
import { PlayerToyHeld, type PlayerToyHeldKind } from '@/player/toy/player_toy_held.js';
import {
  playerCharacterEnsureModelLoaded,
  playerCharacterIsModelReady,
} from '@/player/character/player_character_model_loader.js';
import { PLAYER_CHARACTER_ROOM_TINT, playerCharacterApplyRoomTint } from '@/player/character/player_character_tint.js';
import { playerCharacterCopyRightHand } from '@/player/character/player_character_rig.js';
import { PlayerGrappleBeam } from '@/player/grapple/player_grapple_beam.js';
import { PLAYER_GRAPPLE_VOLUME } from '@/player/grapple/player_grapple_constants.js';
import { PlayerGrappleSound } from '@/player/grapple/player_grapple_sound.js';
import { playerGrappleHand } from '@/player/grapple/player_grapple.js';
import {
  PlayerCharacterFrameHands,
  PlayerCharacterGravityPivot,
} from '@/player/character/player_character_gravity_pivot.js';
import {
  PLAYER_CHARACTER_HOLD_HANDS_GRIP_SPEED,
  PlayerCharacterHoldHands,
} from '@/player/character/player_character_hold_hands.js';
import { debugMenuPresenceTrace } from '@/ui/debug_menu/debug_menu_presence_trace.js';
import { GravityCollaborationPresence } from '@/collaboration/presence/gravity_collaboration_presence.js';
import { PlayerCharacterGearWear } from '@/player/character/player_character_gear_wear.js';
import { playerGravityWireFromPresence, type PlayerGravityWire } from '@/player/gravity/player_gravity_wire.js';
import { PLAYER_GRAVITY_GEAR_DEFAULT, type PlayerGravityGear } from '@/player/gravity/player_gravity_gear.js';
import type { PlayerStanceKind } from '@/player/stance/player_stance_kind.js';

export const CHARACTER_COLLABORATION_PRESENCE_TINT = PLAYER_CHARACTER_ROOM_TINT;
export const characterCollaborationTint = playerCharacterApplyRoomTint;

/** Height of the name tag anchor above the feet. */
const CHARACTER_COLLABORATION_PRESENCE_TAG_HEIGHT = 1.9;
/** Longest animation step, in seconds (after a stall the pose catches up). */
const CHARACTER_COLLABORATION_PRESENCE_STEP_SECONDS = 0.1;
/** How long the limbs keep animating after the body came to rest. */
const CHARACTER_COLLABORATION_PRESENCE_SETTLE_MS = 600;
/** Motion flags kept for the delayed timeline. */
const CHARACTER_COLLABORATION_PRESENCE_FLAGS_KEPT = 16;
const UP = new THREE.Vector3(0, 1, 0);

/** Source of the shared character model. */
export interface CharacterCollaborationModel {
  /**
   * Returns true when build can run.
   *
   * @returns Ready state.
   */
  ready(): boolean;
  /**
   * Loads the model once.
   *
   * @returns Load promise.
   */
  load(): Promise<unknown>;
  /**
   * Clones the model (sharing geometry and materials with the template).
   *
   * @returns Clone rig.
   */
  build(): PlayerCharacterRig;
}

/** The play-mode character model, loaded only when a remote player shows up. */
export const CHARACTER_COLLABORATION_MODEL_PLAYER: CharacterCollaborationModel = {
  ready: playerCharacterIsModelReady,
  load: () => playerCharacterEnsureModelLoaded(),
  build: () => playerCharacterBuildRig(),
};

/**
 * Plays a remote character's sound through the editor audio.
 *
 * @param kind Footstep, jump or landing.
 * @param x World X.
 * @param y World Y.
 * @param z World Z.
 * @param strength Planar speed for steps, fall speed for landings.
 */
const characterCollaborationSound: SoundCollaborationPresenceSink = (kind, x, y, z, strength) =>
  NotificationGlobal.onRemotePlayerSound(kind, x, y, z, strength);

/**
 * A remote member in play mode: a clone of the character tinted in their color
 * (own material copies, the shared template is never touched) with a name tag
 * above the head. It runs the same animation as the own character (walk, run,
 * idle, wall push, jump, fall, land) from the smoothed motion and the motion
 * flags, faces where the member's body faces, turns head, neck and back toward
 * where they look, and makes their footsteps, jumps and landings heard. With
 * gravity gear it animates upright in the member's gravity frame and is turned
 * onto the wall or ceiling walked on (metal boots clang; climbing gloves show
 * with the climbing kit), and its hands hold the ledge or the wall it hangs on
 * or climbs. All of it costs nothing until a member enters play mode.
 */
export class CharacterCollaborationPresence implements PresenceCollaborationItem {
  readonly object: THREE.Group;
  private readonly body: THREE.Group;
  private readonly tag: NametagCollaborationPresence;
  private readonly pose: PoseCollaborationPresence;
  private readonly motion: BodyCollaborationPresence;
  private readonly animator: PlayerCharacterAnimator;
  private readonly sound: SoundCollaborationPresence;
  private readonly flags: { time: number; flags: number }[];
  private rig: PlayerCharacterRig | null;
  private teleported: boolean;
  private updated: number;
  private settleUntil: number;
  private clock: number;
  private lookYaw: number;
  private lookPitch: number;
  private bodyYaw: number;
  private readonly materials: THREE.Material[];
  private readonly color: number;
  private readonly held: PlayerToyHeld;
  private disposed: boolean;
  private hands: PlayerCharacterHandTargets | null = null;
  private reach: THREE.Vector3 | null = null;
  private readonly missEnd = new THREE.Vector3();
  private readonly beam: PlayerGrappleBeam;
  private readonly beamSound: PlayerGrappleSound;
  private readonly hand = new THREE.Vector3();
  private readonly pivot = new PlayerCharacterGravityPivot();
  private readonly frameHands = new PlayerCharacterFrameHands(this.pivot);
  private readonly holdHands: PlayerCharacterHoldHands;
  private readonly frameShown = new THREE.Quaternion();
  private readonly gravity = new GravityCollaborationPresence();
  private readonly gravityShown = {
    gear: PLAYER_GRAVITY_GEAR_DEFAULT,
    stance: 'none' as PlayerStanceKind,
    frame: this.frameShown,
  };
  private readonly frameReach = new THREE.Vector3();
  private readonly frameFeet = new THREE.Vector3();
  private readonly soundPoint = new THREE.Vector3();
  private readonly traced = new THREE.Vector3();
  private readonly tracedLast = new THREE.Vector3();
  private gear: PlayerGravityGear = PLAYER_GRAVITY_GEAR_DEFAULT;
  private stance: PlayerStanceKind = 'none';
  private wear: PlayerCharacterGearWear | null = null;

  /**
   * Creates the character; the body appears once the model is loaded.
   *
   * @param name Display name.
   * @param color Member color.
   * @param model Character model source.
   * @param sound Receives footsteps, hands taking hold, jumps and landings.
   */
  constructor(
    name: string,
    color: number,
    model: CharacterCollaborationModel,
    sound: SoundCollaborationPresenceSink = characterCollaborationSound,
  ) {
    this.object = new THREE.Group();
    this.object.name = `Presence character ${name}`;
    this.body = new THREE.Group();
    this.pose = new PoseCollaborationPresence();
    this.tag = new NametagCollaborationPresence(name, color, { world: 0.12, pixels: 8, base: this.pose.position });
    this.motion = new BodyCollaborationPresence();
    this.sound = new SoundCollaborationPresence((kind, x, y, z, strength) =>
      this.soundAt(sound, kind, x, y, z, strength),
    );
    this.animator = new PlayerCharacterAnimator((x, y, z, speed) => this.sound.step(x, y, z, speed, this.clock));
    this.holdHands = new PlayerCharacterHoldHands((at) =>
      sound('step', at.x, at.y, at.z, PLAYER_CHARACTER_HOLD_HANDS_GRIP_SPEED),
    );
    this.flags = [];
    this.rig = null;
    this.teleported = true;
    this.updated = Number.NaN;
    this.settleUntil = 0;
    this.clock = 0;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.bodyYaw = 0;
    this.materials = [];
    this.color = color;
    this.held = new PlayerToyHeld(presenceCollaborationTag);
    this.disposed = false;
    this.beam = new PlayerGrappleBeam({
      helperAdd: (object) => {
        presenceCollaborationTag(object);
        this.object.add(object);
      },
      helperRemove: (object) => this.object.remove(object),
    });
    this.beamSound = new PlayerGrappleSound(undefined, PLAYER_GRAPPLE_VOLUME.others, true);
    this.pivot.group.add(this.body);
    this.object.add(this.pivot.group, this.tag.sprite);
    presenceCollaborationTag(this.object);
    this.bodyLoad(model);
  }

  /**
   * Sets the received feet position, facing, look, motion flags, gear, stance
   * and gravity frame. Only a first or teleported state is placed at once;
   * otherwise the next update places the body. Placing here would drop what the
   * update added after placing (the lean of a body hanging on or climbing a
   * wall), and the editor draws before the presence update in a frame, so the
   * body would jump 22 cm off the wall for one frame per packet.
   *
   * @param entry Decoded entry.
   * @param now Current time in milliseconds.
   */
  target(entry: PresenceEntry, now: number): void {
    const position = new THREE.Vector3(...entry.position);
    if (this.pose.isTeleport(position, now)) this.teleported = true;
    this.flags.push({ time: now, flags: entry.fov });
    if (this.flags.length > CHARACTER_COLLABORATION_PRESENCE_FLAGS_KEPT) this.flags.shift();
    this.pose.target(position, new THREE.Quaternion(...entry.quaternion), now);
    const wire = playerGravityWireFromPresence(entry.gravity);
    debugMenuPresenceTrace.packet(this.object.name, now, position, entry.fov, wire?.stance ?? 'none');
    if (!this.teleported) return this.gravity.push(wire, this.pose.getNewestTime(now));
    this.gravityStart(wire, now);
    this.place();
  }

  /**
   * Advances interpolation, the animation and the sounds (driven by the
   * smoothed motion, so walking and turning follow the same path as the body).
   *
   * @param now Current time in milliseconds.
   * @returns True while still moving or the limbs are still settling.
   */
  update(now: number): boolean {
    const moving = this.pose.update(now);
    const delta = Number.isNaN(this.updated) ? 0 : Math.max(0, now - this.updated) / 1000;
    this.updated = now;
    this.clock = now;
    const turning = this.gravityFollow(now);
    const motion = this.motionAt(now - this.pose.getDelay());
    if (this.teleported) this.teleport(now);
    this.placeBegin();
    this.motion.update(this.frameFeet, this.bodyYaw, motion, delta);
    const feet = this.frameFeet;
    this.sound.update(now, motion.grounded, feet.x, feet.y, feet.z, this.motion.getRawVerticalVelocity());
    this.animate(delta);
    this.placeEnd();
    if (debugMenuPresenceTrace.isEnabled()) this.traceFrame(now);
    const beam = this.beamUpdate(delta);
    const active = moving || turning || this.motion.getPlanarSpeed() > 0 || !motion.grounded || motion.wallPushing;
    if (active) this.settleUntil = now + CHARACTER_COLLABORATION_PRESENCE_SETTLE_MS;
    return active || beam || this.hands !== null || this.stance !== 'none' || now < this.settleUntil;
  }

  /**
   * Logs the drawn body of this frame to the opt-in trace.
   *
   * @param now Frame time in milliseconds.
   */
  private traceFrame(now: number): void {
    const body = this.body.getWorldPosition(this.traced);
    const step = body.distanceTo(this.tracedLast);
    this.tracedLast.copy(body);
    const state = `stance ${this.stance} gear ${this.gear} anim ${this.animation()}`;
    debugMenuPresenceTrace.frame(this.object.name, now, body, step, state);
  }

  /**
   * Shows a first or teleported state at once, forgetting the timeline.
   *
   * @param wire Received state, or null for the default one.
   * @param now Current time in milliseconds.
   */
  private gravityStart(wire: PlayerGravityWire | null, now: number): void {
    this.gravity.reset(wire, this.pose.getNewestTime(now));
    this.gravityFollow(now);
  }

  /**
   * Shows the gear, stance and gravity frame the member had at the time the
   * pose is shown for.
   *
   * @param now Current time in milliseconds.
   * @returns True while the frame may still turn.
   */
  private gravityFollow(now: number): boolean {
    const shown = this.gravityShown;
    const gear = shown.gear;
    const turning = this.gravity.sample(now - this.pose.getDelay(), shown);
    this.gear = shown.gear;
    this.stance = shown.stance;
    if (gear !== shown.gear) this.wear?.wear(this.gear);
    return turning;
  }

  /**
   * Returns the shown stance.
   *
   * @returns Stance.
   */
  getStance(): PlayerStanceKind {
    return this.stance;
  }

  /**
   * Returns the shown gear.
   *
   * @returns Gear.
   */
  getGear(): PlayerGravityGear {
    return this.gear;
  }

  /**
   * Copies the shown gravity frame (rotation from the frame to the world).
   *
   * @param target Destination.
   * @returns The target.
   */
  copyFrameTo(target: THREE.Quaternion): THREE.Quaternion {
    return target.copy(this.frameShown);
  }

  /**
   * Starts afresh after a teleport: motion, animation, frame-space feet and a
   * quiet time.
   *
   * @param now Current time in milliseconds.
   */
  private teleport(now: number): void {
    this.teleported = false;
    this.motion.reset();
    this.animator.reset();
    this.pivot.reset();
    this.gravityFollow(now);
    this.sound.teleport(now + this.pose.getDelay());
  }

  /**
   * Animates the character upright in its gravity frame: the gait, the hands on
   * a held edge, wall or keyboard, the look and the held toy.
   *
   * @param deltaSeconds Frame time.
   */
  private animate(deltaSeconds: number): void {
    const reach = this.reach ? this.pivot.toFramePoint(this.reach, this.frameReach) : null;
    this.animator.setReach(reach);
    this.animator.setHandTargets(
      this.holdHands.update(this.body, this.stance, deltaSeconds) ?? this.frameHands.of(this.hands),
    );
    this.animator.setLegsFree(this.stance !== 'none');
    if (!this.rig) return;
    this.animator.update(
      this.rig.root,
      this.motion,
      Math.min(deltaSeconds, CHARACTER_COLLABORATION_PRESENCE_STEP_SECONDS),
    );
    this.animator.pose(this.rig, this.motion, (rig) =>
      playerCharacterLookApply(rig, playerCharacterLookDistribute(this.lookYaw, this.lookPitch)),
    );
    this.held.update(this.rig, reach);
  }

  /**
   * Plays a sound raised in the gravity frame where it is in the world; steps
   * clang while metal boots are worn.
   *
   * @param sink Receives the sound in the world.
   * @param kind Sound kind.
   * @param x Frame X.
   * @param y Frame Y.
   * @param z Frame Z.
   * @param strength Planar speed for steps, fall speed for landings.
   */
  private soundAt(
    sink: SoundCollaborationPresenceSink,
    kind: SoundCollaborationPresenceKind,
    x: number,
    y: number,
    z: number,
    strength: number,
  ): void {
    const world = this.pivot.toWorldPoint(this.soundPoint.set(x, y, z), this.soundPoint);
    sink(kind === 'step' && this.gear === 'boots' ? 'clang' : kind, world.x, world.y, world.z, strength);
  }

  /**
   * Current animation state (idle, walk, run, wall push, jump, fall, land).
   *
   * @returns State id.
   */
  animation(): string {
    return this.animator.getState();
  }

  /**
   * Copies the shown feet position.
   *
   * @param target Destination.
   * @returns The target.
   */
  copyFeetTo(target: THREE.Vector3): THREE.Vector3 {
    return target.copy(this.pose.position);
  }

  /**
   * Copies the smoothed velocity of the shown body (from the interpolated
   * feet).
   *
   * @param target Destination.
   * @returns The target, in meters per second.
   */
  copyVelocityTo(target: THREE.Vector3): THREE.Vector3 {
    this.motion.copyHorizontalVelocityTo(target);
    target.y = this.motion.getRawVerticalVelocity();
    return target.applyQuaternion(this.frameShown);
  }

  /**
   * Current look relative to the body, as shown.
   *
   * @returns Yaw and pitch in radians.
   */
  look(): { yaw: number; pitch: number } {
    return { yaw: this.lookYaw, pitch: this.lookPitch };
  }

  /**
   * Shows the toy (or the grapple gun) the member holds in its right hand.
   *
   * @param kind Held kind, or null for empty hands.
   */
  hold(kind: PlayerToyHeldKind | null): void {
    this.held.set(this.rig, kind, this.color);
  }

  /**
   * Puts the hands on targets (keys of a keyboard the member plays), or frees
   * them; the character keeps animating while they are set.
   *
   * @param hands Hand targets, or null.
   */
  handsSet(hands: PlayerCharacterHandTargets | null): void {
    this.hands = hands;
  }

  /**
   * Hooks the member's grapple beam on an anchor (the right arm reaches for it,
   * the beam leaves the hand and zaps, quieter than the own), or lets go.
   *
   * @param anchor Anchor, or null.
   */
  reachSet(anchor: THREE.Vector3 | null): void {
    if (anchor && !(this.reach && anchor.equals(this.reach))) {
      this.beam.hook(anchor);
      this.beamSound.place(this.copyHandTo(this.hand));
      this.beamSound.hook();
    }
    if (!anchor && this.reach) {
      this.beam.hide();
      this.beamSound.release();
    }
    this.reach = anchor?.clone() ?? null;
  }

  /**
   * Flickers a missed shot from the gun out to its end, with the fizz (quieter
   * than the own).
   *
   * @param end End of the flicker.
   */
  miss(end: THREE.Vector3): void {
    this.beam.fizzle(this.copyHandTo(this.hand), this.missEnd.copy(end));
    this.beamSound.place(this.hand);
    this.beamSound.miss();
  }

  /**
   * Copies where the beam leaves the character: the muzzle of the gun in its
   * hand, or its right hand, as shown.
   *
   * @param target Destination.
   * @returns The target.
   */
  copyHandTo(target: THREE.Vector3): THREE.Vector3 {
    if (this.held.copyMuzzleTo(target)) return target;
    if (!this.rig || !playerCharacterCopyRightHand(this.rig, target))
      playerGrappleHand(this.pose.position, this.bodyYaw, target);
    return target;
  }

  /**
   * Returns the toy shown in the hand.
   *
   * @returns Kind, or null.
   */
  holding(): PlayerToyHeldKind | null {
    return this.held.getKind();
  }

  /** Frees the tinted materials and the tag; shared geometry stays. */
  dispose(): void {
    this.disposed = true;
    this.held.clear();
    this.wear?.dispose();
    this.wear = null;
    this.beam.dispose();
    this.beamSound.dispose();
    this.animator.dispose();
    this.materials.splice(0).forEach((material) => material.dispose());
    this.body.traverse((child) => {
      if (child instanceof THREE.SkinnedMesh) child.skeleton.dispose();
    });
    this.tag.dispose();
  }

  /**
   * Draws the hooked beam (or a missed shot's flicker) from the hand as shown
   * this frame, and plays the hum there.
   *
   * @param deltaSeconds Frame time.
   * @returns True while the beam is drawn.
   */
  private beamUpdate(deltaSeconds: number): boolean {
    if (this.reach) {
      this.beam.show(this.copyHandTo(this.hand), this.reach);
      this.beamSound.place(this.hand);
      this.beamSound.pulling(Math.hypot(this.motion.getPlanarSpeed(), this.motion.getRawVerticalVelocity()));
    } else if (this.beam.isShown()) this.beam.follow(this.copyHandTo(this.hand), this.missEnd);
    return this.beam.update(deltaSeconds) || this.reach !== null;
  }

  /**
   * Motion flags shown at a time: the newest received at or before it.
   *
   * @param time Render time in milliseconds.
   * @returns Motion state.
   */
  private motionAt(time: number): MotionCollaborationPresence {
    while (this.flags.length > 1 && (this.flags[1]?.time ?? Number.POSITIVE_INFINITY) <= time) this.flags.shift();
    return lookCollaborationPresenceMotion(this.flags[0]?.flags ?? 0);
  }

  /** Places the body at the shown feet and facing, on the surface walked on. */
  private place(): void {
    this.placeBegin();
    this.placeEnd();
  }

  /**
   * Stands the body upright at the shown feet in its gravity frame, turned to
   * the shown body facing (the look goes to the head, not the whole body), and
   * puts the tag above the head along the frame's up.
   */
  private placeBegin(): void {
    const look = lookCollaborationPresenceDecode(this.pose.quaternion);
    this.lookYaw = look.yaw;
    this.lookPitch = look.pitch;
    this.bodyYaw = look.bodyYaw;
    this.frameFeet.copy(this.pivot.begin(this.pose.position, this.frameShown));
    this.body.position.copy(this.frameFeet);
    this.body.rotation.set(0, look.bodyYaw, 0);
    const up = this.tag.anchor.copy(UP).applyQuaternion(this.frameShown);
    up.multiplyScalar(CHARACTER_COLLABORATION_PRESENCE_TAG_HEIGHT).add(this.pose.position);
  }

  /** Turns the posed body onto the surface walked on. */
  private placeEnd(): void {
    this.pivot.end();
    this.object.updateMatrixWorld(true);
  }

  /**
   * Adds the tinted clone now or after the model loads.
   *
   * @param model Character model source.
   */
  private bodyLoad(model: CharacterCollaborationModel): void {
    if (model.ready()) {
      this.bodyBuild(model);
      return;
    }
    model.load().then(
      () => this.bodyBuild(model),
      () => undefined,
    );
  }

  /**
   * Clones, tints and tags the character.
   *
   * @param model Character model source.
   */
  private bodyBuild(model: CharacterCollaborationModel): void {
    if (this.disposed || !model.ready()) return;
    const rig = model.build();
    this.materials.push(...characterCollaborationTint(rig.root, this.color));
    rig.root.traverse((child) => (child.frustumCulled = false));
    presenceCollaborationTag(rig.root);
    this.body.add(rig.root);
    this.rig = rig;
    this.held.set(rig, this.held.getKind(), this.color);
    this.wear = new PlayerCharacterGearWear(rig, presenceCollaborationTag, this.gear);
    this.animator.reset();
    this.place();
  }
}
