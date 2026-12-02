import * as THREE from 'three';
import type { ManagerInput } from '@/input/manager_input.js';
import type { EditorWindow } from '@/editor/window/editor_window.js';
import type { Viewport3D } from '@/viewports/core/viewport_3d.js';
import type { ViewportEditor } from '@/viewports/core/viewport_editor.js';
import { PlayerSpawnState } from './player_spawn_state.js';
import { PlayerCollisionWorld } from './collision/player_collision_world.js';
import { PlayerFigurineMarker } from './figurine/player_figurine_marker.js';
import { PlayerFigurinePlacement } from './figurine/player_figurine_placement.js';
import { PlayerPlaySession, type PlayerPresencePose } from './session/player_play_session.js';
import { PlayerPlayTool } from './tool/player_play_tool.js';
import { playerFigurineCreateToolbarButton, playerFigurineSetButtonActive } from './ui/player_figurine_button.js';
import { playerCharacterEnsureModelLoaded } from './character/player_character_model_loader.js';
import { PlayerBallSystem } from './ball/player_ball_system.js';
import type { PlayerBallLink } from './ball/player_ball_link.js';
import type { PlayerHelperLayer } from './player_helper_layer.js';
import type { PlayerBallMotion } from './ball/player_ball_players.js';

/** Host surface used to wire the player system into the editor layout. */
export interface PlayerSystemHost {
  worldRoot: THREE.Object3D;
  inputManager: ManagerInput;
  getEditorWindow: () => EditorWindow | null;
  getPerspectiveViewports: () => readonly Viewport3D[];
  getInteractiveViewports: () => readonly ViewportEditor[];
  showStatusMessage: (message: string) => void;
  helperAdd: (object: THREE.Object3D) => void;
  helperRemove: (object: THREE.Object3D) => void;
  onPlayModeChanged?: (isPlaying: boolean) => void;
}

/** Status shown after the figurine set a spawn; replaces the drag hint. */
export const PLAYER_SYSTEM_SPAWN_SET_STATUS = 'Play spawn set — press Space over a perspective view to play';

/**
 * Refreshes the figurine buttons and replaces the drag hint after a spawn was
 * placed.
 *
 * @param refresh Updates the figurine button state.
 * @param showStatusMessage Shows a status bar message.
 */
export function playerSystemSpawnPlaced(refresh: () => void, showStatusMessage: (message: string) => void): void {
  refresh();
  showStatusMessage(PLAYER_SYSTEM_SPAWN_SET_STATUS);
}

/**
 * Play that runs outside the desktop play session, such as VR, sharing the
 * collision world and the toys.
 */
export interface PlayerExternalPlay {
  /**
   * Returns where the outside player's body stands and how fast it moves.
   *
   * @returns Feet and velocity, or null while it has no body yet.
   */
  getBodyMotion(): PlayerBallMotion | null;
}

/** Self-contained play-mode system: figurine placement, Space enter, ESC exit. */
export class PlayerSystem {
  private readonly host: PlayerSystemHost;
  private readonly spawnState: PlayerSpawnState;
  private readonly collisionWorld: PlayerCollisionWorld;
  private readonly ballSystem: PlayerBallSystem;
  private readonly figurineMarker: PlayerFigurineMarker;
  private readonly placement: PlayerFigurinePlacement;
  private readonly session: PlayerPlaySession;
  private readonly playTool: PlayerPlayTool;
  private readonly toolbarButtons: HTMLButtonElement[];
  private isDisposed: boolean;
  private externalPlay: PlayerExternalPlay | null = null;

