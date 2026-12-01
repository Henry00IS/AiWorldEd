import * as THREE from 'three';
import type { LayoutRenderLoopExternalRender } from '@/layout/setup/layout_render_loop.js';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import type { PlayerSystem } from '@/player/player_system.js';
import { playerSpawnResolveFeetUnderCamera } from '@/player/spawn/player_spawn_ground.js';
import type { ViewportEditor } from '@/viewports/core/viewport_editor.js';
import { vrFrameRender } from '@/vr/frame/vr_frame_render.js';
import { VrFramePump } from '@/vr/frame/vr_frame_pump.js';
import { VrFrameStats } from '@/vr/frame/vr_frame_stats.js';
import { VrHandSlots } from '@/vr/input/vr_hand_slots.js';
import { VrHands } from '@/vr/hands/vr_hands.js';
import { VrLocomotion } from '@/vr/locomotion/vr_locomotion.js';
import { VrRig } from '@/vr/rig/vr_rig.js';
import { VrViewportCameraLease } from '@/vr/rig/vr_viewport_camera_lease.js';
import type { VrFeature, VrFrameContext } from '@/vr/vr_feature.js';
import type { VrSystemHost } from '@/vr/vr_system_host.js';

/** Longest frame step fed to the simulation (a hitch is not a teleport). */
const VR_SESSION_MAX_STEP_SECONDS = 0.05;

/**
 * One running VR session: the play space, the hands, the body and every VR
 * feature, the headset frame loop that drives the editor's own frame, and the
 * frame pump that keeps the editor's other frame work out of headset frames.
 */
export class VrSessionRuntime {
  readonly rig = new VrRig();
  readonly stats = new VrFrameStats();
  readonly pump = new VrFramePump();
  readonly layer: PlayerHelperLayer;
  readonly locomotion: VrLocomotion;
  slots: VrHandSlots | null = null;
  hands: VrHands | null = null;
  /** True when a feature placed the borrowed camera this frame. */
  isCameraPlacedByFeature = false;
  private readonly features: VrFeature[] = [];
  private readonly external: LayoutRenderLoopExternalRender;
  private readonly headPosition = new THREE.Vector3();
  private readonly headQuaternion = new THREE.Quaternion();
  private lastTime: number | null = null;
  private context = {} as VrFrameContext;
  private isEnded = false;

  /**
   * Prepares a runtime for a session.
   *
   * @param host Editor host.
   * @param session Opened session.
   * @param player Play-mode system (collision and toys).
   * @param lease Borrowed perspective viewport camera.
   */
  constructor(
    private readonly host: VrSystemHost,
    readonly session: XRSession,
    readonly player: PlayerSystem,
    readonly lease: VrViewportCameraLease,
  ) {
    this.layer = { helperAdd: host.helperAdd, helperRemove: host.helperRemove };
    this.locomotion = new VrLocomotion(this.layer);
    this.external = { viewport: () => this.externalViewport(), render: () => this.externalRender() };
  }

  /**
   * Hands the session to the renderer and starts the headset frame loop.
   *
   * @returns Resolves once the first frame can run.
   */
  async start(): Promise<void> {
    const renderer = this.host.renderer();
    renderer.xr.setReferenceSpaceType('local-floor');
    await renderer.xr.setSession(this.session);
    this.host.helperAdd(this.rig.root);
    this.slots = VrHandSlots.fromRenderer(renderer.xr, this.rig);
    this.hands = new VrHands(this.slots, this.layer);
    this.player.setExternalPlay(this.locomotion.body);
    this.spawnPlace();
    this.pump.install(this.host.targetWindow);
    this.host.frameLoop.externalDriverBegin();
    renderer.setAnimationLoop((time) => this.frame(time));
  }

  /**
   * Adds a feature updated every frame after the body moved.
   *
   * @param feature Feature.
   */
  featureAdd(feature: VrFeature): void {
    this.features.push(feature);
  }

  /** Puts the body on the ground under the viewport camera, facing its way. */
  private spawnPlace(): void {
    const camera = this.lease.camera();
    const world = this.player.getCollisionWorld();
    const feet = new THREE.Vector3();
    playerSpawnResolveFeetUnderCamera(camera, world, feet);
    const forward = camera.getWorldDirection(new THREE.Vector3());
    const yaw = Math.atan2(forward.x, forward.z);
    this.locomotion.body.placeAt(feet, yaw, world);
    this.rig.setYawRadians(yaw + Math.PI);
    this.rig.placeUnderHead(feet);
  }

