import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  CharacterCollaborationPresence,
  type CharacterCollaborationModel,
} from '@/collaboration/presence/character_collaboration_presence.js';
import {
  lookCollaborationPresenceEncode,
  lookCollaborationPresenceFlags,
} from '@/collaboration/presence/look_collaboration_presence.js';
import { PRESENCE_ID_CHARACTER, type PresenceEntry } from '@/collaboration/shared/presence_frame.js';
import { playerGravityWireToPresence, type PlayerGravityWire } from '@/player/gravity/player_gravity_wire.js';
import type { PlayerStanceKind } from '@/player/stance/player_stance_kind.js';

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Model without bones whose only mesh is the probe the tests read. */
const model: CharacterCollaborationModel = {
  ready: () => true,
  load: () => Promise.resolve(),
  build: () => {
    const root = new THREE.Group();
    const probe = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    probe.name = 'probe';
    root.add(probe);
    return { root, bones: new Map(), restLocalQuaternions: new Map() };
  },
};

/** What a remote member's client sends at one time. */
interface Truth {
  position: THREE.Vector3;
  yaw: number;
  grounded: boolean;
  wire: PlayerGravityWire;
}

/** One rendered frame of the character. */
interface Frame {
  now: number;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  stance: PlayerStanceKind;
}

const PACKET_MS = 200;
const FRAME_MS = 1000 / 60;
const AXIS_X = new THREE.Vector3(1, 0, 0);

/**
 * Builds the character entry of a truth.
 *
 * @param truth Sent state.
 * @returns Entry.
 */
function entryOf(truth: Truth): PresenceEntry {
  const q = lookCollaborationPresenceEncode(truth.yaw, truth.yaw, 0, new THREE.Quaternion());
  const gravity = playerGravityWireToPresence(truth.wire);
  return {
    id: PRESENCE_ID_CHARACTER,
    position: [truth.position.x, truth.position.y, truth.position.z],
    quaternion: [q.x, q.y, q.z, q.w],
    fov: lookCollaborationPresenceFlags({ grounded: truth.grounded, wallPushing: false, running: false }),
    ...(gravity ? { gravity } : {}),
  };
}

/**
 * Drives a remote character: packets at 5 Hz from a continuous truth, frames at
 * 60 Hz, and records what is drawn.
 *
 * @param seconds Duration.
 * @param truth Continuous state of the sender at a time in seconds.
 * @returns The character, its frames and its render delay in milliseconds.
 */
function drive(
  seconds: number,
  truth: (t: number) => Truth,
): { character: CharacterCollaborationPresence; frames: Frame[]; delay: () => number } {
  const character = new CharacterCollaborationPresence('Cy', 0x44aaff, model, () => undefined);
  const probe = (): THREE.Object3D => {
    let found: THREE.Object3D | null = null;
    character.object.traverse((child) => {
      if (child.name === 'probe') found = child;
    });
    return found as unknown as THREE.Object3D;
  };
  const delay = (): number => (character as unknown as { pose: { getDelay: () => number } }).pose.getDelay();
  const frames: Frame[] = [];
  let nextPacket = 0;
  for (let now = 0; now <= seconds * 1000; now += FRAME_MS) {
    if (now >= nextPacket) {
      character.target(entryOf(truth(now / 1000)), now);
      nextPacket += PACKET_MS;
    }
    character.update(now);
    const shown = probe();
    frames.push({
      now,
      position: shown.getWorldPosition(new THREE.Vector3()),
      quaternion: shown.getWorldQuaternion(new THREE.Quaternion()),
      stance: character.getStance(),
    });
  }
  return { character, frames, delay };
}

/**
 * Builds a gravity wire.
 *
 * @param angle Roll of the frame about the X axis.
 * @param stance Stance.
 * @param gear Gear.
 * @returns Wire state.
 */
function wire(angle: number, stance: PlayerStanceKind = 'none', gear: 'boots' | 'climb' = 'boots'): PlayerGravityWire {
  return { gear, stance, frame: new THREE.Quaternion().setFromAxisAngle(AXIS_X, angle) };
}

/**
 * Returns the frames after the stream settled.
 *
 * @param frames All frames.
 * @returns Frames from one second on.
 */
