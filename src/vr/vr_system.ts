import type { PlayerSystem } from '@/player/player_system.js';
import type { Viewport3D } from '@/viewports/core/viewport_3d.js';
import { VrViewportCameraLease } from '@/vr/rig/vr_viewport_camera_lease.js';
import { vrBreadcrumbs } from '@/vr/session/vr_breadcrumbs.js';
import { VrSafeStart } from '@/vr/session/vr_safe_start.js';
import { vrSessionRequest } from '@/vr/session/vr_session_request.js';
import type { VrSessionBackend } from '@/vr/session/vr_session_backend.js';
import { VrSessionBackendXr } from '@/vr/session/vr_session_backend_xr.js';
import { VrSessionRuntime } from '@/vr/session/vr_session_runtime.js';
import { VrSimBackend } from '@/vr/simulate/vr_sim_backend.js';
import {
  vrSessionSupportCheck,
  vrSessionXrSystem,
  vrSupportReport,
  type VrSupportReport,
} from '@/vr/session/vr_session_support.js';
import type { VrFeature } from '@/vr/vr_feature.js';
import type { VrSystemHost } from '@/vr/vr_system_host.js';

/** What the editor says when the session ended while the headset was put down. */
export const VR_SYSTEM_ENDED_PAUSED = 'VR stopped while the headset was inactive. Press Start VR to enter again.';

/**
 * Time a stalled session gets to end on its own before it is torn down
 * (milliseconds).
 */
export const VR_SYSTEM_STALL_END_MILLISECONDS = 1500;

/** What the status bar suggests after a stalled headset session. */
export const VR_SYSTEM_STALL_HINT =
  'Reload the page (the view is now VR-ready) and press Start VR again; the Debug Menu VR tab lists the steps reached.';

/** Where the VR mode is in its life. */
export type VrSystemState = 'idle' | 'starting' | 'running';

/** What a starting session borrows from the editor. */
interface VrSystemStartParts {
  player: PlayerSystem;
  viewport: Viewport3D;
}

/** Builds the VR features of a starting session. */
export type VrSystemFeatureFactory = (runtime: VrSessionRuntime, host: VrSystemHost) => readonly VrFeature[];

/**
 * VR mode of the editor: checks whether a headset can be used, opens and ends
 * the immersive session, and runs the session's runtime. The Debug Menu's VR
 * tab is its only control.
 */
export class VrSystem {
  private runtime: VrSessionRuntime | null = null;
  private state: VrSystemState = 'idle';
  private support: VrSupportReport | null = null;
  private lastError: string | null = null;
  private stallMessage: string | null = null;
  private readonly listeners = new Set<() => void>();
  /** Minimal headset session for finding where a headset problem lies. */
  readonly safe: VrSafeStart;

  /**
   * Creates the VR system.
   *
   * @param host Editor host.
   * @param featureFactory Builds the features of each session.
   */
  constructor(
    private readonly host: VrSystemHost,
    private readonly featureFactory: VrSystemFeatureFactory = () => [],
  ) {
    this.safe = new VrSafeStart(host);
    this.safe.subscribe(() => this.changed());
  }

  /**
   * Asks the browser whether a headset can be used and remembers the answer.
   *
   * @returns Report.
   */
  async supportCheck(): Promise<VrSupportReport> {
    const xr = vrSessionXrSystem(this.host.targetWindow);
    this.support = await vrSessionSupportCheck(xr, this.host.targetWindow.isSecureContext);
    this.changed();
    return this.support;
  }

  /**
   * Returns the last availability answer.
   *
   * @returns Report, or null before the first check.
   */
  getSupport(): VrSupportReport | null {
    return this.support;
  }

  /**
   * Returns the state.
   *
   * @returns State.
   */
  getState(): VrSystemState {
    return this.state;
  }

  /**
   * Returns why the last start failed.
   *
   * @returns Message, or null.
   */
  getLastError(): string | null {
    return this.lastError;
  }

  /**
   * Returns the running session's runtime.
   *
   * @returns Runtime, or null.
   */
  getRuntime(): VrSessionRuntime | null {
    return this.runtime;
  }

  /**
   * Starts VR, or stops it while it runs. Call from a click (browsers only open
   * headset sessions inside a user gesture).
   *
   * @returns Resolves when the session started, failed or ended.
   */
  async toggle(): Promise<void> {
    if (this.state === 'running') return this.stop();
    if (this.state === 'idle') return this.start();
  }

  /**
   * Opens the headset session and starts the runtime.
   *
   * @returns Resolves when started or failed.
   */
  async start(): Promise<void> {
    const xr = vrSessionXrSystem(this.host.targetWindow);
    if (!xr && typeof this.startParts() !== 'string') return this.startFailed(vrSupportReport('no_webxr').message);
    return this.startWith(async () => new VrSessionBackendXr(this.host, await vrSessionRequest(xr as XRSystem)));
  }

  /**
   * Opens a session on a backend and starts its runtime. The backend is opened
   * right away (inside the caller's click, as browsers require).
   *
   * @param backendOpen Opens the headset or simulator backend.
   * @returns Resolves when started, failed or ended while starting.
   */
  async startWith(backendOpen: () => Promise<VrSessionBackend>): Promise<void> {
    const parts = this.startParts();
    if (typeof parts === 'string') return this.startFailed(parts);
    this.stateSet('starting');
    try {
      await this.runtimeStart(await backendOpen(), parts);
    } catch (error) {
      this.startError(error);
    }
  }

