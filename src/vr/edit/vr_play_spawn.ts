import * as THREE from 'three';

/** What takes the play spawn (the player system). */
export interface VrPlaySpawnTarget {
  /**
   * Places the play spawn.
   *
   * @param feetPosition World feet position.
   * @param yawRadians Facing yaw.
   */
  spawnPlace(feetPosition: THREE.Vector3, yawRadians: number): void;
}

const scratchDirection = new THREE.Vector3();

/**
 * Returns the yaw a view faces, in the figurine's convention (atan2 of the view
 * direction's x and z), so play starts facing where the headset looked.
 *
 * @param camera Head camera.
 * @returns Yaw in radians.
 */
export function vrPlaySpawnYaw(camera: THREE.Object3D): number {
  camera.updateWorldMatrix(true, false);
  camera.getWorldDirection(scratchDirection);
  return Math.atan2(scratchDirection.x, scratchDirection.z);
}

/**
 * Puts the play spawn where the VR player stands, facing where they look.
 *
 * @param target Player system.
 * @param feetPosition Player's feet in the world.
 * @param camera Head camera.
 */
export function vrPlaySpawnPlace(target: VrPlaySpawnTarget, feetPosition: THREE.Vector3, camera: THREE.Object3D): void {
  target.spawnPlace(feetPosition.clone(), vrPlaySpawnYaw(camera));
}