function settled(frames: Frame[]): Frame[] {
  return frames.filter((frame) => frame.now > 1000);
}

/**
 * Returns the largest angle between two consecutive frames' orientations.
 *
 * @param frames Frames.
 * @returns Radians.
 */
function largestTurnPerFrame(frames: Frame[]): number {
  return Math.max(...frames.slice(1).map((frame, index) => frame.quaternion.angleTo(frames[index]!.quaternion)));
}

describe('remote character in a turned gravity frame', () => {
  const ROLL_START = 1.5;
  const ROLL_SECONDS = 0.8;
  const rollAt = (t: number): number => (Math.PI / 2) * THREE.MathUtils.clamp((t - ROLL_START) / ROLL_SECONDS, 0, 1);
  const rolling = (t: number): Truth => ({
    position: new THREE.Vector3(0, 0, -1.5 * t),
    yaw: 0,
    grounded: true,
    wire: wire(rollAt(t)),
  });

  it('turns onto the wall smoothly: no lead, and no 5 Hz bursts in the turn', () => {
    const { frames } = drive(5, rolling);
    const truthRate = (Math.PI / 2 / ROLL_SECONDS) * (FRAME_MS / 1000);
    expect(largestTurnPerFrame(settled(frames))).toBeLessThan(truthRate * 1.6);
  });

  it('shows the frame the sender had at the time it shows the position for', () => {
    const { frames, delay } = drive(5, rolling);
    const errors = settled(frames).map((frame) => {
      const expected = new THREE.Quaternion().setFromAxisAngle(AXIS_X, rollAt((frame.now - delay()) / 1000));
      return frame.quaternion.angleTo(expected);
    });
    expect(Math.max(...errors)).toBeLessThan(THREE.MathUtils.degToRad(6));
  });

  it('keeps turning the same way through a half turn onto a ceiling, with no sign flip', () => {
    const { frames } = drive(5, (t) => ({
      position: new THREE.Vector3(0, 0, -t),
      yaw: 0,
      grounded: true,
      wire: wire(Math.PI * THREE.MathUtils.clamp((t - 1.5) / 1.2, 0, 1)),
    }));
    const uprights = settled(frames).map((frame) => new THREE.Vector3(0, 1, 0).applyQuaternion(frame.quaternion).y);
    const turn = (Math.PI / 1.2) * (FRAME_MS / 1000);
    expect(largestTurnPerFrame(settled(frames))).toBeLessThan(turn * 1.6);
    expect(uprights.at(-1)).toBeLessThan(-0.99);
  });
});

describe('remote character holding on', () => {
  const holding =
    (stance: PlayerStanceKind, from: number) =>
    (t: number): Truth => ({
      position: new THREE.Vector3(0, 2, -0.3),
      yaw: 0,
      grounded: false,
      wire: wire(0, t >= from ? stance : 'none', 'climb'),
    });

  it('starts and ends a hang at the time the sender did, not one render delay early', () => {
    const { frames, delay } = drive(4, holding('hang', 2));
    const first = frames.find((frame) => frame.stance === 'hang');
    expect(first).toBeDefined();
    const sentAt = 2000;
    expect((first?.now ?? 0) - delay()).toBeGreaterThanOrEqual(sentAt - PACKET_MS);
    expect(frames.find((frame) => frame.now < sentAt + delay() - PACKET_MS && frame.stance === 'hang')).toBeUndefined();
  });

  it('keeps the drawn body continuous while shimmying along a ledge and around a corner', () => {
    const { frames } = drive(5, (t) => {
      const turn = THREE.MathUtils.clamp(t - 2, 0, 1) * (Math.PI / 2);
      return {
        position: new THREE.Vector3(Math.sin(t) * 0.8 + 0.5 * Math.sin(turn), 3, 0.5 * (1 - Math.cos(turn))),
        yaw: -turn,
        grounded: false,
        wire: wire(0, 'hang', 'climb'),
      };
    });
    const steps = settled(frames)
      .slice(1)
      .map((frame, index) => frame.position.distanceTo(settled(frames)[index]!.position));
    expect(Math.max(...steps)).toBeLessThan(0.05);
    expect(largestTurnPerFrame(settled(frames))).toBeLessThan(THREE.MathUtils.degToRad(3));
  });
});