  /**
   * Starts the desktop VR simulator: the same session on the perspective
   * viewport, with keyboard and mouse standing in for the headset.
   *
   * @returns Resolves when started or failed.
   */
  async simulate(): Promise<void> {
    const viewport = this.host.perspectiveViewport();
    vrBreadcrumbs.begin('starting the VR simulator');
    return this.startWith(async () => {
      if (!viewport) throw new Error('VR needs a perspective viewport.');
      return new VrSimBackend(this.host, viewport.getContentElement());
    });
  }

  /**
   * Cleans up after a start that threw.
   *
   * @param error What went wrong.
   */
  private startError(error: unknown): void {
    this.runtimeDrop();
    const message = `Could not start VR: ${error instanceof Error ? error.message : String(error)}`;
    vrBreadcrumbs.add(message);
    this.startFailed(message);
  }

  /**
   * Builds and starts the runtime of an opened session; stops quietly when the
   * session ends while it starts (its end already tore the runtime down).
   *
   * @param backend Headset or simulator.
   * @param parts Play-mode system and viewport the session uses.
   */
  private async runtimeStart(backend: VrSessionBackend, parts: VrSystemStartParts): Promise<void> {
    const lease = new VrViewportCameraLease(parts.viewport);
    const runtime = new VrSessionRuntime(this.host, backend, parts.player, lease);
    this.runtime = runtime;
    backend.onEnded(() => this.sessionEnded(runtime));
    backend.onStalled?.((reason) => this.sessionStalled(runtime, reason));
    await runtime.start();
    if (runtime.getIsEnded()) return;
    vrBreadcrumbs.add('editor attached to the session');
    this.featureFactory(runtime, this.host).forEach((feature) => runtime.featureAdd(feature));
    await runtime.warm();
    if (runtime.getIsEnded()) return;
    vrBreadcrumbs.add('VR running');
    this.lastError = null;
    this.stateSet('running');
    this.host.showStatusMessage(backend.kind === 'simulator' ? 'VR simulator started' : 'VR started');
  }

  /**
   * Collects what a session needs, or says why VR cannot start right now.
   *
   * @returns Parts, or the reason VR cannot start.
   */
  private startParts(): VrSystemStartParts | string {
    if (this.state !== 'idle' || this.safe.getMode()) return 'VR is already starting or running.';
    const player = this.host.playerSystem();
    if (!player) return 'VR needs the play-mode system, which is not ready yet.';
    if (player.getIsPlaying()) return 'Leave play mode (Esc) before starting VR.';
    const viewport = this.host.perspectiveViewport();
    if (!viewport) return 'VR needs a perspective viewport.';
    return { player, viewport };
  }

  /**
   * Reports a failed start.
   *
   * @param message Reason.
   */
  private startFailed(message: string): void {
    this.lastError = message;
    this.stateSet('idle');
    this.host.showStatusMessage(message);
  }

  /** Ends the headset session; the runtime is torn down when it ended. */
  stop(): void {
    this.runtime?.end();
  }

  /**
   * Tears the runtime down after its session ended.
   *
   * @param runtime Runtime of the session.
   */
  private sessionEnded(runtime: VrSessionRuntime): void {
    const wasPaused = runtime.pause.isPaused();
    runtime.teardown();
    if (this.runtime !== runtime) return;
    this.runtime = null;
    vrBreadcrumbs.add(wasPaused ? 'session ended while the headset was inactive' : 'session ended');
    const message = this.stallMessage ?? (wasPaused ? VR_SYSTEM_ENDED_PAUSED : 'VR stopped');
    if (this.stallMessage) this.lastError = this.stallMessage;
    this.stallMessage = null;
    this.stateSet('idle');
    this.host.showStatusMessage(message);
  }

  /**
   * Ends a stalled session and gives the desktop back, even when the headset
   * runtime never confirms the end.
   *
   * @param runtime Runtime of the session.
   * @param reason Why it stalled.
   */
  private sessionStalled(runtime: VrSessionRuntime, reason: string): void {
    if (this.runtime !== runtime) return;
    this.stallMessage = `VR stopped: ${reason}. ${VR_SYSTEM_STALL_HINT}`;
    runtime.end();
    setTimeout(() => {
      if (this.runtime === runtime) this.sessionEnded(runtime);
    }, VR_SYSTEM_STALL_END_MILLISECONDS);
  }

  /** Tears down a runtime whose start failed. */
  private runtimeDrop(): void {
    const runtime = this.runtime;
    this.runtime = null;
    if (!runtime) return;
    runtime.teardown();
    void runtime.backend.end().catch(() => undefined);
  }

  /**
   * Listens for state and availability changes.
   *
   * @param listener Called after each change.
   * @returns Stops listening.
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Changes the state and tells the listeners.
   *
   * @param state New state.
   */
  private stateSet(state: VrSystemState): void {
    this.state = state;
    this.changed();
  }

  /** Tells the listeners something changed. */
  private changed(): void {
    this.listeners.forEach((listener) => listener());
  }

  /** Ends a running session and forgets the listeners. */
  dispose(): void {
    this.runtimeDrop();
    this.listeners.clear();
  }
}
