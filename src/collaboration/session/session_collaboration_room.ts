import { solidScriptSystemPlayersSet } from '@/solid_script/language/solid_script_system.js';
import { CURVES_COLLABORATION_REQUEST_NAME } from '@/collaboration/session/curves_collaboration.js';
import type { HostCollaborationEditor } from '@/collaboration/host/host_collaboration_editor.js';
import type { SocketCollaborationMessage } from '@/collaboration/net/socket_collaboration_types.js';
import { PresenceCollaborationSession } from '@/collaboration/presence/session_collaboration_presence.js';
import { ScriptCollaborationSession } from '@/collaboration/session/session_collaboration_script_presence.js';
import { ToysCollaborationSession } from '@/collaboration/toys/session_collaboration_toys.js';
import { HistoryCollaborationObserver } from '@/collaboration/session/session_collaboration_history.js';
import { LocksCollaborationSession } from '@/collaboration/session/session_collaboration_locks.js';
import { ToolsCollaborationGuard } from '@/collaboration/session/session_collaboration_tools.js';
import { StreamsCollaborationSession } from '@/collaboration/session/session_collaboration_streams.js';
import {
  SyncCollaborationSession,
  type SyncCollaborationRemoteEdit,
} from '@/collaboration/session/session_collaboration_sync.js';
import {
  sessionCollaborationSlot,
  sessionCollaborationStrings,
  type SessionCollaborationEvents,
  type SessionCollaborationMember,
  type SessionCollaborationTransport,
} from '@/collaboration/session/session_collaboration_types.js';
import { VisualsCollaborationSession } from '@/collaboration/session/session_collaboration_visuals.js';
import { LIVE_COLLABORATION_INTERVAL_MS } from '@/collaboration/sync/live_collaboration_ticker.js';
import { MemberCollaborationRoster } from '@/collaboration/sync/member_collaboration_roster.js';
import { getTextureMapCache } from '@/texture/library/texture_map_cache.js';
import { textureSourceGateSet } from '@/texture/library/texture_source_gate.js';
import { SnapshotCollaborationOwner } from '@/collaboration/snapshot/owner_collaboration_snapshot.js';
import type { SnapshotCollaborationHistory } from '@/collaboration/snapshot/store_collaboration_snapshot.js';
import { projectFolderCurrent } from '@/project/fs/project_folder_current.js';
import { projectHistoryStoreFor, projectHistoryStoreMemory } from '@/project/history/core/project_history_store.js';
import {
  BINARY_FRAME_KIND_TOY,
  BINARY_FRAME_KIND_PRESENCE,
  type EditOperation,
} from '@/collaboration/shared/protocol_definitions.js';

/** Interval of the safety commit that catches edits made outside commands. */
export const SESSION_COLLABORATION_POLL_MS = 250;
/** Shown when a member tries to open a local texture folder. */
export const SESSION_COLLABORATION_TEXTURE_SOURCE_MESSAGE =
  'Only the room owner provides textures. Leave the room to open your own folder.';
/** Delay used to coalesce overlay updates. */
const SESSION_COLLABORATION_VISUALS_MS = 16;

/** Lock list entry of room.joined. */
export interface SessionCollaborationLockList {
  by: number;
  ids: string[];
}

/**
 * One joined room: wires selection locks, per-user history, the edit loop,
 * streams and overlays into the editor, and dispatches room messages.
 */
export class SessionCollaborationRoom {
  readonly roster: MemberCollaborationRoster;
  readonly sync: SyncCollaborationSession;
  readonly locks: LocksCollaborationSession;
  readonly history: HistoryCollaborationObserver;
  readonly streams: StreamsCollaborationSession;
  readonly visuals: VisualsCollaborationSession;
  readonly presence: PresenceCollaborationSession;
  readonly scriptPresence: ScriptCollaborationSession;
  readonly toys: ToysCollaborationSession;
  readonly tools: ToolsCollaborationGuard;
  /**
   * This client's saves of the room; only the room owner saves periodically and
   * restores.
   */
  readonly snapshots: SnapshotCollaborationOwner;
  private readonly host: HostCollaborationEditor;
  private readonly events: SessionCollaborationEvents;
  private readonly timers: ReturnType<typeof setInterval>[];
  private readonly pointerListener: (event: PointerEvent) => void;
  private readonly visibilityListener: () => void;
  private visualsTimer: ReturnType<typeof setTimeout> | null;
  private pointersDown: number;
  private running: boolean;
  private self: number;
  private owner: boolean;

