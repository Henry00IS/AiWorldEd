import * as THREE from 'three';

/** Near clip of the headset view (hands and the bench come close). */
export const VR_RIG_CAMERA_NEAR_METERS = 0.02;

/** Far clip of the headset view. */
export const VR_RIG_CAMERA_FAR_METERS = 5000;

/**
 * Writes where the rig root goes so the head stands right above the feet: the
 * play-space floor at the feet height, shifted back by the head's offset in the
 * play space and turned by the rig yaw.
 *
 * @param feet Feet position in world space.
 * @param headLocal Head position in the play space.
 * @param yawRadians Rig yaw.
 * @param target Destination.
 * @returns The target vector.
 */
export function vrRigRootForFeet(
  feet: THREE.Vector3,
  headLocal: THREE.Vector3,
  yawRadians: number,
  target: THREE.Vector3,
): THREE.Vector3 {
  const cosine = Math.cos(yawRadians);
  const sine = Math.sin(yawRadians);
  const offsetX = headLocal.x * cosine + headLocal.z * sine;
  const offsetZ = -headLocal.x * sine + headLocal.z * cosine;
  return target.set(feet.x - offsetX, feet.y, feet.z - offsetZ);
}

/**
 * The player's VR play space in the world: a root placed on the floor under the
 * player and turned by snap turns, carrying the headset camera and the
 * controllers and hands (their poses are relative to the play space).
 */
export class VrRig {
  readonly root = new THREE.Group();
  readonly camera = new THREE.PerspectiveCamera(80, 1, VR_RIG_CAMERA_NEAR_METERS, VR_RIG_CAMERA_FAR_METERS);
  private yawRadians = 0;
  private readonly scratchRoot = new THREE.Vector3();

  /** Creates a rig at the world origin. */
  constructor() {
    this.root.name = 'VR Rig';
    this.camera.name = 'VR Headset';
    this.camera.position.set(0, 1.6, 0);
    this.root.add(this.camera);
  }

  /**
   * Returns the rig yaw.
   *
   * @returns Yaw in radians.
   */
  getYawRadians(): number {
    return this.yawRadians;
  }

  /**
   * Turns the play space.
   *
   * @param yawRadians Yaw in radians.
   */
  setYawRadians(yawRadians: number): void {
    this.yawRadians = Math.atan2(Math.sin(yawRadians), Math.cos(yawRadians));
    this.root.rotation.set(0, this.yawRadians, 0);
  }

  /**
   * Writes the head position in the play space.
   *
   * @param target Destination.
   * @returns The target vector.
   */
  copyHeadLocalTo(target: THREE.Vector3): THREE.Vector3 {
    return target.copy(this.camera.position);
  }

  /**
   * Writes the head position in the world.
   *
   * @param target Destination.
   * @returns The target vector.
   */
  copyHeadWorldTo(target: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld();
    return this.root.localToWorld(target.copy(this.camera.position));
  }

  /**
   * Moves the play space so the head stands right above the feet.
   *
   * @param feet Feet position in world space.
   */
  placeUnderHead(feet: THREE.Vector3): void {
    vrRigRootForFeet(feet, this.camera.position, this.yawRadians, this.scratchRoot);
    this.root.position.copy(this.scratchRoot);
    this.root.updateMatrixWorld(true);
  }
}