  /**
   * Creates the player system and wires figurine buttons onto viewports.
   *
   * @param host Layout host dependencies.
   */
  constructor(host: PlayerSystemHost) {
    this.host = host;
    this.spawnState = new PlayerSpawnState();
    this.collisionWorld = new PlayerCollisionWorld();
    this.collisionWorld.setWorldRoot(host.worldRoot);
    this.ballSystem = new PlayerBallSystem({
      view: { helperAdd: host.helperAdd, helperRemove: host.helperRemove },
      collisionWorld: this.collisionWorld,
      isPlaying: () => this.getIsAnyPlayActive(),
      localPlayer: () => this.externalPlay?.getBodyMotion() ?? this.session.getBodyMotion(),
    });
    const helperLayer: PlayerHelperLayer = { helperAdd: host.helperAdd, helperRemove: host.helperRemove };
    this.figurineMarker = new PlayerFigurineMarker(helperLayer);
    this.placement = new PlayerFigurinePlacement(
      this.spawnState,
      this.figurineMarker,
      host.worldRoot,
      helperLayer,
      () => host.getPerspectiveViewports(),
      () => playerSystemSpawnPlaced(() => this.refreshButtonActiveState(), host.showStatusMessage),
    );
    this.session = new PlayerPlaySession({
      inputManager: host.inputManager,
      worldRoot: host.worldRoot,
      helperLayer,
      spawnState: this.spawnState,
      figurineMarker: this.figurineMarker,
      collisionWorld: this.collisionWorld,
      ballSystem: this.ballSystem,
      getPerspectiveViewports: () => host.getPerspectiveViewports(),
      showStatusMessage: (message) => host.showStatusMessage(message),
      ...(host.onPlayModeChanged ? { onPlayModeChanged: host.onPlayModeChanged } : {}),
    });
    this.playTool = new PlayerPlayTool(this.session);
    this.toolbarButtons = [];
    this.isDisposed = false;
    this.installFigurineButtons();
    void playerCharacterEnsureModelLoaded();
  }

  /**
   * Handles a global keydown for entering play mode with Space.
   *
   * @param event Browser keyboard event.
   * @returns True when the event was consumed.
   */
  tryHandleGlobalKeyDown(event: KeyboardEvent): boolean {
    if (this.isDisposed) {
      return false;
    }
    if (this.getIsAnyPlayActive()) {
      return false;
    }
    if (event.code !== 'Space' && event.key !== ' ') {
      return false;
    }
    if (event.repeat) {
      return true;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return false;
    }
    return this.tryBeginPlayMode();
  }

  /** Reinstalls figurine buttons after viewport kind changes or detach. */
  refreshViewportChrome(): void {
    if (this.isDisposed) {
      return;
    }
    this.installFigurineButtons();
  }

  /**
   * Returns whether play mode is active.
   *
   * @returns True while playing.
   */
  getIsPlaying(): boolean {
    return this.session.getIsActive();
  }

  /**
   * Returns whether desktop play mode or an outside play (VR) is active.
   *
   * @returns True while any play runs.
   */
  getIsAnyPlayActive(): boolean {
    return this.session.getIsActive() || this.externalPlay !== null;
  }

  /**
   * Starts or ends an outside play (VR), which then owns the toys and the
   * collision world like desktop play mode does. Callers start it only while
   * desktop play mode is off.
   *
   * @param play Outside play, or null when it ended.
   */
  setExternalPlay(play: PlayerExternalPlay | null): void {
    this.externalPlay = play;
    if (play) this.collisionWorld.activate();
    else this.collisionWorld.release();
  }

  /**
   * Returns the level collision the player bodies move in.
   *
   * @returns Collision world.
   */
  getCollisionWorld(): PlayerCollisionWorld {
    return this.collisionWorld;
  }

  /**
   * Returns the toys (balls, keyboard, grapple beams).
   *
   * @returns Ball system.
   */
  getBallSystem(): PlayerBallSystem {
    return this.ballSystem;
  }

  /**
   * Returns the play-mode pose shared with collaborators.
   *
   * @returns Pose, or null outside play mode.
   */
  getPresencePose(): PlayerPresencePose | null {
    return this.session.getPresencePose();
  }

  /**
   * Tells whether play is shared with a collaboration room (as owner or guest).
   *
   * @returns True in a room.
   */
  isNetworked(): boolean {
    return this.ballSystem.isLinked();
  }

  /**
   * Connects thrown balls to the collaboration room.
   *
   * @param link Room link, or null outside rooms with toy support.
   */
  setBallLink(link: PlayerBallLink | null): void {
    this.ballSystem.setLink(link);
  }

  /**
   * Tints the local third-person character toward the member's room color, or
   * restores the default colors outside a room.
   *
   * @param color Member color, or null when not in a room.
   */
  setRoomColor(color: number | null): void {
    this.session.setRoomColor(color);
  }

