import * as THREE from 'three';
import type { LayoutRenderLoopExternalRender } from '@/layout/setup/layout_render_loop.js';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import type { PlayerSystem } from '@/player/player_system.js';
import { playerSpawnResolveFeetUnderCamera } from '@/player/spawn/player_spawn_ground.js';
import type { ViewportEditor } from '@/viewports/core/viewport_editor.js';
import { VrFramePump } from '@/vr/frame/vr_frame_pump.js';
import { VrFrameStats } from '@/vr/frame/vr_frame_stats.js';
import type { VrHandSlots } from '@/vr/input/vr_hand_slots.js';
import { VrHands } from '@/vr/hands/vr_hands.js';
import { VrLocomotion } from '@/vr/locomotion/vr_locomotion.js';
import { vrLocomotionHasGroundBelow } from '@/vr/locomotion/vr_locomotion_body.js';
import { VR_LOCOMOTION_VOID_FLOOR_Y } from '@/vr/locomotion/vr_locomotion_constants.js';
import { VrRig } from '@/vr/rig/vr_rig.js';
import { VrViewportCameraLease } from '@/vr/rig/vr_viewport_camera_lease.js';
import type { VrFeature, VrFrameContext } from '@/vr/vr_feature.js';
import type { VrSystemHost } from '@/vr/vr_system_host.js';
import type { VrSessionBackend } from './vr_session_backend.js';
import { VrSessionPause } from './vr_session_pause.js';
import { VrSessionWarm } from './vr_session_warm.js';

/**
 * CSG milliseconds a frame may carry while dragging in VR (the pump holds other
 * work back past 4 ms).
 */
