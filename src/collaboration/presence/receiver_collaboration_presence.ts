import * as THREE from 'three';
import type { HostCollaborationEditor } from '@/collaboration/host/host_collaboration_editor.js';
import {
  CameraCollaborationPresence,
  type PresenceCollaborationItem,
} from '@/collaboration/presence/camera_collaboration_presence.js';
import {
  CHARACTER_COLLABORATION_MODEL_PLAYER,
  CharacterCollaborationPresence,
  type CharacterCollaborationModel,
} from '@/collaboration/presence/character_collaboration_presence.js';
import { PRESENCE_ID_CHARACTER, type PresenceFrame } from '@/collaboration/shared/presence_frame.js';
import type { MemberCollaborationRoster } from '@/collaboration/sync/member_collaboration_roster.js';
import type { PlayerCharacterHandTargets } from '@/player/character/player_character_hand_targets.js';
import type { PlayerToyHeldKind } from '@/player/toy/player_toy_held.js';
import type { PlayerGravityWire } from '@/player/gravity/player_gravity_remote.js';

/** Clock and frame scheduling of the receiver (replaceable in tests). */
export interface ReceiverCollaborationPresenceOptions {
  now: () => number;
  schedule: (callback: () => void) => void;
  model: CharacterCollaborationModel;
}

/** Default receiver options: performance clock, animation frames, player model. */
export const RECEIVER_COLLABORATION_PRESENCE_DEFAULTS: ReceiverCollaborationPresenceOptions = {
  now: () => performance.now(),
  schedule: (callback) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(callback);
    else setTimeout(callback, 16);
  },
  model: CHARACTER_COLLABORATION_MODEL_PLAYER,
};

/** A member shown as a play-mode character. */
export interface PresenceCollaborationCharacter {
  readonly user: number;
  readonly feet: THREE.Vector3;
  readonly velocity: THREE.Vector3;
}

/**
 * Shows the other members' cameras and characters as editor helpers and
 * interpolates between their updates, animating only while something moves.
 */
export class ReceiverCollaborationPresence {
  private readonly host: HostCollaborationEditor;
  private readonly roster: MemberCollaborationRoster;
  private readonly options: ReceiverCollaborationPresenceOptions;
  private readonly members: Map<number, Map<number, PresenceCollaborationItem>>;
  /** Toy each member holds in play mode, as its toy frames said last. */
  private readonly held: Map<number, PlayerToyHeldKind | null>;
  /** Targets the hands of members playing a toy (a keyboard) follow. */
  private readonly hands = new Map<number, PlayerCharacterHandTargets>();
  /** Anchors of members' hooked grapple beams. */
  private readonly reaches = new Map<number, THREE.Vector3>();
  /** Gear, stance and gravity frame of members not in the default state. */
  private readonly gears = new Map<number, PlayerGravityWire>();
  private scheduled: boolean;

  /**
   * Creates an empty receiver.
   *
   * @param host Editor services.
   * @param roster Member names and colors.
   * @param options Clock, scheduler and character model.
   */
  constructor(
    host: HostCollaborationEditor,
    roster: MemberCollaborationRoster,
    options: ReceiverCollaborationPresenceOptions = RECEIVER_COLLABORATION_PRESENCE_DEFAULTS,
  ) {
    this.host = host;
    this.roster = roster;
    this.options = options;
    this.members = new Map();
    this.held = new Map();
    this.scheduled = false;
  }

  /**
   * Shows the toy (or grapple gun) a member holds on its character (now and
   * whenever it appears).
   *
   * @param user Member id.
   * @param kind Held kind, or null for empty hands.
   */
  holdSet(user: number, kind: PlayerToyHeldKind | null): void {
    if (this.held.get(user) === kind) return;
    this.held.set(user, kind);
    const item = this.members.get(user)?.get(PRESENCE_ID_CHARACTER);
    if (!(item instanceof CharacterCollaborationPresence)) return;
    item.hold(kind);
    this.animate();
  }

  /**
   * Puts a member's character hands on targets (now and whenever it appears),
   * or frees them.
   *
   * @param user Member id.
   * @param hands Hand targets, or null.
   */
  handsSet(user: number, hands: PlayerCharacterHandTargets | null): void {
    if (hands) this.hands.set(user, hands);
    else this.hands.delete(user);
    const item = this.members.get(user)?.get(PRESENCE_ID_CHARACTER);
    if (!(item instanceof CharacterCollaborationPresence)) return;
    item.handsSet(hands);
    this.animate();
  }

  /**
   * Points a member's character at its grapple beam's anchor (now and whenever
   * it appears), or lets go.
   *
   * @param user Member id.
   * @param anchor Anchor, or null.
   */
  reachSet(user: number, anchor: THREE.Vector3 | null): void {
    if (anchor) this.reaches.set(user, anchor);
    else this.reaches.delete(user);
    const item = this.members.get(user)?.get(PRESENCE_ID_CHARACTER);
    if (!(item instanceof CharacterCollaborationPresence)) return;
    item.reachSet(anchor);
    this.animate();
  }

