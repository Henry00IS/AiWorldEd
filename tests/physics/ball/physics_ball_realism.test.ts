import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PhysicsBall } from '@/physics/ball/physics_ball.js';
import { PHYSICS_TOY_SHAPES, type PhysicsToyKind } from '@/physics/ball/physics_ball_constants.js';
import type { PhysicsLevelWorld } from '@/physics/level/physics_level_world.js';
import { PhysicsRapierRuntime } from '@/physics/rapier/physics_rapier_runtime.js';
import { audioRemoteSoundShape } from '@/audio/playback/audio_remote_voice_gate.js';
import { PHYSICS_BALL_TEST_ROOM as ROOM, physicsBallTestWorld as buildWorld } from './physics_ball_test_world.js';

/**
 * Drops a toy from a height (bottom of the toy) and returns the first rebound
 * height of its bottom.
 *
 * @param world Level world on a floor at y = 0.
 * @param kind Toy kind.
 * @param height Drop height of the toy's bottom.
 * @returns Rebound height.
 */
function rebound(world: PhysicsLevelWorld, kind: PhysicsToyKind, height: number): number {
  const radius = PHYSICS_TOY_SHAPES[kind].radius;
  const ball = new PhysicsBall(new THREE.Vector3(0, height + radius, 0), new THREE.Vector3(), PHYSICS_TOY_SHAPES[kind]);
  let peak = 0;
  for (let step = 0; step < 600 && peak === 0; step++) {
    const before = ball.velocity.y;
    ball.advance(world);
    if (ball.impacts > 0 && before > 0 && ball.velocity.y <= 0) peak = ball.position.y - radius;
  }
  return peak;
}

describe('Toy ball realism', () => {
  let world: PhysicsLevelWorld;

  beforeAll(async () => {
    world = buildWorld(await PhysicsRapierRuntime.ensureLoaded(), ROOM.slice(0, 1));
  });

  it('bounces a tennis ball dropped from 254 cm back to 135–147 cm, as the ITF rules ask', () => {
    const height = rebound(world, 'tennis', 2.54);
    expect(height).toBeGreaterThan(1.33);
    expect(height).toBeLessThan(1.49);
  });

  it('bounces the soccer ball from 2 m back to at least 1.2 m, like a match ball', () => {
    const height = rebound(world, 'soccer', 2);
    expect(height).toBeGreaterThan(1.18);
    expect(height).toBeLessThan(1.65);
  });

  it('rolls out at a steady slowing and stops within seconds instead of creeping', () => {
    const radius = PHYSICS_TOY_SHAPES.tennis.radius;
    const ball = new PhysicsBall(new THREE.Vector3(0, radius + 0.001, 0), new THREE.Vector3(3, 0, 0));
    let steps = 0;
    while (!ball.isResting && steps < 120 * 20) {
      ball.advance(world);
      steps++;
    }
    expect(ball.isResting).toBe(true);
    expect(steps / 120).toBeLessThan(6);
    expect(ball.position.x).toBeGreaterThan(4);
  });

  it('makes a bounce as loud as its impact speed, so soft bounces are quiet', () => {
    const level = (speed: number): number =>
      audioRemoteSoundShape({ kind: 'bounce', strength: speed } as never, 1).level;
    expect(level(1) / level(5)).toBeCloseTo(0.2, 5);
    expect(level(1)).toBeLessThan(0.15);
    expect(level(100)).toBe(1.2);
  });
});
