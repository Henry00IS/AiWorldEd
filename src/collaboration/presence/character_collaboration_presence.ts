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
 * where they look, and makes their footsteps, jumps and landings heard. All of
 * it costs nothing until a member enters play mode.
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

  /**
   * Creates the character; the body appears once the model is loaded.
   *
   * @param name Display name.
   * @param color Member color.
   * @param model Character model source.
   * @param sound Receives footsteps, jumps and landings.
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
    this.tag = new NametagCollaborationPresence(name, color, { world: 0.12, pixels: 8, base: this.body.position });
    this.pose = new PoseCollaborationPresence();
    this.motion = new BodyCollaborationPresence();
    this.sound = new SoundCollaborationPresence(sound);
    this.animator = new PlayerCharacterAnimator((x, y, z, speed) => this.sound.step(x, y, z, speed, this.clock));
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
    this.object.add(this.body, this.tag.sprite);
    presenceCollaborationTag(this.object);
    this.bodyLoad(model);
  }

  /**
   * Sets the received feet position, facing, look and motion flags.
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
    this.place();
    const motion = this.motionAt(now - this.pose.getDelay());
    if (this.teleported) {
      this.teleported = false;
      this.motion.reset();
      this.animator.reset();
      this.sound.teleport(now + this.pose.getDelay());
    }
    this.motion.update(this.pose.position, this.bodyYaw, motion, delta);
    const position = this.pose.position;
    this.sound.update(now, motion.grounded, position.x, position.y, position.z, this.motion.getRawVerticalVelocity());
    if (this.rig) {
      const step = Math.min(delta, CHARACTER_COLLABORATION_PRESENCE_STEP_SECONDS);
      this.animator.update(this.rig.root, this.motion, step);
      this.animator.pose(this.rig, this.motion, (rig) =>
        playerCharacterLookApply(rig, playerCharacterLookDistribute(this.lookYaw, this.lookPitch)),
      );
      this.held.update(this.rig, this.reach);
    }
    const beam = this.beamUpdate(delta);
    const active = moving || this.motion.getPlanarSpeed() > 0 || !motion.grounded || motion.wallPushing;
    if (active) this.settleUntil = now + CHARACTER_COLLABORATION_PRESENCE_SETTLE_MS;
    return active || beam || this.hands !== null || now < this.settleUntil;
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
    return target;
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
    this.animator.setHandTargets(hands);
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
    this.animator.setReach(this.reach);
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

  /**
   * Places the body at the shown feet, turned to the shown body facing (the
   * look goes to the head, not the whole body), and the tag above it.
   */
  private place(): void {
    const look = lookCollaborationPresenceDecode(this.pose.quaternion);
    this.lookYaw = look.yaw;
    this.lookPitch = look.pitch;
    this.bodyYaw = look.bodyYaw;
    this.body.position.copy(this.pose.position);
    this.body.rotation.set(0, look.bodyYaw, 0);
    this.tag.anchor.copy(this.pose.position).setY(this.pose.position.y + CHARACTER_COLLABORATION_PRESENCE_TAG_HEIGHT);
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
    this.animator.reset();
    this.place();
  }
}
