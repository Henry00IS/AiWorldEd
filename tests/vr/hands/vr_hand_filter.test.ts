import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import {
  VR_HAND_FILTER_DISPLAY,
  VR_HAND_FILTER_INPUT,
  VrHandFilter,
  vrHandFilterAlpha,
} from '@/vr/hands/vr_hand_filter.js';
import { VrHandFingers } from '@/vr/hands/vr_hand_fingers.js';
import { vrHandGesturePinch } from '@/vr/hands/vr_hand_gestures.js';
import { VR_HAND_INDEX_TIP, VR_HAND_JOINT_COUNT, VR_HAND_THUMB_TIP } from '@/vr/hands/vr_hand_joints.js';
import { VrHandPose } from '@/vr/hands/vr_hand_pose.js';
import { VrHandPoseProcedural } from '@/vr/hands/vr_hand_pose_procedural.js';
import { VrHandView } from '@/vr/hands/vr_hand_view.js';
import { vrInputValuesIdle } from '@/vr/input/vr_input_hand.js';

/** Headset frame time used by the simulations (72 Hz). */
const STEP = 1 / 72;

/**
 * Seeded normal noise (mulberry32 and Box-Muller), so the figures repeat.
 *
 * @param seed Seed.
 * @returns Draws one standard normal number.
 */
function normalNoise(seed: number): () => number {
  let state = seed >>> 0;
  const uniform = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967297;
  };
  return () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
}

/**
 * Builds a settled hand at the rig's origin.
 *
 * @returns Joint positions.
 */
function restingHand(): VrHandPose {
  const builder = new VrHandPoseProcedural();
  const pose = new VrHandPose();
  const grip = new THREE.Matrix4().makeTranslation(0.2, 1.1, -0.35);
  for (let frame = 0; frame < 30; frame++) builder.build('right', vrInputValuesIdle(), grip, STEP, pose);
  pose.source = 'tracked';
  return pose;
}

/**
 * Counts skin rebuilds of a drawn hand fed a still hand with tracking noise.
 *
 * @param sigma Noise per coordinate (meters).
 * @param filter Smoothing, or null for raw joints.
 * @returns Share of frames rebuilt.
 */
function rebuildShare(sigma: number, filter: VrHandFilter | null): number {
  const layer = { helperAdd: vi.fn(), helperRemove: vi.fn() } as unknown as PlayerHelperLayer;
  const view = new VrHandView(layer, 'right');
  const rest = restingHand();
  const noisy = new VrHandPose();
  noisy.radii.set(rest.radii);
  noisy.source = 'tracked';
  const noise = normalNoise(7);
  const spy = vi.spyOn(VrHandFingers.prototype, 'update');
  const frames = 720;
  for (let frame = 0; frame < frames; frame++) {
    for (let index = 0; index < VR_HAND_JOINT_COUNT * 3; index++)
      noisy.positions[index] = (rest.positions[index] ?? 0) + sigma * noise();
    filter?.filter(noisy.positions, noisy.positions, STEP);
    view.update(noisy, null, false);
  }
  const share = spy.mock.calls.length / frames;
  spy.mockRestore();
  view.dispose();
  return share;
}

/**
 * Frames from the fingers starting to close until a pinch is seen.
 *
 * @param filter Smoothing, or null for raw joints.
 * @returns Frames.
 */
function pinchFrames(filter: VrHandFilter | null): number {
  const pose = restingHand();
  const thumb = new THREE.Vector3();
  pose.copyJointTo(VR_HAND_THUMB_TIP, thumb);
  const open = new THREE.Vector3();
  pose.copyJointTo(VR_HAND_INDEX_TIP, open);
  const raw = Float32Array.from(pose.positions);
  const out = new VrHandPose();
  out.source = 'tracked';
  filter?.filter(raw, out.positions, STEP);
  for (let frame = 1; frame < 60; frame++) {
    const t = Math.min(1, frame / 9);
    new THREE.Vector3().lerpVectors(open, thumb, t).toArray(raw, VR_HAND_INDEX_TIP * 3);
    if (filter) filter.filter(raw, out.positions, STEP);
    else out.positions.set(raw);
    if (vrHandGesturePinch(out, false)) return frame;
  }
  return 60;
}

describe('VR tracked hand smoothing', () => {
  it('passes the first frame through and starts over after a reset', () => {
    const filter = new VrHandFilter(VR_HAND_FILTER_DISPLAY);
    const a = new Float32Array(VR_HAND_JOINT_COUNT * 3).fill(1);
    const out = new Float32Array(a.length);
    filter.filter(a, out, STEP);
    expect(out[0]).toBe(1);
    filter.filter(new Float32Array(a.length).fill(2), out, STEP);
    expect(out[0]).toBeGreaterThan(1);
    expect(out[0]).toBeLessThan(2);
    filter.reset();
    filter.filter(new Float32Array(a.length).fill(5), out, STEP);
    expect(out[0]).toBe(5);
    expect(vrHandFilterAlpha(1, 1e9)).toBeCloseTo(1);
  });

  it('follows a fast hand closely with the input settings', () => {
    const filter = new VrHandFilter(VR_HAND_FILTER_INPUT);
    const raw = new Float32Array(VR_HAND_JOINT_COUNT * 3);
    const out = new Float32Array(raw.length);
    for (let frame = 0; frame < 72; frame++) {
      raw.fill(frame * STEP);
      filter.filter(raw, out, STEP);
    }
    expect(1 - (out[0] ?? 0)).toBeLessThan(0.02);
  });

  it('lets a still tracked hand with 1-2 mm of noise skip most skin rebuilds', () => {
    const shares = [0.001, 0.0015, 0.002].map((sigma) => ({
      sigma,
      raw: rebuildShare(sigma, null),
      display: rebuildShare(sigma, new VrHandFilter(VR_HAND_FILTER_DISPLAY)),
    }));
    for (const share of shares) expect(share.raw).toBeGreaterThan(0.9);
    expect(shares[0]?.display).toBeLessThan(0.05);
    expect(shares[1]?.display).toBeLessThan(0.12);
    expect(shares[2]?.display).toBeLessThan(0.4);
  });

  it('keeps pinch latency within a frame of raw tracking with the input settings', () => {
    const raw = pinchFrames(null);
    const input = pinchFrames(new VrHandFilter(VR_HAND_FILTER_INPUT));
    const display = pinchFrames(new VrHandFilter(VR_HAND_FILTER_DISPLAY));
    expect(input - raw).toBeLessThanOrEqual(1);
    expect(display).toBeGreaterThanOrEqual(input);
  });

  it('calms the joints features read while a hand rests', () => {
    const filter = new VrHandFilter(VR_HAND_FILTER_INPUT);
    const noise = normalNoise(3);
    const raw = new Float32Array(VR_HAND_JOINT_COUNT * 3);
    const out = new Float32Array(raw.length);
    let sum = 0;
    for (let frame = 0; frame < 720; frame++) {
      for (let index = 0; index < raw.length; index++) raw[index] = 0.0015 * noise();
      filter.filter(raw, out, STEP);
      if (frame >= 72) sum += (out[0] ?? 0) * (out[0] ?? 0);
    }
    expect(Math.sqrt(sum / 648)).toBeLessThan(0.0015 * 0.7);
  });
});