  /**
   * Creates the room session.
   *
   * @param host Editor services.
   * @param transport Relay connection.
   * @param events Runtime notifications.
   * @param roomName Room name: this client's history of the room is kept under
   *   it.
   */
  constructor(
    host: HostCollaborationEditor,
    transport: SessionCollaborationTransport,
    events: SessionCollaborationEvents,
    roomName = '',
  ) {
    this.host = host;
    this.roster = new MemberCollaborationRoster();
    this.sync = new SyncCollaborationSession(host, transport);
    const changed = (): void => this.visualsSchedule();
    this.locks = new LocksCollaborationSession(host, transport, this.sync, this.roster, changed);
    this.history = new HistoryCollaborationObserver(host, this.sync, this.roster);
    this.events = { ...events, synced: () => this.synced(events) };
    this.streams = new StreamsCollaborationSession(host, transport, this.sync, this.events);
    this.scriptPresence = new ScriptCollaborationSession(
      transport,
      this.roster,
      (node) => this.sync.replica.applier.nodes().forObject(node)?.id ?? null,
      changed,
    );
    this.visuals = new VisualsCollaborationSession(
      host,
      this.sync,
      this.roster,
      () => this.locks.remoteSelections(),
      () => this.scriptPresence.scriptingNodes(),
    );
    this.presence = new PresenceCollaborationSession(host, transport, this.roster);
    this.toys = new ToysCollaborationSession(host, transport, this.roster, this.presence.receiver);
    const parts = { host, transport, sync: this.sync, locks: this.locks, history: this.history, roster: this.roster };
    this.tools = new ToolsCollaborationGuard(parts);
    this.snapshots = new SnapshotCollaborationOwner(this.sync, host, sessionCollaborationSnapshotHistory(), roomName);
    this.timers = [];
    this.pointerListener = (event) => this.pointerTrack(event);
    this.visibilityListener = () => this.visibilityTrack();
    this.sync.inputProbeSet(() => this.pointersDown > 0);
    this.sync.operationProbeSet(() => host.operationRunning());
    this.visualsTimer = null;
    this.pointersDown = 0;
    this.running = false;
    this.self = -1;
    this.owner = false;
  }

  /**
   * Hooks the room into the editor. The owner is synchronized immediately; a
   * joiner waits for the snapshot.
   *
   * @param self Own user id.
   * @param owner True when this client created the room.
   * @param members Current members.
   * @param locks Locks held when joining.
   */
  start(
    self: number,
    owner: boolean,
    members: SessionCollaborationMember[],
    locks: SessionCollaborationLockList[],
  ): void {
    this.running = true;
    solidScriptSystemPlayersSet(() => this.roster.list().length);
    this.self = self;
    this.sync.replica.locks.selfSet(self);
    members.forEach((member) =>
      this.roster.upsert(member.user, member.name, member.owner, member.color, member.canEdit),
    );
    this.sync.permissionSet(owner || members.find((member) => member.user === self)?.canEdit === true);
    locks.forEach((entry) => this.sync.replica.locks.apply(entry.by, entry.ids, []));
    this.host.commandStack.clear();
    this.host.commandStack.observerSet(this.history);
    this.locks.install();
    this.scriptPresence.start(self);
    this.host.toolGuardSet(this.tools);
    this.texturesStart(owner);
    this.listenersAdd();
    if (owner) {
      this.sync.ownerStart();
      this.events.synced();
    }
  }

  /** Unhooks the room from the editor; the scene stays as it is. */
  stop(): void {
    if (!this.running) return;
    this.running = false;
    solidScriptSystemPlayersSet(null);
    this.listenersRemove();
    this.locks.uninstall();
    this.host.toolGuardSet(null);
    this.texturesStop();
    this.host.commandStack.observerSet(null);
    this.host.commandStack.clear();
    this.visuals.dispose();
    this.toys.stop();
    this.scriptPresence.stop();
    this.presence.stop();
    this.streams.clear();
    this.sync.clear();
    this.roster.clear();
  }

