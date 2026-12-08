import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PlayerCharacterHoldHands } from '@/player/character/player_character_hold_hands.js';
import type { PlayerStanceKind } from '@/player/stance/player_stance_kind.js';
import { PLAYER_STANCE_HANG_BELOW_TOP_METERS } from '@/player/stance/player_stance_constants.js';

const STEP = 1 / 60;

/** One frame of a held body: where the feet were, the hands and the drawn root. */
interface HoldFrame {
  feet: THREE.Vector3;
  left: THREE.Vector3;
  right: THREE.Vector3;
  root: THREE.Vector3;
}

/**
 * Drives the hands for a body moved frame by frame, placing the root at the
 * feet every frame as the avatar does.
 *
 * @param hands Hands.
 * @param kind Stance.
 * @param frames Frame count.
 * @param feetAt Feet position for a frame.
 * @returns The frames.
 */
function drive(
  hands: PlayerCharacterHoldHands,
  kind: PlayerStanceKind,
  frames: number,
  feetAt: (frame: number) => THREE.Vector3,
): HoldFrame[] {
  const root = new THREE.Object3D();
  return Array.from({ length: frames }, (_, frame) => {
    const feet = feetAt(frame);
    root.position.copy(feet);
    const left = new THREE.Vector3();
    const right = new THREE.Vector3();
    hands.update(root, kind, STEP)?.copyHandTargetsTo(left, right);
    return { feet, left, right, root: root.position.clone() };
  });
}

/**
 * Returns which hand moved on each frame it changed, collapsing runs: the order
 * the hands went for new grips in.
 *
 * @param frames Frames.
 * @returns 'L'/'R' sequence.
 */
function reaches(frames: HoldFrame[]): string {
  let order = '';
  frames.forEach((frame, index) => {
    const before = frames[index - 1];
    if (!before) return;
    const moved = (side: 'left' | 'right') => frame[side].distanceTo(before[side]) > 1e-6;
    if (moved('left') && moved('right')) throw new Error('both hands let go at once');
    const hand = moved('left') ? 'L' : moved('right') ? 'R' : '';
    if (hand && !order.endsWith(hand)) order += hand;
  });
  return order;
}

describe('PlayerCharacterHoldHands', () => {
  it('frees the hands unless holding on', () => {
    expect(new PlayerCharacterHoldHands().update(new THREE.Object3D(), 'none', STEP)).toBeNull();
  });

  it('grips the edge with both hands, arms up, and leans the drawn body into the wall', () => {
    const frames = drive(new PlayerCharacterHoldHands(), 'hang', 60, () => new THREE.Vector3());
    const last = frames.at(-1);
    expect(last?.left.y).toBeCloseTo(PLAYER_STANCE_HANG_BELOW_TOP_METERS + 0.03, 6);
    expect(last?.right.y).toBeCloseTo(last?.left.y ?? 0, 6);
    expect(last?.left.z).toBeGreaterThan(0.39);
    expect(last?.left.x).toBeGreaterThan(0.1);
    expect(last?.right.x).toBeLessThan(-0.1);
    expect(last?.root.z).toBeGreaterThan(0.2);
  });

  it('shimmies hand over hand: one hand at a time lets go and re-grips ahead, on the edge', () => {
    const hands = new PlayerCharacterHoldHands();
    drive(hands, 'hang', 20, () => new THREE.Vector3());
    const frames = drive(hands, 'hang', 90, (frame) => new THREE.Vector3(1.4 * frame * STEP, 0, 0));
    expect(reaches(frames)).toMatch(/^(LR){2,}L?$/);
    frames.forEach(({ left, right }) => {
      expect(left.y).toBeCloseTo(PLAYER_STANCE_HANG_BELOW_TOP_METERS + 0.03, 6);
      expect(right.y).toBeCloseTo(PLAYER_STANCE_HANG_BELOW_TOP_METERS + 0.03, 6);
    });
    const last = frames.at(-1);
    expect(Math.abs((last?.left.x ?? 0) - (last?.feet.x ?? 0))).toBeLessThan(0.5);
  });

  it('is heard at each grip as a hand takes hold: both on grabbing, then one per reach', () => {
    const grips: THREE.Vector3[] = [];
    const hands = new PlayerCharacterHoldHands((at) => grips.push(at.clone()));
    drive(hands, 'climb', 20, () => new THREE.Vector3());
    expect(grips).toHaveLength(2);
    const frames = drive(hands, 'climb', 90, (frame) => new THREE.Vector3(0, 1.8 * frame * STEP, 0));
    const reached = reaches(frames).length;
    expect(grips.length - 2).toBeGreaterThanOrEqual(reached - 1);
    expect(grips.length - 2).toBeLessThanOrEqual(reached);
  });

  it('climbs hand over hand up the wall, the hands on its face', () => {
    const hands = new PlayerCharacterHoldHands();
    drive(hands, 'climb', 20, () => new THREE.Vector3());
    const frames = drive(hands, 'climb', 90, (frame) => new THREE.Vector3(0, 1.8 * frame * STEP, 0));
    expect(reaches(frames).length).toBeGreaterThanOrEqual(4);
    expect(reaches(frames)).not.toMatch(/LL|RR/);
    const last = frames.at(-1);
    expect((last?.left.y ?? 0) - (last?.feet.y ?? 0)).toBeGreaterThan(1.2);
    expect((last?.left.z ?? 0) - (last?.root.z ?? 0)).toBeCloseTo(0.36 - 0.22, 1);
  });

  it('keeps the hands on their grips while pulling up, and lets go after', () => {
    const hands = new PlayerCharacterHoldHands();
    const hang = drive(hands, 'hang', 30, () => new THREE.Vector3()).at(-1);
    const pull = drive(hands, 'pull', 30, (frame) => new THREE.Vector3(0, frame * 0.06, frame * 0.02));
    pull.forEach(({ left }) => expect(left.distanceTo(hang?.left ?? left)).toBeLessThan(1e-6));
    expect(hands.update(new THREE.Object3D(), 'none', STEP)).toBeNull();
  });
});
