import * as THREE from 'three';

/** Directions traced in one sweep around a probe point. */
export const AUDIO_SPACE_SWEEP_DIRECTION_COUNT = 32;

/** Interleaved sweeps that together cover every stored direction once. */
export const AUDIO_SPACE_SWEEPS_PER_CYCLE = 4;

/** Distinct directions in one full cycle (one temporal window). */
export const AUDIO_SPACE_CYCLE_DIRECTION_COUNT = AUDIO_SPACE_SWEEP_DIRECTION_COUNT * AUDIO_SPACE_SWEEPS_PER_CYCLE;

/** Golden angle in radians used to spiral the sphere points. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Sweep phase offsets so each sweep fills the gaps of the earlier ones. */
const SWEEP_PHASES: readonly number[] = Object.freeze([0, 2, 1, 3]);

/** First R2 low-discrepancy step for bounce sampling. */
const BOUNCE_SEQUENCE_STEP_U = 0.7548776662466927;

/** Second R2 low-discrepancy step for bounce sampling. */
const BOUNCE_SEQUENCE_STEP_V = 0.5698402909980532;

/**
 * Fixed, deterministic sphere directions for room probes: a Fibonacci sphere of
 * {@link AUDIO_SPACE_CYCLE_DIRECTION_COUNT} points visited in an order where
 * every sweep of {@link AUDIO_SPACE_SWEEP_DIRECTION_COUNT} directions is spread
 * over the whole sphere, and every prefix of eight inside a sweep is spread
 * too. The same sample index always yields the same direction on every client.
 */
export class AudioSpaceSphereDirections {
  private readonly components: Float32Array;

  /** Builds the sweep-ordered direction table. */
  constructor() {
    this.components = new Float32Array(AUDIO_SPACE_CYCLE_DIRECTION_COUNT * 3);
    for (let sampleIndex = 0; sampleIndex < AUDIO_SPACE_CYCLE_DIRECTION_COUNT; sampleIndex++) {
      this.writeFibonacciDirection(sampleIndex, sweepOrderedFibonacciIndex(sampleIndex));
    }
  }

  /**
   * Writes the unit direction of a sample index.
   *
   * @param sampleIndex Sample index (wrapped to one cycle).
   * @param target Receives the direction.
   * @returns The target vector.
   */
  read(sampleIndex: number, target: THREE.Vector3): THREE.Vector3 {
    const offset = wrapSampleIndex(sampleIndex) * 3;
    return target.set(this.components[offset] ?? 0, this.components[offset + 1] ?? 1, this.components[offset + 2] ?? 0);
  }

  /**
   * Writes a deterministic cosine-weighted direction in the hemisphere around a
   * surface normal, for diffuse bounce rays.
   *
   * @param sampleIndex Primary sample index.
   * @param bounceIndex Bounce number along that sample's path.
   * @param normal Unit normal facing the side the bounce leaves from.
   * @param target Receives the bounce direction.
   * @returns The target vector.
   */
  readDiffuseBounce(
    sampleIndex: number,
    bounceIndex: number,
    normal: THREE.Vector3,
    target: THREE.Vector3,
  ): THREE.Vector3 {
    const sequenceIndex = wrapSampleIndex(sampleIndex) * 2 + bounceIndex + 1;
    const u = fractionalPart(0.5 + sequenceIndex * BOUNCE_SEQUENCE_STEP_U);
    const v = fractionalPart(0.5 + sequenceIndex * BOUNCE_SEQUENCE_STEP_V);
    const radius = Math.sqrt(u);
    const angle = 2 * Math.PI * v;
    return writeHemisphereDirection(
      normal,
      radius * Math.cos(angle),
      radius * Math.sin(angle),
      Math.sqrt(1 - u),
      target,
    );
  }

  /**
   * Stores one Fibonacci sphere point at a sample slot.
   *
   * @param sampleIndex Destination sample slot.
   * @param fibonacciIndex Fibonacci point index.
   */
  private writeFibonacciDirection(sampleIndex: number, fibonacciIndex: number): void {
    const y = 1 - ((fibonacciIndex + 0.5) / AUDIO_SPACE_CYCLE_DIRECTION_COUNT) * 2;
    const ringRadius = Math.sqrt(Math.max(0, 1 - y * y));
    const azimuth = fibonacciIndex * GOLDEN_ANGLE;
    const offset = sampleIndex * 3;
    this.components[offset] = Math.cos(azimuth) * ringRadius;
    this.components[offset + 1] = y;
    this.components[offset + 2] = Math.sin(azimuth) * ringRadius;
  }
}

/**
 * Maps a sample index to the Fibonacci point it visits: each sweep takes every
 * fourth point with its own phase, in bit-reversed order inside the sweep.
 *
 * @param sampleIndex Sample index within one cycle.
 * @returns Fibonacci point index.
 */
export function sweepOrderedFibonacciIndex(sampleIndex: number): number {
  const sweep = Math.floor(sampleIndex / AUDIO_SPACE_SWEEP_DIRECTION_COUNT);
  const withinSweep = sampleIndex % AUDIO_SPACE_SWEEP_DIRECTION_COUNT;
  return reverseFiveBits(withinSweep) * AUDIO_SPACE_SWEEPS_PER_CYCLE + (SWEEP_PHASES[sweep] ?? 0);
}

/**
 * Reverses the low five bits of a number.
 *
 * @param value Value in 0..31.
 * @returns Bit-reversed value in 0..31.
 */
function reverseFiveBits(value: number): number {
  let reversed = 0;
  for (let bit = 0; bit < 5; bit++) {
    reversed = (reversed << 1) | ((value >> bit) & 1);
  }
  return reversed;
}

/**
 * Wraps any integer sample index into one cycle.
 *
 * @param sampleIndex Sample index.
 * @returns Index in 0..cycle-1.
 */
function wrapSampleIndex(sampleIndex: number): number {
  const count = AUDIO_SPACE_CYCLE_DIRECTION_COUNT;
  return ((Math.floor(sampleIndex) % count) + count) % count;
}

/**
 * Returns the fractional part of a value.
 *
 * @param value Input.
 * @returns Value minus its floor.
 */
function fractionalPart(value: number): number {
  return value - Math.floor(value);
}

/**
 * Builds a direction from tangent-space coordinates around a normal.
 *
 * @param normal Unit normal (tangent-space Z).
 * @param tangentX Tangent coordinate.
 * @param tangentY Bitangent coordinate.
 * @param normalZ Coordinate along the normal.
 * @param target Receives the unit direction.
 * @returns The target vector.
 */
function writeHemisphereDirection(
  normal: THREE.Vector3,
  tangentX: number,
  tangentY: number,
  normalZ: number,
  target: THREE.Vector3,
): THREE.Vector3 {
  const sign = normal.z >= 0 ? 1 : -1;
  const a = -1 / (sign + normal.z);
  const b = normal.x * normal.y * a;
  const tx = 1 + sign * normal.x * normal.x * a;
  const ty = sign * b;
  const tz = -sign * normal.x;
  const bx = b;
  const by = sign + normal.y * normal.y * a;
  const bz = -normal.y;
  target.set(
    tx * tangentX + bx * tangentY + normal.x * normalZ,
    ty * tangentX + by * tangentY + normal.y * normalZ,
    tz * tangentX + bz * tangentY + normal.z * normalZ,
  );
  return target.normalize();
}