  /**
   * Dispatches a room message.
   *
   * @param message Relay message.
   */
  message(message: SocketCollaborationMessage): void {
    if (!this.running) return;
    if (message.t.startsWith('stream.')) {
      if (sessionCollaborationStreamAccepted(this.owner, message.t)) this.streams.message(message);
    } else if (message.t === 'edits') this.edits(message['list']);
    else if (message.t === 'edit.rejected') this.rejected(message);
    else if (message.t === 'verify') this.sync.verify(message);
    else if (message.t === 'locks') this.lockBroadcast(message);
    else if (message.t === 'member.permission') this.permissionChanged(message);
    else if (message.t === 'selected') this.selectedBroadcast(message);
    else if (message.t === 'script.selected') this.scriptPresence.receive(message);
    else this.membership(message);
  }

  /**
   * Applies authoritative permission state to the roster and local edit
   * boundary.
   *
   * @param message Relay permission event.
   */
  private permissionChanged(message: SocketCollaborationMessage): void {
    const member = this.roster.get(Number(message['user']));
    if (member === undefined || member.owner) return;
    member.canEdit = message['canEdit'] === true;
    if (member.user === this.self) this.sync.permissionSet(member.canEdit);
    this.events.rosterChanged();
  }

  /**
   * Reverts an edit the relay rejected.
   *
   * @param message Relay rejection.
   */
  private rejected(message: SocketCollaborationMessage): void {
    this.sync.rejected(Number(message['seq']), String(message['reason'] ?? ''), String(message['why'] ?? ''));
  }

  /**
   * Routes a binary frame to presence or the stream receiver.
   *
   * @param frame Binary frame.
   */
  binary(frame: Uint8Array): void {
    if (!this.running) return;
    if (frame[1] === BINARY_FRAME_KIND_PRESENCE) this.presence.binary(frame);
    else if (frame[1] === BINARY_FRAME_KIND_TOY) this.toys.binary(frame);
    // The owner only sends streams: a chunk arriving at the owner is never read.
    else if (!this.owner) this.streams.binary(frame);
  }

  /**
   * Handles membership, snapshot and asset messages.
   *
   * @param message Relay message.
   */
  private membership(message: SocketCollaborationMessage): void {
    const user = typeof message['user'] === 'number' ? message['user'] : -1;
    if (message.t === 'member.joined')
      this.memberJoined(
        user,
        String(message['name'] ?? ''),
        sessionCollaborationSlot(message['color']),
        message['canEdit'] === true,
      );
    else if (message.t === 'member.left') this.memberLeft(user);
    else if (message.t === 'snapshot.request' && typeof message['for'] === 'number')
      this.streams.snapshotServe(message['for']);
    else if (
      message.t === 'asset.request' &&
      typeof message['from'] === 'number' &&
      typeof message['name'] === 'string'
    ) {
      if (message['name'] === CURVES_COLLABORATION_REQUEST_NAME) this.events.curvesRequested?.(message['from']);
      else this.streams.textures.serveQueue(message['from'], message['name']);
    } else if (message.t === 'asset.missing' && typeof message['name'] === 'string')
      this.streams.textures.settle(message['name']);
  }

  /**
   * Adds a member; a member new to the roster is announced.
   *
   * @param user Member id.
   * @param name Display name.
   * @param slot Color slot.
   * @param canEdit Whether the member may write.
   */
  private memberJoined(user: number, name: string, slot: number, canEdit: boolean): void {
    const known = this.roster.get(user) !== undefined;
    this.roster.upsert(user, name, false, slot, canEdit);
    // The relay keeps no selection state: tell the newcomer what is selected.
    this.locks.selectionResend();
    if (this.owner) this.streams.textures.memberJoined(user);
    this.events.rosterChanged();
    if (known) return;
    this.memberPresenceTell(user, true);
    this.presence.memberJoined();
    this.toys.memberJoined(user);
  }

  /**
   * Removes a member, their locks, streams and presence.
   *
   * @param user Member id.
   */
  private memberLeft(user: number): void {
    this.memberPresenceTell(user, false);
    this.roster.remove(user);
    const held = this.sync.replica.locks.idsOf(user);
    this.sync.replica.locks.userClear(user);
    this.sync.previewRestore(held);
    this.locks.memberLeft(user);
    this.streams.memberLeft(user);
    this.scriptPresence.memberLeft(user);
    this.presence.memberLeft(user);
    this.toys.memberLeft(user);
    this.visualsSchedule();
    this.events.rosterChanged();
  }

