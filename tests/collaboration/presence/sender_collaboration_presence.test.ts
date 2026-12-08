import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { samplerCollaborationPresence } from '@/collaboration/presence/sampler_collaboration_presence.js';
import { SenderCollaborationPresence } from '@/collaboration/presence/sender_collaboration_presence.js';
import {
  PRESENCE_CHARACTER_FLAG_GROUNDED,
  PRESENCE_CHARACTER_FLAG_RUN,
  PRESENCE_ENTRIES_MAXIMUM,
  PRESENCE_FORMAT_VERSION,
  PRESENCE_FORMAT_VERSION_PLAIN,
  PRESENCE_GRAVITY_CAPABILITY,
  PRESENCE_ID_CHARACTER,
  type PresenceGravity,
  presenceFrameCheck,
  presenceFrameDecode,
  presenceFrameRelay,
} from '@/collaboration/shared/presence_frame.js';
import type { HostCollaborationPlayer } from '@/collaboration/host/host_collaboration_editor.js';
import { HarnessCollaborationEditor } from '../runtime/harness_collaboration_editor.js';

/**
 * Builds a perspective camera at a position looking down -Z.
 *
 * @param x X position.
 * @param fov Field of view.
 * @returns Camera.
 */
function camera(x: number, fov: number = 50): THREE.PerspectiveCamera {
  const created = new THREE.PerspectiveCamera(fov, 1.5, 0.1, 100);
  created.position.set(x, 2, 3);
  return created;
}

/**
 * Builds a play-mode pose standing still at the origin.
 *
 * @param gravity Gear, stance and gravity frame, or undefined for the default.
 * @returns Pose.
 */
function player(gravity?: PresenceGravity): HostCollaborationPlayer {
  const pose: HostCollaborationPlayer = {
    feet: new THREE.Vector3(),
    yawRadians: 0,
    lookYawRadians: 0,
    pitchRadians: 0,
    grounded: true,
    wallPushing: false,
    running: false,
    camera: null,
  };
  return gravity ? { ...pose, gravity } : pose;
}

/** Boots on, upside down on a ceiling. */
const CEILING: PresenceGravity = { gear: 1, stance: 0, quaternion: [1, 0, 0, 0] };

afterEach(() => vi.useRealTimers());

describe('presence sampling', () => {
  it('reads cameras, skips the play camera and adds the character', () => {
    const editor = new HarnessCollaborationEditor('A');
    const play = camera(9);
    editor.cameras.push(camera(1, 40.4), play, camera(3));
    editor.player = {
      feet: new THREE.Vector3(4, 0, 5),
      yawRadians: Math.PI / 2,
      lookYawRadians: Math.PI / 2,
      pitchRadians: 0,
      grounded: true,
      wallPushing: false,
      running: true,
      camera: play,
    };
    const entries = samplerCollaborationPresence(editor.host, false);
    expect(entries.map((entry) => entry.id)).toEqual([0, 2, PRESENCE_ID_CHARACTER]);
    expect(entries[0]?.position).toEqual([1, 2, 3]);
    expect(entries[0]?.fov).toBe(40);
    expect(entries[2]?.fov).toBe(PRESENCE_CHARACTER_FLAG_GROUNDED | PRESENCE_CHARACTER_FLAG_RUN);
    expect(entries[2]?.quaternion[1]).toBeCloseTo(Math.SQRT1_2);
  });

  it('keeps within the frame limit and leaves out unusable poses', () => {
    const editor = new HarnessCollaborationEditor('A');
    for (let index = 0; index < 8; index++) editor.cameras.push(camera(index));
    editor.cameras.push(camera(Number.NaN));
    expect(samplerCollaborationPresence(editor.host, false)).toHaveLength(PRESENCE_ENTRIES_MAXIMUM);
    editor.player = {
      feet: new THREE.Vector3(),
      yawRadians: 0,
      lookYawRadians: 0,
      pitchRadians: 0,
      grounded: false,
      wallPushing: false,
      running: false,
      camera: null,
    };
    const entries = samplerCollaborationPresence(editor.host, false);
    expect(entries).toHaveLength(PRESENCE_ENTRIES_MAXIMUM);
    expect(entries.at(-1)?.id).toBe(PRESENCE_ID_CHARACTER);
  });

  it('adds the gear, stance and gravity frame only when the relay agreed the capability', () => {
    const editor = new HarnessCollaborationEditor('A');
    editor.player = player(CEILING);
    expect(samplerCollaborationPresence(editor.host, true)[0]?.gravity).toEqual(CEILING);
    expect(samplerCollaborationPresence(editor.host, false)[0]?.gravity).toBe(undefined);
    editor.player = player({ ...CEILING, quaternion: [Number.NaN, 0, 0, 1] });
    expect(samplerCollaborationPresence(editor.host, true)[0]?.gravity).toBe(undefined);
  });
});

