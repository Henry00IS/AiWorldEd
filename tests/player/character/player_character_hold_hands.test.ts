import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PlayerCharacterHoldHands } from '@/player/character/player_character_hold_hands.js';

describe('PlayerCharacterHoldHands', () => {
  it('frees the hands unless holding on', () => {
    expect(new PlayerCharacterHoldHands().update(new THREE.Object3D(), 'none', 0)).toBeNull();
  });

  it('puts both hands on the edge above the head while hanging, and keeps them on it while pulling up', () => {
    const root = new THREE.Object3D();
    const hands = new PlayerCharacterHoldHands();
    const left = new THREE.Vector3();
    const right = new THREE.Vector3();
    hands.update(root, 'hang', 0)?.copyHandTargetsTo(left, right);
    expect(left.y).toBeGreaterThan(1.8);
    expect(left.y).toBeCloseTo(right.y, 6);
    hands.update(root, 'pull', 0.5)?.copyHandTargetsTo(left, right);
    const lowered = left.y;
    expect(lowered).toBeLessThan(1.8);
    hands.update(root, 'pull', 5)?.copyHandTargetsTo(left, right);
    expect(left.y).toBeGreaterThan(0);
    expect(left.y).toBeLessThan(lowered);
  });

  it('reaches up the wall in turns while climbing', () => {
    const root = new THREE.Object3D();
    const hands = new PlayerCharacterHoldHands();
    const left = new THREE.Vector3();
    const right = new THREE.Vector3();
    hands.update(root, 'climb', 0.2)?.copyHandTargetsTo(left, right);
    expect(left.y).not.toBeCloseTo(right.y, 2);
    expect(left.z).toBeGreaterThan(0.2);
  });
});
