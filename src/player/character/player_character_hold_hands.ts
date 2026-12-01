import * as THREE from 'three';
import type { PlayerStanceKind } from '@/player/stance/player_stance_kind.js';
import type { PlayerCharacterHandTargets } from './player_character_hand_targets.js';

const HAND_SIDE_METERS = 0.24;
const EDGE_HAND_FORWARD_METERS = 0.45;
const WALL_HAND_FORWARD_METERS = 0.36;
const HANG_HAND_HEIGHT_METERS = 1.92;
const PULL_HAND_HEIGHT_METERS = 0.15;
const CLIMB_HAND_HEIGHT_METERS = 1.5;
const CLIMB_HAND_SWING_METERS = 0.22;
const CLIMB_STRIDE_METERS = 0.9;

/**
 * Hands of a character holding on: both on the edge while hanging (they stay on
 * it while pulling up, so they end low as the body rises), and reaching up the
 * wall in turns while climbing.
 */
export class PlayerCharacterHoldHands implements PlayerCharacterHandTargets {
  private root: THREE.Object3D | null = null;
  private kind: PlayerStanceKind = 'none';
  private pullHeight = HANG_HAND_HEIGHT_METERS;
  private climbed = 0;

  /**
   * Updates the hold for a frame.
   *
   * @param root Character root (targets follow it).
   * @param kind Stance.
   * @param rise How far the feet rose along the up this frame.
   * @returns These hands while holding on, else null.
   */
  update(root: THREE.Object3D, kind: PlayerStanceKind, rise: number): this | null {
    this.root = root;
    if (kind === 'pull' && this.kind !== 'pull') this.pullHeight = HANG_HAND_HEIGHT_METERS;
    if (kind === 'pull') this.pullHeight = Math.max(PULL_HAND_HEIGHT_METERS, this.pullHeight - rise);
    if (kind === 'climb') this.climbed += Math.abs(rise);
    this.kind = kind;
    return kind === 'none' ? null : this;
  }

  /**
   * Copies the wrist targets in the root's parent space.
   *
   * @param left Left wrist destination.
   * @param right Right wrist destination.
   * @returns False when not holding on.
   */
  copyHandTargetsTo(left: THREE.Vector3, right: THREE.Vector3): boolean {
    if (!this.root || this.kind === 'none') return false;
    const swing = Math.sin((this.climbed / CLIMB_STRIDE_METERS) * Math.PI * 2) * CLIMB_HAND_SWING_METERS;
    const height = this.kind === 'climb' ? CLIMB_HAND_HEIGHT_METERS : this.pullHeight;
    const lift = this.kind === 'climb' ? swing : 0;
    const forward = this.kind === 'climb' ? WALL_HAND_FORWARD_METERS : EDGE_HAND_FORWARD_METERS;
    this.root.localToWorld(left.set(HAND_SIDE_METERS, height + lift, forward));
    this.root.localToWorld(right.set(-HAND_SIDE_METERS, height - lift, forward));
    return true;
  }
}
