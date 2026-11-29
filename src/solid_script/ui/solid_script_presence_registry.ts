import type * as THREE from 'three';

/** Remote collaborator presence inside a Solid Script editor. */
export interface SolidScriptPresencePeer {
  /** Relay user id. */
  readonly user: number;
  /** Display name. */
  readonly name: string;
  /** At most two uppercase initials. */
  readonly initials: string;
  /** CSS colour (never orange). */
  readonly color: string;
  /** Scene node id. */
  readonly node: string;
  /** Modifier or generator step id. */
  readonly step: string;
  /** Active caret line block id. */
  readonly caret: string;
  /** Selected line block ids. */
  readonly lines: readonly string[];
  /** Line block id whose Configurator or Formula window is open, if any. */
  readonly editing?: string;
}

/** Local Solid Script editor state published to the active room session. */
export interface SolidScriptPresenceLocalState {
  /** Generator or modifier node. */
  readonly node: THREE.Object3D;
  /** Modifier or generator step id. */
  readonly step: string;
  /** Caret line block id. */
  readonly caret: string;
  /** Selected line block ids. */
  readonly lines: readonly string[];
  /** Line block id whose Configurator or Formula window is open, if any. */
  readonly editing?: string;
}

/** Bridge implemented by the active collaboration session. */
export interface SolidScriptPresenceProvider {
  /** Publishes the current local editor selection, or null when closed. */
  publish: (state: SolidScriptPresenceLocalState | null) => void;
  /** Returns remote peers editing or viewing the given script. */
  peersFor: (node: THREE.Object3D, step: string) => readonly SolidScriptPresencePeer[];
  /** Resolves a scene node to its collaboration id, or null. */
  nodeId: (node: THREE.Object3D) => string | null;
  /** Optional custom subscription when mocked in tests. */
  subscribe?: (listener: () => void) => () => void;
}

let activeProvider: SolidScriptPresenceProvider | null = null;
let latestLocal: SolidScriptPresenceLocalState | null = null;
const listeners = new Set<() => void>();

/**
 * Installs or clears the active collaboration script presence provider.
 *
 * @param provider Active provider, or null when disconnected.
 */
export function solidScriptPresenceProviderSet(provider: SolidScriptPresenceProvider | null): void {
  activeProvider = provider;
  solidScriptPresenceNotify();
}

/**
 * Publishes the local Solid Script editor selection to the active room.
 *
 * @param state Current local script selection, or null when editor closes.
 */
export function solidScriptPresencePublish(state: SolidScriptPresenceLocalState | null): void {
  latestLocal = state;
  activeProvider?.publish(state);
}

/**
 * Returns the most recent local script selection published by the editor.
 *
 * @returns Latest local state, or null.
 */
export function solidScriptPresenceLocalLatest(): SolidScriptPresenceLocalState | null {
  return latestLocal;
}

/**
 * Lists remote peers currently in the given `(node, step)` script.
 *
 * @param node Generator or modifier node.
 * @param step Modifier or generator step id.
 * @returns Remote peers in that script.
 */
export function solidScriptPresencePeersFor(node: THREE.Object3D, step: string): readonly SolidScriptPresencePeer[] {
  return activeProvider?.peersFor(node, step) ?? [];
}

/**
 * Subscribes to remote script presence updates.
 *
 * @param listener Callback fired when remote peers or provider change.
 * @returns Unsubscribe function.
 */
export function solidScriptPresenceSubscribe(listener: () => void): () => void {
  listeners.add(listener);
  const custom = activeProvider?.subscribe?.(listener);
  return () => {
    listeners.delete(listener);
    custom?.();
  };
}

/** Notifies every subscriber that script presence changed. */
export function solidScriptPresenceNotify(): void {
  for (const listener of [...listeners]) listener();
}