  /**
   * Runs one headset frame: poses, body, features, then the editor frame drawn
   * into the headset; deferred editor work runs right after.
   *
   * @param time Frame time in milliseconds.
   */
  private frame(time: number): void {
    if (this.isEnded || !this.slots || !this.hands) return;
    const started = performance.now();
    const context = this.frameContext(time, this.slots, this.hands);
    this.posesUpdate();
    this.slots.sample();
    this.locomotion.update(this.rig, this.slots, context.world, context.deltaSeconds);
    this.rig.root.updateMatrixWorld(true);
    this.hands.update(context.deltaSeconds);
    this.featuresUpdate(context);
    this.host.frameLoop.externalFrameStep(this.external);
    this.stats.frameRecord(started, performance.now() - started, this.pump.getLastFlushMilliseconds());
    this.pump.flushAfterFrame();
  }

  /**
   * Builds this frame's context.
   *
   * @param time Frame time in milliseconds.
   * @param slots Hand input slots.
   * @param hands Hands.
   * @returns Context.
   */
  private frameContext(time: number, slots: VrHandSlots, hands: VrHands): VrFrameContext {
    const step = this.lastTime === null ? 0 : (time - this.lastTime) / 1000;
    this.lastTime = time;
    const deltaSeconds = Math.min(VR_SESSION_MAX_STEP_SECONDS, Math.max(0, step));
    const world = this.player.getCollisionWorld();
    const context = this.context;
    context.rig = this.rig;
    context.slots = slots;
    context.hands = hands;
    context.world = world;
    context.deltaSeconds = deltaSeconds;
    context.nowSeconds = time / 1000;
    return context;
  }

  /**
   * Updates every feature in order.
   *
   * @param context Frame context.
   */
  private featuresUpdate(context: VrFrameContext): void {
    for (let index = 0; index < this.features.length; index++) this.features[index]?.update(context);
  }

  /** Applies this frame's headset pose to the rig camera. */
  private posesUpdate(): void {
    this.rig.root.updateMatrixWorld(true);
    this.host.renderer().xr.updateCamera(this.rig.camera);
  }

  /**
   * Returns the viewport prepared around the headset draw, with its camera on
   * the head (unless a feature placed it this frame).
   *
   * @returns Borrowed viewport.
   */
  private externalViewport(): ViewportEditor {
    if (!this.isCameraPlacedByFeature) this.leaseFollowHead();
    this.isCameraPlacedByFeature = false;
    return this.lease.viewport;
  }

  /** Puts the borrowed viewport camera on the head. */
  private leaseFollowHead(): void {
    this.rig.camera.getWorldPosition(this.headPosition);
    this.rig.camera.getWorldQuaternion(this.headQuaternion);
    this.lease.place(this.headPosition, this.headQuaternion, this.lease.camera().fov);
  }

  /** Draws the scene into the headset. */
  private externalRender(): void {
    vrFrameRender(this.host.renderer(), this.host.scene(), this.rig.camera, this.host.clearColor());
  }

  /** Ends the session (the headset frame loop stops when it ended). */
  end(): void {
    if (this.isEnded) return;
    void this.session.end().catch(() => this.teardown());
  }

  /** Stops every loop and gives the editor its frames, camera and toys back. */
  teardown(): void {
    if (this.isEnded) return;
    this.isEnded = true;
    this.host.renderer().setAnimationLoop(null);
    this.features.forEach((feature) => feature.dispose());
    this.features.length = 0;
    this.hands?.dispose();
    this.slots?.dispose();
    this.locomotion.dispose();
    this.host.helperRemove(this.rig.root);
    this.player.setExternalPlay(null);
    this.lease.release();
    this.pump.uninstall();
    this.host.frameLoop.externalDriverEnd();
  }

  /**
   * Tells whether the runtime was torn down.
   *
   * @returns True after teardown.
   */
  getIsEnded(): boolean {
    return this.isEnded;
  }
}
