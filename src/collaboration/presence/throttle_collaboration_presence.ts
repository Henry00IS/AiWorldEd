import type { PresenceEntry, PresenceGravity } from '@/collaboration/shared/presence_frame.js';

/** Sampling period of the local presence. */
export const THROTTLE_COLLABORATION_PRESENCE_SAMPLE_MS = 100;
/** Target gap between two presence frames (about 5 per second). */
export const THROTTLE_COLLABORATION_PRESENCE_INTERVAL_MS = 200;
/**
 * Timer slack accepted on the interval: a sample that fires a little early
 * still goes out, so frames leave every 200 ms instead of every third sample.
 */
export const THROTTLE_COLLABORATION_PRESENCE_SLACK_MS = THROTTLE_COLLABORATION_PRESENCE_SAMPLE_MS / 2;
/** Movement below this many meters is not worth a frame. */
export const THROTTLE_COLLABORATION_PRESENCE_POSITION_EPSILON = 0.01;
/** Rotation below this many degrees is not worth a frame. */
export const THROTTLE_COLLABORATION_PRESENCE_ANGLE_EPSILON = 0.5;

/**
 * Decides when the local presence goes out: only after a visible change, at
 * most every interval, and always once more after the motion stops so the final
 * pose arrives (the comparison is against the last frame sent). The frame after
 * a visible change is followed by one more frame once nothing visibly changes,
 * carrying the exact resting pose, so receivers see the motion end there
 * instead of guessing it goes on. Never faster than every 150 ms, well under
 * the relay's 10 frames per second.
 */
export class ThrottleCollaborationPresence {
  private sent: readonly PresenceEntry[] | null;
  private sentAt: number;
  private restOwed: boolean;

  /** Creates a throttle that has sent nothing yet. */
  constructor() {
    this.sent = null;
    this.sentAt = Number.NEGATIVE_INFINITY;
    this.restOwed = false;
  }

  /**
   * Returns true when the sample should be sent now.
   *
   * @param entries Current sample.
   * @param now Current time in milliseconds.
   * @returns True when due.
   */
  due(entries: readonly PresenceEntry[], now: number): boolean {
    const gap = THROTTLE_COLLABORATION_PRESENCE_INTERVAL_MS - THROTTLE_COLLABORATION_PRESENCE_SLACK_MS;
    if (now - this.sentAt < gap) return false;
    return this.sent === null || this.restOwed || !presenceCollaborationEntriesClose(this.sent, entries);
  }

  /**
   * Records a frame that went out.
   *
   * @param entries Sent entries.
   * @param now Send time in milliseconds.
   */
  mark(entries: readonly PresenceEntry[], now: number): void {
    this.restOwed = this.sent !== null && !presenceCollaborationEntriesClose(this.sent, entries);
    this.sent = entries;
    this.sentAt = now;
  }

  /**
   * Forgets what was sent, so the next due sample goes out even when nothing
   * moved (keeps the minimum interval).
   */
  forget(): void {
    this.sent = null;
  }

  /** Forgets the last frame, so the next sample is sent again. */
  reset(): void {
    this.restOwed = false;
    this.sent = null;
    this.sentAt = Number.NEGATIVE_INFINITY;
  }
}

/**
 * Compares two samples within the deadband.
 *
 * @param a First sample.
 * @param b Second sample.
 * @returns True when no entry changed visibly.
 */
export function presenceCollaborationEntriesClose(a: readonly PresenceEntry[], b: readonly PresenceEntry[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((entry, index) => {
    const other = b[index];
    return other !== undefined && presenceCollaborationEntryClose(entry, other);
  });
}

/**
 * Compares two entries within the deadband.
 *
 * @param a First entry.
 * @param b Second entry.
 * @returns True when equal enough.
 */
function presenceCollaborationEntryClose(a: PresenceEntry, b: PresenceEntry): boolean {
  if (a.id !== b.id || a.fov !== b.fov || !presenceCollaborationGravityClose(a.gravity, b.gravity)) return false;
  const distance = Math.hypot(
    a.position[0] - b.position[0],
    a.position[1] - b.position[1],
    a.position[2] - b.position[2],
  );
  if (distance > THROTTLE_COLLABORATION_PRESENCE_POSITION_EPSILON) return false;
  return presenceCollaborationAngle(a.quaternion, b.quaternion) <= THROTTLE_COLLABORATION_PRESENCE_ANGLE_EPSILON;
}

/**
 * Compares two gravity extensions within the deadband: the same gear and
 * stance, and gravity frames turned less than the angle deadband apart.
 *
 * @param a First extension, or undefined.
 * @param b Second extension, or undefined.
 * @returns True when equal enough (both absent counts as equal).
 */
function presenceCollaborationGravityClose(a: PresenceGravity | undefined, b: PresenceGravity | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  if (a.gear !== b.gear || a.stance !== b.stance) return false;
  return presenceCollaborationAngle(a.quaternion, b.quaternion) <= THROTTLE_COLLABORATION_PRESENCE_ANGLE_EPSILON;
}

/**
 * Returns the rotation between two unit quaternions.
 *
 * @param a First quaternion.
 * @param b Second quaternion.
 * @returns Angle in degrees.
 */
export function presenceCollaborationAngle(
  a: readonly [number, number, number, number],
  b: readonly [number, number, number, number],
): number {
  const dot = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
  return (2 * Math.acos(Math.min(1, dot)) * 180) / Math.PI;
}
