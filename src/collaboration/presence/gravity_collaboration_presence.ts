import * as THREE from 'three';
import { PLAYER_GRAVITY_GEAR_DEFAULT, type PlayerGravityGear } from '@/player/gravity/player_gravity_gear.js';
import type { PlayerGravityWire } from '@/player/gravity/player_gravity_wire.js';
import type { PlayerStanceKind } from '@/player/stance/player_stance_kind.js';

/** Gravity states kept for the delayed timeline. */
const GRAVITY_COLLABORATION_PRESENCE_CAPACITY = 24;

/** Gear, stance and gravity frame received at one time. */
interface GravityCollaborationPresenceSample {
  time: number;
  gear: PlayerGravityGear;
  stance: PlayerStanceKind;
  frame: THREE.Quaternion;
}

/** Gear, stance and gravity frame shown (written in place). */
export interface GravityCollaborationPresenceShown {
  gear: PlayerGravityGear;
  stance: PlayerStanceKind;
  frame: THREE.Quaternion;
}

/**
 * The gravity extension of a remote character on the same delayed timeline as
 * its position and facing. The frame (which way is up) turns between the two
 * received frames around the render time by the shortest arc, and gear and
 * stance change when the render time reaches the packet that carried them. So
 * the body is never drawn in a frame that belongs to a moment other than the
 * one its position and facing are shown for, and a turn onto a wall or ceiling
 * is not delivered in bursts at the packet rate.
 */
export class GravityCollaborationPresence {
  private readonly samples: GravityCollaborationPresenceSample[] = [];

  /**
   * Replaces everything with one state (first state or teleport).
   *
   * @param wire Received state, or null for the default one.
   * @param time Timeline time of the pose it came with.
   */
  reset(wire: PlayerGravityWire | null, time: number): void {
    this.samples.length = 0;
    this.push(wire, time);
  }

  /**
   * Adds a received state.
   *
   * @param wire Received state, or null for the default one (no gear, not
   *   holding on, upright).
   * @param time Timeline time of the pose it came with.
   */
  push(wire: PlayerGravityWire | null, time: number): void {
    const newest = this.samples[this.samples.length - 1];
    const stamped = newest && time <= newest.time ? newest.time + 1e-3 : time;
    this.samples.push({
      time: stamped,
      gear: wire?.gear ?? PLAYER_GRAVITY_GEAR_DEFAULT,
      stance: wire?.stance ?? 'none',
      frame: wire ? wire.frame.clone().normalize() : new THREE.Quaternion(),
    });
    if (this.samples.length > GRAVITY_COLLABORATION_PRESENCE_CAPACITY) this.samples.shift();
  }

  /**
   * Samples the state at a render time.
   *
   * @param renderTime Clock minus the render delay.
   * @param out Receives the state.
   * @returns True while newer received states are still ahead of the render
   *   time (the frame may still turn).
   */
  sample(renderTime: number, out: GravityCollaborationPresenceShown): boolean {
    const newest = this.samples[this.samples.length - 1];
    if (!newest) return false;
    const nextIndex = this.samples.findIndex((sample) => sample.time > renderTime);
    if (nextIndex < 0) return this.write(newest, newest, 0, out, false);
    const to = this.samples[nextIndex]!;
    const from = this.samples[Math.max(0, nextIndex - 1)]!;
    const span = to.time - from.time;
    const t = span > 0 ? THREE.MathUtils.clamp((renderTime - from.time) / span, 0, 1) : 1;
    return this.write(from, to, nextIndex === 0 ? 1 : t, out, true);
  }

  /**
   * Writes the state between two samples: gear and stance of the earlier one,
   * the frame turned toward the later one.
   *
   * @param from Earlier sample.
   * @param to Later sample.
   * @param t Fraction between them.
   * @param out Receives the state.
   * @param ahead Whether later states are still to be shown.
   * @returns The ahead flag.
   */
  private write(
    from: GravityCollaborationPresenceSample,
    to: GravityCollaborationPresenceSample,
    t: number,
    out: GravityCollaborationPresenceShown,
    ahead: boolean,
  ): boolean {
    out.gear = t >= 1 ? to.gear : from.gear;
    out.stance = t >= 1 ? to.stance : from.stance;
    out.frame.slerpQuaternions(from.frame, to.frame, t);
    return ahead;
  }
}