export const VR_LIVE_CSG_BUDGET_MS = 3;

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
  /** Everything the VR features draw, under one group (warmed, then shown). */
  readonly helpers = new THREE.Group();
  private readonly warmer: VrSessionWarm;
  readonly locomotion: VrLocomotion;
  slots: VrHandSlots | null = null;
  hands: VrHands | null = null;
  /** True when a feature placed the borrowed camera this frame. */
  isCameraPlacedByFeature = false;
  private readonly features: VrFeature[] = [];
  private readonly external: LayoutRenderLoopExternalRender;
  private readonly headPosition = new THREE.Vector3();
  private readonly headQuaternion = new THREE.Quaternion();
  readonly pause = new VrSessionPause();
  private context = {} as VrFrameContext;
  private isEnded = false;
  private isDesktopTaken = false;

  /**
   * Prepares a runtime for a session.
   *
   * @param host Editor host.
   * @param backend Headset or simulator.
   * @param player Play-mode system (collision and toys).
   * @param lease Borrowed perspective viewport camera.
   */
  constructor(
    private readonly host: VrSystemHost,
    readonly backend: VrSessionBackend,
    readonly player: PlayerSystem,
    readonly lease: VrViewportCameraLease,
  ) {
    this.helpers.name = 'VR Helpers';
    this.helpers.visible = false;
    this.warmer = new VrSessionWarm(host, this.helpers, this.rig.camera);
    this.layer = {
      helperAdd: (object) => this.helpers.add(object),
      helperRemove: (object) => this.helpers.remove(object),
    };
    this.locomotion = new VrLocomotion(this.layer);
    this.external = { viewport: () => this.externalViewport(), render: () => this.externalRender() };
  }

  /**
   * Hands the session to the renderer and starts the headset frame loop. A
   * desktop tool caught mid-operation (an extrude, a gizmo drag) is cancelled
   * first, as Esc would. When the session ended while it was opening, the slots
   * are freed and nothing more is taken from the editor.
   *
   * @returns Resolves once the first frame can run.
   */
  async start(): Promise<void> {
    if (this.host.desktopModalCancel?.()) this.host.showStatusMessage('Cancelled the desktop tool for VR');
    this.host.helperAdd(this.rig.root);
    this.host.helperAdd(this.helpers);
    const slots = await this.backend.start(this.rig, (time) => this.frame(time));
    if (this.isEnded) return slots.dispose();
    this.slots = slots;
    this.backend.onVisibility((isVisible, isHidden) => this.visibilityChanged(slots, isVisible, isHidden));
    this.hands = new VrHands(slots, this.layer);
    this.isDesktopTaken = true;
    this.player.setExternalPlay(this.locomotion.body);
    this.spawnPlace();
    this.pump.install(this.host.targetWindow);
    this.host.desktopOverlaysShow?.(false);
    this.host.liveCsgBudgetSet?.(VR_LIVE_CSG_BUDGET_MS);
    this.host.frameLoop.externalDriverBegin();
  }

  /**
   * Compiles the shaders of everything VR draws before showing it (see
   * {@link VrSessionWarm}); the first frames would otherwise compile them
   * mid-frame.
   *
   * @returns Resolves once warmed (or given up).
   */
  warm(): Promise<void> {
    return this.warmer.begin();
  }

  /**
   * Adds a feature updated every frame after the body moved (disposed right
   * away when the session already ended).
   *
   * @param feature Feature.
   */
  featureAdd(feature: VrFeature): void {
    if (this.isEnded) return feature.dispose();
    this.features.push(feature);
  }

  /**
   * Follows the session's visibility: input is blocked while not focused, and
   * the session clock holds while hidden (the headset put down). The headset
   * frame loop keeps its frame request open, so frames resume by themselves.
   *
   * @param slots Hand input slots.
   * @param isVisible True when focused.
   * @param isHidden True when hidden.
   */
  private visibilityChanged(slots: VrHandSlots, isVisible: boolean, isHidden: boolean): void {
    slots.blurSet(!isVisible);
    if (isHidden && !this.pause.isPaused()) this.hiddenBegin();
    else if (!isHidden) this.worldFreeze(false);
    if (!isHidden) this.pause.show();
  }

  /**
   * Pauses for a hidden session. A local session holds its toys too; in a
   * collaboration room (owner or guest) the shared toys and the connection keep
   * running and only this headset's drawing and input pause.
   */
  private hiddenBegin(): void {
    const isNetworked = this.player.isNetworked();
    this.pause.hide(isNetworked ? 'room keeps running' : 'world held');
    this.worldFreeze(!isNetworked);
  }

  /**
   * Holds or releases the own toys.
   *
   * @param isFrozen True to hold.
   */
  private worldFreeze(isFrozen: boolean): void {
    this.player.getBallSystem().setFrozen(isFrozen);
  }

  /**
   * Starts the first frame after the headset was inactive afresh: hands and
   * controllers are matched to the session's input again, and smoothing and
   * hand velocities are forgotten so nothing is flung by the jump in pose.
   *
   * @param slots Hand input slots.
   * @param hands Hands.
   */
  private resumeApply(slots: VrHandSlots, hands: VrHands): void {
    const live = this.backend.inputSourcesLive?.();
    if (live) slots.sourcesPrune(live);
    hands.resume();
    for (let index = 0; index < this.features.length; index++) this.features[index]?.resume?.();
  }

  /** Puts the body on the ground under the viewport camera, facing its way. */
  private spawnPlace(): void {
    const camera = this.lease.camera();
    const world = this.player.getCollisionWorld();
    const feet = new THREE.Vector3();
    playerSpawnResolveFeetUnderCamera(camera, world, feet);
    if (feet.y > VR_LOCOMOTION_VOID_FLOOR_Y && !vrLocomotionHasGroundBelow(world, feet, new THREE.Vector3()))
      feet.y = VR_LOCOMOTION_VOID_FLOOR_Y;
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
    if (this.pause.takeResumed()) this.resumeApply(this.slots, this.hands);
    this.backend.posesUpdate(this.rig, context.deltaSeconds);
    this.slots.sample();
    this.locomotion.update(this.rig, this.slots, context.world, context.deltaSeconds);
    this.rig.root.updateMatrixWorld(true);
    this.hands.update(context.deltaSeconds, this.rig);
    this.featuresUpdate(context);
    this.host.frameLoop.externalFrameStep(this.external);
    this.backend.renderAfterFrame(this.rig);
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
    const deltaSeconds = this.pause.step(time);
    const world = this.player.getCollisionWorld();
    const context = this.context;
    context.rig = this.rig;
    context.slots = slots;
    context.hands = hands;
    context.world = world;
    context.deltaSeconds = deltaSeconds;
    context.nowSeconds = this.pause.nowSeconds(time);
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
    this.warmer.step();
    this.backend.renderInFrame(this.rig);
  }

  /** Ends the session (the headset frame loop stops when it ended). */
  end(): void {
    if (this.isEnded) return;
    void this.backend.end().catch(() => this.teardown());
  }

  /** Stops every loop and gives the editor its frames, camera and toys back. */
  teardown(): void {
    if (this.isEnded) return;
    this.isEnded = true;
    this.warmer.done();
    this.worldFreeze(false);
    this.backend.stop();
    this.features.forEach((feature) => feature.dispose());
    this.features.length = 0;
    this.hands?.dispose();
    this.slots?.dispose();
    this.locomotion.dispose();
    this.host.helperRemove(this.rig.root);
    this.host.helperRemove(this.helpers);
    this.lease.release();
    if (this.isDesktopTaken) this.desktopGiveBack();
  }

  /** Gives the editor back what start took: play, frames, overlays and CSG time. */
  private desktopGiveBack(): void {
    this.isDesktopTaken = false;
    this.player.setExternalPlay(null);
    this.pump.uninstall();
    this.host.desktopOverlaysShow?.(true);
    this.host.liveCsgBudgetSet?.(null);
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
