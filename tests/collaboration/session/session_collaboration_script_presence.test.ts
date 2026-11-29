import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScriptCollaborationSession } from '@/collaboration/session/session_collaboration_script_presence.js';
import { MemberCollaborationRoster } from '@/collaboration/sync/member_collaboration_roster.js';
import { SOCKET_COLLABORATION_LIMITS_DEFAULT } from '@/collaboration/net/socket_collaboration_types.js';
import type { SessionCollaborationTransport } from '@/collaboration/session/session_collaboration_types.js';
import {
  solidScriptPresencePeersFor,
  solidScriptPresencePublish,
} from '@/solid_script/ui/solid_script_presence_registry.js';
import * as THREE from 'three';

/**
 * Builds a minimal collaboration transport double.
 *
 * @param caps Capability strings announced by the relay.
 * @returns Transport and captured outbound messages.
 */
function transportFake(caps: string[] = ['select', 'script.presence']): {
  transport: SessionCollaborationTransport;
  sent: object[];
} {
  const sent: object[] = [];
  return {
    sent,
    transport: {
      limits: SOCKET_COLLABORATION_LIMITS_DEFAULT,
      caps: new Set(caps),
      send: (message) => void sent.push(message),
      sendBinary: () => undefined,
      sendPresence: () => true,
      request: async () => ({ t: 'ok' }),
    },
  };
}

/**
 * Creates a started script presence session with two members.
 *
 * @param caps Relay capabilities.
 * @returns Session, transport log, roster, and sample node.
 */
function sessionSetup(caps: string[] = ['select', 'script.presence']) {
  const { transport, sent } = transportFake(caps);
  const roster = new MemberCollaborationRoster();
  roster.upsert(1, 'Owner', true, 0, true);
  roster.upsert(2, 'Alice Bob', false, 1, false);
  const node = new THREE.Object3D();
  node.uuid = 'node-1';
  const changed = vi.fn();
  const session = new ScriptCollaborationSession(
    transport,
    roster,
    (candidate) => (candidate === node ? 'node-1' : null),
    changed,
  );
  session.start(1);
  return { session, sent, roster, node, changed };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('ScriptCollaborationSession', () => {
  it('publishes debounced script.select, deduplicates, and clears immediately on null', () => {
    vi.useFakeTimers();
    const { session, sent, node } = sessionSetup();
    solidScriptPresencePublish({ node, step: 'm1', caret: 'b1', lines: ['b1', 'b2'], editing: 'b1' });
    solidScriptPresencePublish({ node, step: 'm1', caret: 'b1', lines: ['b1', 'b2'], editing: 'b1' });
    expect(sent).toEqual([]);
    vi.advanceTimersByTime(130);
    expect(sent).toEqual([
      { t: 'script.select', node: 'node-1', step: 'm1', caret: 'b1', lines: ['b1', 'b2'], editing: 'b1' },
    ]);
    solidScriptPresencePublish({ node, step: 'm1', caret: 'b1', lines: ['b1', 'b2'], editing: 'b1' });
    vi.advanceTimersByTime(130);
    expect(sent).toHaveLength(1);
    solidScriptPresencePublish(null);
    expect(sent.at(-1)).toEqual({ t: 'script.select', node: '', step: '', caret: '', lines: [] });
    session.stop();
  });

  it('skips sending when relay lacks script.presence capability', () => {
    vi.useFakeTimers();
    const { session, sent, node } = sessionSetup(['select']);
    solidScriptPresencePublish({ node, step: 'm1', caret: 'b1', lines: ['b1'] });
    vi.advanceTimersByTime(200);
    expect(sent).toEqual([]);
    session.stop();
  });

  it('tracks remote script presence by node and step, including viewers, and avoids orange', () => {
    const { session, node, changed } = sessionSetup();
    const other = new THREE.Object3D();
    other.uuid = 'node-2';
    session.receive({
      t: 'script.selected',
      by: 2,
      node: 'node-1',
      step: 'm1',
      caret: 'b2',
      lines: ['b1', 'b2'],
      editing: 'b2',
    });
    session.receive({ t: 'script.selected', by: 1, node: 'node-1', step: 'm1', caret: 'b1', lines: ['b1'] });
    const peers = solidScriptPresencePeersFor(node, 'm1');
    expect(peers).toHaveLength(1);
    expect(peers[0]).toMatchObject({ user: 2, initials: 'AB', caret: 'b2', lines: ['b1', 'b2'], editing: 'b2' });
    expect(solidScriptPresencePeersFor(node, 'm2')).toEqual([]);
    expect(solidScriptPresencePeersFor(other, 'm1')).toEqual([]);
    expect(session.scriptingNodes()).toEqual(new Map([['node-1', 2]]));
    expect(changed).toHaveBeenCalled();
    session.memberLeft(2);
    expect(solidScriptPresencePeersFor(node, 'm1')).toEqual([]);
    session.stop();
  });
});