  /**
   * Tells the runtime that a member of the roster joined or left.
   *
   * @param user Member id.
   * @param joined True for joined, false for left.
   */
  private memberPresenceTell(user: number, joined: boolean): void {
    const member = this.roster.get(user);
    if (member !== undefined && user !== this.self) this.events.memberPresence?.(member, joined);
  }

  /**
   * Applies relayed edits.
   *
   * @param value Untrusted edit list.
   */
  private edits(value: unknown): void {
    const list = sessionCollaborationEdits(value);
    if (this.owner && this.sync.isSynced())
      this.snapshots.beforeRemote(list.filter((edit) => edit.from !== this.self).flatMap((edit) => edit.ops));
    this.sync.remoteEdits(list);
    if (!this.sync.isSynced()) return;
    list.forEach((edit) => this.streams.texturesForOps(edit.ops));
    this.visualsSchedule();
  }

  /**
   * Applies a lock broadcast.
   *
   * @param message Locks message.
   */
  private lockBroadcast(message: SocketCollaborationMessage): void {
    if (typeof message['by'] !== 'number') return;
    const removed = sessionCollaborationStrings(message['remove']);
    if (message['by'] === this.self && message['expired'] === true) {
      this.sync.leaseExpired();
      return;
    }
    this.locks.remoteLocks(message['by'], sessionCollaborationStrings(message['add']), removed);
    // A finished or expired lease of another member: their uncommitted preview
    // reverts to the committed state.
    this.sync.previewRestore(removed);
  }

  /**
   * Applies another member's selection (presence only, never a lock).
   *
   * @param message Selected message.
   */
  private selectedBroadcast(message: SocketCollaborationMessage): void {
    if (typeof message['by'] !== 'number') return;
    this.locks.remoteSelected(message['by'], sessionCollaborationStrings(message['ids']));
  }

  /**
   * Finishes synchronization: locks the current selection, starts presence and
   * draws overlays.
   *
   * @param events Runtime notifications.
   */
  private synced(events: SessionCollaborationEvents): void {
    if (!this.running) return;
    this.locks.selectionResend();
    this.scriptPresence.syncedNow();
    this.presence.start(this.self);
    this.toys.start(this.self);
    this.visualsSchedule();
    void this.snapshots.take('joined');
    events.synced();
  }

