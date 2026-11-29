import type * as THREE from 'three';
import { renderCollaborationChatInitials } from '@/collaboration/chat/render_collaboration_chat.js';
import type { SocketCollaborationMessage } from '@/collaboration/net/socket_collaboration_types.js';
import type { SessionCollaborationTransport } from '@/collaboration/session/session_collaboration_types.js';
import { SCRIPT_SELECT_LINES_MAXIMUM } from '@/collaboration/shared/protocol_definitions.js';
import {
  memberCollaborationCss,
  type MemberCollaborationRoster,
} from '@/collaboration/sync/member_collaboration_roster.js';
import {
  solidScriptPresenceLocalLatest,
  solidScriptPresenceNotify,
  solidScriptPresenceProviderSet,
  type SolidScriptPresenceLocalState,
  type SolidScriptPresencePeer,
} from '@/solid_script/ui/solid_script_presence_registry.js';

/** Capability name enabling Solid Script editor presence on the relay. */
export const SCRIPT_COLLABORATION_PRESENCE_CAP = 'script.presence';

/** Debounce interval for outbound `script.select` presence messages, in ms. */
const SCRIPT_COLLABORATION_PUBLISH_DELAY_MS = 120;

/** Raw remote script selection stored per member id. */
interface ScriptCollaborationRemoteEntry {
  readonly user: number;
  readonly node: string;
  readonly step: string;
  readonly caret: string;
  readonly lines: readonly string[];
  readonly editing?: string;
}

/**
 * Synchronizes Solid Script editor presence (`script.select` /
 * `script.selected`) for one joined collaboration room, including viewers.
 */
export class ScriptCollaborationSession {
  private readonly peers = new Map<number, ScriptCollaborationRemoteEntry>();
  private self = -1;
  private running = false;
  private synced = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastSentKey = '';

  /**
   * Creates the script presence coordinator.
   *
   * @param transport Relay transport.
   * @param roster Room member roster.
   * @param nodeIdOf Resolves a Three.js object to its collaboration node id.
   * @param onChanged Runs when remote script presence changes.
   */
  constructor(
    private readonly transport: SessionCollaborationTransport,
    private readonly roster: MemberCollaborationRoster,
    private readonly nodeIdOf: (node: THREE.Object3D) => string | null,
    private readonly onChanged: () => void,
  ) {}

  /**
   * Attaches the presence provider to the Solid Script registry.
   *
   * @param self Local user id.
   */
  start(self: number): void {
    this.self = self;
    this.running = true;
    this.synced = true;
    this.lastSentKey = '';
    solidScriptPresenceProviderSet({
      publish: (state) => this.publish(state),
      peersFor: (node, step) => this.peersFor(node, step),
      nodeId: this.nodeIdOf,
    });
  }

  /** Marks synchronization complete and resends any currently open editor. */
  syncedNow(): void {
    this.synced = true;
    this.lastSentKey = '';
    const current = solidScriptPresenceLocalLatest();
    if (current) this.sendLocal(current);
  }

  /** Unhooks the presence provider and clears every cached peer. */
  stop(): void {
    this.running = false;
    this.synced = false;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.lastSentKey = '';
    this.peers.clear();
    solidScriptPresenceProviderSet(null);
    this.changed();
  }

  /**
   * Removes a leaving member's script presence.
   *
   * @param user Departed member id.
   */
  memberLeft(user: number): void {
    if (!this.peers.delete(user)) return;
    this.changed();
  }