  /** Disposes figurine UI, markers, and active play mode. */
  dispose(): void {
    if (this.isDisposed) {
      return;
    }
    this.isDisposed = true;
    if (this.session.getIsActive()) {
      this.session.exit();
    }
    this.session.dispose();
    this.ballSystem.dispose();
    this.placement.dispose();
    this.figurineMarker.dispose();
    this.collisionWorld.release();
    this.removeFigurineButtons();
  }

  /**
   * Starts play mode as a single-use exclusive tool.
   *
   * @returns True when play mode started.
   */
  private tryBeginPlayMode(): boolean {
    const editorWindow = this.host.getEditorWindow();
    if (!editorWindow) {
      return false;
    }
    if (editorWindow.activeTool?.isBusy()) {
      return false;
    }
    if (!this.session.tryEnter()) {
      return false;
    }
    editorWindow.useTool(this.playTool);
    return true;
  }

  /**
   * Places the play spawn at a pose, as dropping the figurine there does.
   *
   * @param feetPosition World feet position.
   * @param yawRadians Facing yaw (atan2 of the view direction's x and z).
   */
  spawnPlace(feetPosition: THREE.Vector3, yawRadians: number): void {
    if (this.session.getIsActive()) return;
    this.spawnState.placeSpawn(feetPosition, yawRadians);
    this.figurineMarker.showAt(feetPosition, yawRadians);
    playerSystemSpawnPlaced(() => this.refreshButtonActiveState(), this.host.showStatusMessage);
  }

  /** Clears the play spawn, as clicking the figurine button does. */
  spawnClear(): void {
    this.clearSpawnFromButton();
  }

  /**
   * Tells whether a play spawn is placed.
   *
   * @returns True when play starts at the figurine.
   */
  hasSpawn(): boolean {
    return this.spawnState.hasSpawnPoint();
  }

  /** Clears the placed spawn and updates toolbar button state. */
  private clearSpawnFromButton(): void {
    if (this.session.getIsActive()) {
      return;
    }
    if (!this.spawnState.hasSpawnPoint()) {
      this.host.showStatusMessage('Drag the figurine into the scene to set a play spawn');
      return;
    }
    this.spawnState.clearSpawn();
    this.figurineMarker.clear();
    this.refreshButtonActiveState();
    this.host.showStatusMessage('Play spawn cleared — Space uses the current camera');
  }

  /** Installs figurine buttons next to each perspective viewport title. */
  private installFigurineButtons(): void {
    this.removeFigurineButtons();
    const viewports = this.host.getPerspectiveViewports();
    for (let index = 0; index < viewports.length; index++) {
      const viewport = viewports[index];
      if (!viewport) {
        continue;
      }
      this.installButtonOnViewport(viewport);
    }
    this.refreshButtonActiveState();
  }

  /**
   * Creates and inserts one figurine button on a perspective viewport toolbar.
   *
   * @param viewport Perspective viewport.
   */
  private installButtonOnViewport(viewport: Viewport3D): void {
    const toolbar = viewport.getViewportToolbar();
    const ownerDocument = toolbar.getElement().ownerDocument;
    const button = playerFigurineCreateToolbarButton(
      ownerDocument,
      (event) => this.placement.beginDrag(event),
      () => this.clearSpawnFromButton(),
    );
    toolbar.insertControlAfterTitle(button);
    this.toolbarButtons.push(button);
  }

  /** Removes previously installed figurine buttons from the DOM. */
  private removeFigurineButtons(): void {
    for (let index = 0; index < this.toolbarButtons.length; index++) {
      const button = this.toolbarButtons[index];
      button?.parentElement?.removeChild(button);
    }
    this.toolbarButtons.length = 0;
  }

  /** Syncs active styling on all figurine buttons from spawn state. */
  private refreshButtonActiveState(): void {
    const active = this.spawnState.hasSpawnPoint();
    for (let index = 0; index < this.toolbarButtons.length; index++) {
      const button = this.toolbarButtons[index];
      if (button) {
        playerFigurineSetButtonActive(button, active);
      }
    }
  }
}
