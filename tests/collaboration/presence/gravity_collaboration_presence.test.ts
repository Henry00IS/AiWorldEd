import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  GravityCollaborationPresence,
  type GravityCollaborationPresenceShown,
} from '@/collaboration/presence/gravity_collaboration_presence.js';
import type { PlayerGravityWire } from '@/player/gravity/player_gravity_wire.js';

/**
 * Builds a gravity wire turned about X.
 *
 * @param angle Roll in radians.
 * @param stance Stance.
 * @returns Wire state.
 */
function wire(angle: number, stance: PlayerGravityWire['stance'] = 'none'): PlayerGravityWire {
  return { gear: 'boots', stance, frame: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), angle) };
}

/**
 * Builds an empty shown state.
 *
 * @returns Shown state.
 */
function shown(): GravityCollaborationPresenceShown {
  return { gear: 'none', stance: 'none', frame: new THREE.Quaternion() };
}

describe('GravityCollaborationPresence', () => {
  it('turns the frame between the received frames in proportion to the render time', () => {
    const gravity = new GravityCollaborationPresence();
    gravity.reset(wire(0), 0);
    gravity.push(wire(Math.PI / 2), 200);
    const out = shown();
    expect(gravity.sample(100, out)).toBe(true);
    expect(out.frame.angleTo(new THREE.Quaternion())).toBeCloseTo(Math.PI / 4, 5);
  });

  it('changes gear and stance when the render time reaches the packet, not before', () => {
    const gravity = new GravityCollaborationPresence();
    gravity.reset(wire(0), 0);
    gravity.push(wire(0, 'hang'), 200);
    const out = shown();
    gravity.sample(199, out);
    expect(out.stance).toBe('none');
    gravity.sample(200, out);
    expect(out.stance).toBe('hang');
    expect(gravity.sample(500, out)).toBe(false);
  });

  it('takes the shortest way round when the sent quaternion changes sign', () => {
    const gravity = new GravityCollaborationPresence();
    const first = wire(0.2);
    const second = wire(0.4);
    second.frame.set(-second.frame.x, -second.frame.y, -second.frame.z, -second.frame.w);
    gravity.reset(first, 0);
    gravity.push(second, 200);
    const out = shown();
    gravity.sample(100, out);
    expect(out.frame.angleTo(wire(0.3).frame)).toBeLessThan(1e-5);
  });

  it('shows the default for a state that was left out, and snaps on reset', () => {
    const gravity = new GravityCollaborationPresence();
    gravity.reset(wire(1, 'climb'), 0);
    gravity.push(null, 200);
    const out = shown();
    gravity.sample(300, out);
    expect([out.gear, out.stance, out.frame.angleTo(new THREE.Quaternion())]).toEqual(['none', 'none', 0]);
    gravity.reset(wire(1, 'climb'), 400);
    gravity.sample(400, out);
    expect(out.stance).toBe('climb');
  });

  it('keeps packets with a repeated time in order', () => {
    const gravity = new GravityCollaborationPresence();
    gravity.reset(wire(0), 100);
    gravity.push(wire(0, 'hang'), 100);
    const out = shown();
    gravity.sample(1000, out);
    expect(out.stance).toBe('hang');
  });
});