describe('presence sender', () => {
  it('sends 22 byte frames on change only, at most five per second, and retries refused frames', () => {
    vi.useFakeTimers();
    const editor = new HarnessCollaborationEditor('A');
    const view = camera(0);
    editor.cameras.push(view);
    const frames: Uint8Array[] = [];
    let accept = true;
    const link = { sendPresence: (frame: Uint8Array) => accept && frames.push(frame) > 0 };
    const sender = new SenderCollaborationPresence(editor.host, link, () => Date.now());
    sender.start();
    expect(frames).toHaveLength(1);
    expect(frames[0]?.byteLength).toBe(22);
    expect(presenceFrameCheck(frames[0] ?? new Uint8Array())).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(frames).toHaveLength(1);
    for (let step = 0; step < 10; step++) {
      view.position.x += 1;
      vi.advanceTimersByTime(100);
    }
    expect(frames.length).toBeGreaterThanOrEqual(1 + 4);
    expect(frames.length).toBeLessThanOrEqual(1 + 5);
    accept = false;
    view.position.x = 50;
    vi.advanceTimersByTime(400);
    const before = frames.length;
    accept = true;
    vi.advanceTimersByTime(100);
    expect(frames.length).toBe(before + 1);
    const last = presenceFrameDecode(presenceFrameRelay(frames.at(-1) ?? new Uint8Array(), 7));
    expect(last?.entries[0]?.position[0]).toBe(50);
    sender.stop();
    view.position.x = 99;
    vi.advanceTimersByTime(1000);
    expect(frames.length).toBe(before + 1);
  });

  it('sends format 2 frames for a changed gravity frame with the capability, format 1 frames without', () => {
    vi.useFakeTimers();
    const editor = new HarnessCollaborationEditor('A');
    editor.player = player(CEILING);
    const frames: Uint8Array[] = [];
    const link = {
      caps: new Set([PRESENCE_GRAVITY_CAPABILITY]),
      sendPresence: (frame: Uint8Array) => frames.push(frame) > 0,
    };
    const sender = new SenderCollaborationPresence(editor.host, link, () => Date.now());
    sender.start();
    vi.advanceTimersByTime(1000);
    editor.player = player({ ...CEILING, quaternion: [0, 0, 0, 1] });
    vi.advanceTimersByTime(1000);
    sender.stop();
    expect(frames.map((frame) => frame[2])).toEqual(Array.from({ length: 3 }, () => PRESENCE_FORMAT_VERSION));
    const turns = frames.map((frame) => presenceFrameDecode(presenceFrameRelay(frame, 7))?.entries[0]?.gravity);
    expect(turns.map((gravity) => Math.round(Math.abs(gravity?.quaternion[3] ?? -1)))).toEqual([0, 1, 1]);
    expect(frames.every(presenceFrameCheck)).toBe(true);
    const plain = new SenderCollaborationPresence(
      editor.host,
      { sendPresence: (frame) => frames.push(frame) > 0 },
      () => Date.now(),
    );
    plain.start();
    plain.stop();
    expect(frames.at(-1)?.[2]).toBe(PRESENCE_FORMAT_VERSION_PLAIN);
  });
});