  /** Starts timers and pointer tracking. */
  private listenersAdd(): void {
    this.timers.push(setInterval(() => this.poll(), SESSION_COLLABORATION_POLL_MS));
    this.timers.push(setInterval(() => this.sync.liveTick(), LIVE_COLLABORATION_INTERVAL_MS));
    if (typeof window === 'undefined') return;
    ['pointerdown', 'pointerup', 'pointercancel'].forEach((type) =>
      window.addEventListener(type, this.pointerListener as EventListener, true),
    );
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.visibilityListener);
  }

  /** Stops timers and pointer tracking. */
  private listenersRemove(): void {
    this.timers.splice(0, this.timers.length).forEach((timer) => clearInterval(timer));
    if (this.visualsTimer !== null) clearTimeout(this.visualsTimer);
    this.visualsTimer = null;
    if (typeof window === 'undefined') return;
    ['pointerdown', 'pointerup', 'pointercancel'].forEach((type) =>
      window.removeEventListener(type, this.pointerListener as EventListener, true),
    );
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.visibilityListener);
  }

  /**
   * Counts pressed pointers so the poll never commits half a drag.
   *
   * @param event Pointer event.
   */
  private pointerTrack(event: PointerEvent): void {
    this.pointersDown = event.type === 'pointerdown' ? this.pointersDown + 1 : Math.max(0, this.pointersDown - 1);
    if (event.type === 'pointerdown') this.sync.pressed();
    if (event.type !== 'pointerdown' && this.pointersDown === 0) {
      this.locks.waitEnd();
      this.poll();
    }
  }

  /**
   * A hidden tab gets no input and its timers are throttled: the running
   * operation is cancelled, committed and its lease released so nobody waits
   * for the expiry.
   */
  private visibilityTrack(): void {
    if (typeof document === 'undefined' || document.visibilityState !== 'hidden') return;
    this.pointersDown = 0;
    this.sync.hidden();
  }

  /**
   * Makes the owner the room's only texture source: a member starts from an
   * empty library that fills with the owner's textures, and may not open a
   * local folder until it leaves.
   *
   * @param owner True when this client owns the room.
   */
  private texturesStart(owner: boolean): void {
    this.owner = owner;
    // A member asks the owner for textures its own edits use too (an imported
    // model's embedded ids), so the owner tells it once it has the same bytes.
    this.sync.sentListenerSet(owner ? null : (ops) => this.streams.texturesForOps(ops));
    if (owner) return textureSourceGateSet(null);
    textureSourceGateSet(() => SESSION_COLLABORATION_TEXTURE_SOURCE_MESSAGE);
    this.host.textureLibrary()?.clear();
    getTextureMapCache().pruneMissingLibraryEntries();
  }

  /**
   * Drops the owner's streamed textures (they only lived for the session; the
   * scene keeps their ids, shown as missing until found locally), then lets the
   * member's own project back in.
   */
  private texturesStop(): void {
    this.sync.sentListenerSet(null);
    if (!this.owner) this.host.textureLibrary()?.clear();
    textureSourceGateSet(null);
  }

  /**
   * Commits edits made outside commands (panels, scripts) while idle, and lets
   * the owner notice a texture folder switch. A running transform drag is left
   * to its command, so a grab without a pressed pointer stays one step.
   */
  private poll(): void {
    if (this.pointersDown === 0 && !this.host.transformDragging()) this.sync.commit();
    this.sync.leaseIdle();
    if (!this.owner) return;
    this.streams.textures.revisionPoll();
    this.snapshots.poll();
  }

  /** Coalesces overlay and lock-count updates. */
  private visualsSchedule(): void {
    if (this.visualsTimer !== null || !this.running) return;
    this.visualsTimer = setTimeout(() => {
      this.visualsTimer = null;
      if (!this.running || !this.sync.isSynced()) return;
      this.visuals.update();
      this.events.rosterChanged();
    }, SESSION_COLLABORATION_VISUALS_MS);
  }
}

/**
 * Returns where this client keeps the room's saves: the Level History of the
 * open project folder, or a store in memory for the session while no writable
 * folder is open.
 *
 * @returns History lookup, read again for every save.
 */
function sessionCollaborationSnapshotHistory(): () => Promise<SnapshotCollaborationHistory> {
  const memory = projectHistoryStoreMemory();
  return async () => {
    const folder = projectFolderCurrent();
    const library = getTextureMapCache().getLibrary();
    if (folder === null || !folder.writable) return { store: memory, fileSystem: null, library };
    return { store: projectHistoryStoreFor(folder), fileSystem: folder, library };
  };
}

/**
 * Parses relayed edits.
 *
 * @param value Untrusted list.
 * @returns Valid edits in relay order.
 */
export function sessionCollaborationEdits(value: unknown): SyncCollaborationRemoteEdit[] {
  if (!Array.isArray(value)) return [];
  const list: SyncCollaborationRemoteEdit[] = [];
  value.forEach((item: unknown) => {
    const edit = item as { from?: unknown; seq?: unknown; ops?: unknown } | null;
    if (typeof edit?.from !== 'number') return;
    if (edit.ops === undefined) {
      if (typeof edit.seq === 'number' && Number.isFinite(edit.seq))
        list.push({ from: edit.from, seq: edit.seq, ops: [] });
      return;
    }
    if (!Array.isArray(edit.ops)) return;
    list.push({ from: edit.from, seq: Number(edit.seq), ops: edit.ops as EditOperation[] });
  });
  return list;
}

/**
 * Tells whether a stream message is handled. The owner is the only stream
 * source in a room, so it takes only credits and aborts for its own streams:
 * stream headers and ends arriving at the owner (a snapshot or texture a member
 * tries to push) are ignored, whatever the relay passes on.
 *
 * @param owner True on the owner.
 * @param type Message type.
 * @returns True when the message is handled.
 */
export function sessionCollaborationStreamAccepted(owner: boolean, type: string): boolean {
  return !owner || type === 'stream.credit' || type === 'stream.abort';
}
