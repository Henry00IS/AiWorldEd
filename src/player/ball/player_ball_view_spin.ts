import * as THREE from 'three';

/** Spin handed to a thrown toy: how the hand turned and how it held the toy. */
export interface PlayerBallSpin {
  /** Angular velocity in radians per second (world axes). */
  readonly velocity: THREE.Vector3;
  /** Orientation the toy had in the hand. */
  readonly orientation: THREE.Quaternion;
}

/**
 * Time for a flying toy's spin to fall to about a third (air drag, seconds): a
 * spinning ball keeps most of its spin through a flight.
 */
const PLAYER_BALL_SPIN_DECAY_SECONDS = 4;

/** Share of the spin a bounce keeps (the rest goes into the surface). */
const PLAYER_BALL_SPIN_BOUNCE_KEEP = 0.45;

/** Below this spin (radians per second) the toy just rolls again. */
const PLAYER_BALL_SPIN_STOP = 1.5;

/** One spinning toy. */
interface PlayerBallSpinning {
  readonly velocity: THREE.Vector3;
  orientation: THREE.Quaternion | null;
  impacts: number;
}

/**
 * Drawing-only spin of thrown toys: a toy leaves the hand turned the way it was
 * held and keeps turning the way the wrist flicked, slowed by the air and
 * mostly stopped by each bounce, until it rolls like any other ball.
 */
export class PlayerBallViewSpin {
  private readonly spinning = new Map<string, PlayerBallSpinning>();
  private readonly axis = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();

  /**
   * Starts a toy spinning.
   *
   * @param key View key of the toy.
   * @param spin Hand spin and orientation.
   */
  start(key: string, spin: PlayerBallSpin): void {
    const orientation = spin.orientation.clone();
    this.spinning.set(key, { velocity: spin.velocity.clone(), orientation, impacts: -1 });
  }

  /**
   * Turns a toy mesh by its spin over a frame.
   *
   * @param key View key.
   * @param mesh Toy mesh.
   * @param impacts Bounces the toy made so far.
   * @param seconds Frame time.
   * @returns True while the toy spins (it must not also roll).
   */
  apply(key: string, mesh: THREE.Object3D, impacts: number, seconds: number): boolean {
    const spin = this.spinning.get(key);
    if (!spin) return false;
    if (spin.orientation) mesh.quaternion.copy(spin.orientation);
    spin.orientation = null;
    this.slow(spin, impacts, seconds);
    if (spin.velocity.length() < PLAYER_BALL_SPIN_STOP) return !this.spinning.delete(key);
    const speed = spin.velocity.length();
    this.axis.copy(spin.velocity).divideScalar(speed);
    mesh.quaternion.premultiply(this.turn.setFromAxisAngle(this.axis, speed * seconds)).normalize();
    return true;
  }

  /**
   * Slows a spin by air drag and by any new bounce.
   *
   * @param spin Spinning toy.
   * @param impacts Bounces so far.
   * @param seconds Frame time.
   */
  private slow(spin: PlayerBallSpinning, impacts: number, seconds: number): void {
    if (spin.impacts >= 0 && impacts > spin.impacts) spin.velocity.multiplyScalar(PLAYER_BALL_SPIN_BOUNCE_KEEP);
    spin.impacts = impacts;
    spin.velocity.multiplyScalar(Math.exp(-Math.max(0, seconds) / PLAYER_BALL_SPIN_DECAY_SECONDS));
  }

  /**
   * Tells whether a toy spins.
   *
   * @param key View key.
   * @returns True while spinning.
   */
  isSpinning(key: string): boolean {
    return this.spinning.has(key);
  }

  /**
   * Forgets a toy.
   *
   * @param key View key.
   */
  forget(key: string): void {
    this.spinning.delete(key);
  }
}