  /**
   * Schedules or clears outbound script presence for the local editor.
   *
   * @param state Current local state, or null when the editor closed.
   */
  publish(state: SolidScriptPresenceLocalState | null): void {
    if (!this.capable()) return;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (state === null) return this.sendClear();
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.capable()) this.sendLocal(state);
    }, SCRIPT_COLLABORATION_PUBLISH_DELAY_MS);
  }

  /**
   * Processes an incoming `script.selected` relay message.
   *
   * @param message Untrusted relay message.
   */
  receive(message: SocketCollaborationMessage): void {
    const by = message['by'];
    if (typeof by !== 'number' || by === this.self) return;
    const parsed = scriptCollaborationEntryParse(by, message);
    if (!parsed) return;
    if (parsed.node === '' || parsed.step === '') this.peers.delete(by);
    else this.peers.set(by, parsed);
    this.changed();
  }

  /**
   * Lists remote peers currently editing or viewing the given script.
   *
   * @param node Generator or modifier node.
   * @param step Modifier or generator step id.
   * @returns Formatted peer records with non-orange colours and initials.
   */
  peersFor(node: THREE.Object3D, step: string): readonly SolidScriptPresencePeer[] {
    const nodeId = this.nodeIdOf(node);
    if (!nodeId || !step) return [];
    const result: SolidScriptPresencePeer[] = [];
    for (const entry of this.peers.values()) {
      if (entry.node !== nodeId || entry.step !== step) continue;
      result.push(this.formatPeer(entry));
    }
    return result;
  }

  /**
   * Maps each scene node id that currently has a remote script collaborator to
   * that collaborator's user id (for outliner row indicators).
   *
   * @returns Node id to user id map.
   */
  scriptingNodes(): ReadonlyMap<string, number> {
    const result = new Map<string, number>();
    for (const entry of this.peers.values()) {
      if (!result.has(entry.node)) result.set(entry.node, entry.user);
    }
    return result;
  }

  /**
   * Formats one raw entry with live roster name, initials and colour.
   *
   * @param entry Raw remote entry.
   * @returns Display peer record.
   */
  private formatPeer(entry: ScriptCollaborationRemoteEntry): SolidScriptPresencePeer {
    const name = this.roster.nameOf(entry.user);
    return {
      user: entry.user,
      name,
      initials: renderCollaborationChatInitials(name),
      color: memberCollaborationCss(this.roster.colorOf(entry.user)),
      node: entry.node,
      step: entry.step,
      caret: entry.caret,
      lines: entry.lines,
      ...(entry.editing === undefined ? {} : { editing: entry.editing }),
    };
  }

  /**
   * Returns true when this session can send `script.select`.
   *
   * @returns True when running, synced, and relay negotiated capability.
   */
  private capable(): boolean {
    return this.running && this.synced && this.transport.caps?.has(SCRIPT_COLLABORATION_PRESENCE_CAP) === true;
  }

  /**
   * Sends an active `script.select` payload when it differs from the last one.
   *
   * @param state Local editor state.
   */
  private sendLocal(state: SolidScriptPresenceLocalState): void {
    const node = this.nodeIdOf(state.node);
    if (!node || !state.step) return this.sendClear();
    const lines = state.lines.slice(0, SCRIPT_SELECT_LINES_MAXIMUM);
    const payload = {
      t: 'script.select' as const,
      node,
      step: state.step,
      caret: state.caret,
      lines,
      ...(state.editing === undefined ? {} : { editing: state.editing }),
    };
    const key = JSON.stringify(payload);
    if (key === this.lastSentKey) return;
    this.lastSentKey = key;
    this.transport.send(payload);
  }

  /** Sends an empty `script.select` clear payload if not already cleared. */
  private sendClear(): void {
    const payload = { t: 'script.select' as const, node: '', step: '', caret: '', lines: [] as string[] };
    const key = JSON.stringify(payload);
    if (key === this.lastSentKey) return;
    this.lastSentKey = key;
    this.transport.send(payload);
  }

  /** Notifies UI subscribers and room visuals. */
  private changed(): void {
    solidScriptPresenceNotify();
    this.onChanged();
  }
}

/**
 * Validates and normalizes an incoming `script.selected` message.
 *
 * @param user Sender user id.
 * @param message Untrusted relay message.
 * @returns Parsed entry, or null if malformed.
 */
function scriptCollaborationEntryParse(
  user: number,
  message: SocketCollaborationMessage,
): ScriptCollaborationRemoteEntry | null {
  const node = message['node'];
  const step = message['step'];
  const caret = message['caret'];
  const rawLines = message['lines'];
  const editing = message['editing'];
  if (typeof node !== 'string' || typeof step !== 'string' || typeof caret !== 'string') return null;
  if (!Array.isArray(rawLines) || !rawLines.every((item): item is string => typeof item === 'string')) return null;
  if (editing !== undefined && typeof editing !== 'string') return null;
  return {
    user,
    node,
    step,
    caret,
    lines: rawLines.slice(0, SCRIPT_SELECT_LINES_MAXIMUM),
    ...(editing === undefined ? {} : { editing }),
  };
}
