import type * as THREE from 'three';
import {
  playerCameraCapturePose,
  playerCameraRestorePose,
  type PlayerCameraPoseSnapshot,
} from '@/player/camera/player_camera_snapshot.js';
import type { Viewport3D } from '@/viewports/core/viewport_3d.js';

/**
 * Borrows a perspective viewport's camera while VR runs: its fly controls are
 * and orientation arrows are switched off, VR places the camera (pointer
 * picking and gizmo sizing follow it), and the original pose and field of view
 * come back afterwards.
 */
export class VrViewportCameraLease {
  private readonly snapshot: PlayerCameraPoseSnapshot;
  private readonly fov: number;

  /**
   * Borrows the viewport's camera.
   *
   * @param viewport Perspective viewport.
   */
  constructor(readonly viewport: Viewport3D) {
    const camera = viewport.getCamera();
    this.snapshot = playerCameraCapturePose(camera);
    this.fov = camera.fov;
    viewport.setFlyingCameraEnabled(false);
    viewport.setCameraWidgetShown(false);
  }

  /**
   * Returns the borrowed camera.
   *
   * @returns Camera.
   */
  camera(): THREE.PerspectiveCamera {
    return this.viewport.getCamera();
  }

  /**
   * Places the camera at a world pose.
   *
   * @param position World position.
   * @param quaternion World orientation.
   * @param fov Vertical field of view in degrees.
   */
  place(position: THREE.Vector3, quaternion: THREE.Quaternion, fov: number): void {
    const camera = this.viewport.getCamera();
    camera.position.copy(position);
    camera.quaternion.copy(quaternion);
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld(true);
  }

  /** Gives the camera its pose, field of view and fly controls back. */
  release(): void {
    const camera = this.viewport.getCamera();
    playerCameraRestorePose(camera, this.snapshot);
    camera.fov = this.fov;
    camera.updateProjectionMatrix();
    this.viewport.syncFlyingCameraOrientation();
    this.viewport.setFlyingCameraEnabled(true);
    this.viewport.setCameraWidgetShown(true);
  }
}