  /**
   * Shows a member's gear, stance and gravity frame on its character (now and
   * whenever it appears), or the default.
   *
   * @param user Member id.
   * @param wire Gear state, or null for the default.
   */
  gearSet(user: number, wire: PlayerGravityWire | null): void {
    if (wire) this.gears.set(user, wire);
    else this.gears.delete(user);
    const item = this.members.get(user)?.get(PRESENCE_ID_CHARACTER);
    if (!(item instanceof CharacterCollaborationPresence)) return;
    item.gearSet(wire);
    this.animate();
  }

  /**
   * Flickers a member's missed grapple shot from its character's gun.
   *
   * @param user Member id.
   * @param end End of the flicker.
   */
  missSet(user: number, end: THREE.Vector3): void {
    const item = this.members.get(user)?.get(PRESENCE_ID_CHARACTER);
    if (!(item instanceof CharacterCollaborationPresence)) return;
    item.miss(end);
    this.animate();
  }

  /**
   * Applies a member's latest presence; entries missing from it disappear.
   *
   * @param frame Decoded frame.
   */
  frame(frame: PresenceFrame): void {
    if (this.roster.get(frame.sender) === undefined) return;
    const items = this.members.get(frame.sender) ?? new Map<number, PresenceCollaborationItem>();
    const now = this.options.now();
    const ids = new Set(frame.entries.map((entry) => entry.id));
    [...items.keys()].filter((id) => !ids.has(id)).forEach((id) => this.itemRemove(items, id));
    frame.entries.forEach((entry) => {
      const item = items.get(entry.id) ?? this.itemCreate(frame.sender, entry.id, items);
      item.target(entry, now);
    });
    if (items.size > 0) this.members.set(frame.sender, items);
    else this.members.delete(frame.sender);
    this.animate();
  }

  /**
   * Removes everything a member showed.
   *
   * @param user Member id.
   */
  memberLeft(user: number): void {
    this.held.delete(user);
    this.reaches.delete(user);
    this.gears.delete(user);
    const items = this.members.get(user);
    if (items === undefined) return;
    [...items.keys()].forEach((id) => this.itemRemove(items, id));
    this.members.delete(user);
  }

  /** Removes all remote presence. */
  clear(): void {
    [...this.members.keys()].forEach((user) => this.memberLeft(user));
  }

  /**
   * Lists the members shown as play-mode characters, with their shown feet and
   * smoothed velocity.
   *
   * @returns Characters.
   */
  characters(): PresenceCollaborationCharacter[] {
    const characters: PresenceCollaborationCharacter[] = [];
    this.members.forEach((items, user) => {
      const item = items.get(PRESENCE_ID_CHARACTER);
      if (!(item instanceof CharacterCollaborationPresence)) return;
      characters.push({
        user,
        feet: item.copyFeetTo(new THREE.Vector3()),
        velocity: item.copyVelocityTo(new THREE.Vector3()),
      });
    });
    return characters;
  }

  /**
   * Returns the helper objects shown for a member.
   *
   * @param user Member id.
   * @returns Objects keyed by entry id.
   */
  objectsOf(user: number): Map<number, PresenceCollaborationItem['object']> {
    const items = this.members.get(user) ?? new Map<number, PresenceCollaborationItem>();
    return new Map([...items].map(([id, item]) => [id, item.object]));
  }

  /**
   * Creates and shows one item.
   *
   * @param user Member id.
   * @param id Entry id.
   * @param items Member items.
   * @returns New item.
   */
  private itemCreate(
    user: number,
    id: number,
    items: Map<number, PresenceCollaborationItem>,
  ): PresenceCollaborationItem {
    const name = this.roster.nameOf(user);
    const color = this.roster.colorOf(user);
    const item =
      id === PRESENCE_ID_CHARACTER
        ? new CharacterCollaborationPresence(name, color, this.options.model)
        : new CameraCollaborationPresence(name, color);
    if (item instanceof CharacterCollaborationPresence) item.hold(this.held.get(user) ?? null);
    if (item instanceof CharacterCollaborationPresence) item.handsSet(this.hands.get(user) ?? null);
    if (item instanceof CharacterCollaborationPresence) item.reachSet(this.reaches.get(user) ?? null);
    if (item instanceof CharacterCollaborationPresence) item.gearSet(this.gears.get(user) ?? null);
    items.set(id, item);
    this.host.helperAdd(item.object);
    return item;
  }

  /**
   * Hides and frees one item.
   *
   * @param items Member items.
   * @param id Entry id.
   */
  private itemRemove(items: Map<number, PresenceCollaborationItem>, id: number): void {
    const item = items.get(id);
    if (item === undefined) return;
    this.host.helperRemove(item.object);
    item.dispose();
    items.delete(id);
  }

  /** Runs interpolation frames until nothing moves. */
  private animate(): void {
    if (this.scheduled) return;
    this.scheduled = true;
    this.options.schedule(() => {
      this.scheduled = false;
      const now = this.options.now();
      let moving = false;
      this.members.forEach((items) => items.forEach((item) => (moving = item.update(now) || moving)));
      if (moving) this.animate();
    });
  }
}
