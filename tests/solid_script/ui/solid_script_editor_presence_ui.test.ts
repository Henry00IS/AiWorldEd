import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import { ModifierStackCard } from '@/modifier/stack/ui/modifier_stack_card.js';
import { modifierStackKindFind } from '@/modifier/stack/modifier_stack_catalog.js';
import { OutlinerItem } from '@/outliner/ui/outliner_item.js';
import { SOLID_SCRIPT_EDITOR_CLASSES } from '@/solid_script/ui/solid_script_editor_css.js';
import { solidScriptEditorCurrentGet } from '@/solid_script/ui/solid_script_editor_open.js';
import {
  solidScriptPresenceProviderSet,
  type SolidScriptPresencePeer,
  type SolidScriptPresenceProvider,
} from '@/solid_script/ui/solid_script_presence_registry.js';
import { chip, CUBE_SPHERE, editorCleanup, editorFixture, find } from './solid_script_editor_fixture.js';
import * as THREE from 'three';

/**
 * Builds a fake presence peer for UI tests.
 *
 * @param user User id.
 * @param initials Two-letter initials.
 * @param caret Caret line block id.
 * @param lines Selected block ids.
 * @param editing Optional modal-configured block id.
 * @returns Presence peer.
 */
function peerMake(
  user: number,
  initials: string,
  caret: string,
  lines: string[],
  editing?: string,
): SolidScriptPresencePeer {
  return {
    user,
    name: `User ${initials}`,
    initials,
    color: '#2e9e5b',
    node: 'node-1',
    step: 'm1',
    caret,
    lines,
    ...(editing === undefined ? {} : { editing }),
  };
}

/**
 * Installs a mock presence provider that notifies subscribers on updates.
 *
 * @returns Helper to set peers and inspect published state.
 */
function providerInstall() {
  let peers: readonly SolidScriptPresencePeer[] = [];
  let notify: (() => void) | null = null;
  const published: unknown[] = [];
  const provider: SolidScriptPresenceProvider = {
    publish: (state) => void published.push(state),
    peersFor: () => peers,
    nodeId: () => 'node-1',
    subscribe: (listener) => {
      notify = listener;
      return () => {
        notify = null;
      };
    },
  };
  solidScriptPresenceProviderSet(provider);
  return {
    published,
    setPeers: (next: readonly SolidScriptPresencePeer[]) => {
      peers = next;
      notify?.();
    },
  };
}

afterEach(() => {
  solidScriptPresenceProviderSet(null);
  editorCleanup();
});

describe('Solid Script editor presence UI', () => {
  it('renders gutter initials with overflow +N, editing ring, and header jump-once pill', () => {
    const { setPeers, published } = providerInstall();
    const { script } = editorFixture([...CUBE_SPHERE, { command: 'cylinder' }]);
    const blocks = script().blocks;
    setPeers([
      peerMake(2, 'AL', blocks[1]!.id, [blocks[1]!.id, blocks[2]!.id], blocks[1]!.id),
      peerMake(3, 'BO', blocks[1]!.id, [blocks[1]!.id]),
      peerMake(4, 'CA', blocks[1]!.id, [blocks[1]!.id]),
    ]);

    const host = find(`.${SOLID_SCRIPT_EDITOR_CLASSES.linesHost}`);
    expect(host.classList.contains(SOLID_SCRIPT_EDITOR_CLASSES.hasPeers)).toBe(true);
    const gutterBadges = [
      ...document.querySelectorAll<HTMLElement>(`[data-line="1"] .${SOLID_SCRIPT_EDITOR_CLASSES.peerBadge}`),
    ];
    expect(gutterBadges.map((el) => el.textContent)).toEqual(['AL', 'BO', '+1']);
    expect(gutterBadges[0]?.dataset['editing']).toBe('true');
    expect(gutterBadges[1]?.dataset['editing']).toBeUndefined();

    const headerPills = [...document.querySelectorAll<HTMLElement>(`.${SOLID_SCRIPT_EDITOR_CLASSES.headerPeer}`)];
    expect(headerPills.map((el) => el.textContent)).toEqual(['AL', 'BO', 'CA']);
    expect(solidScriptEditorCurrentGet()).not.toBeNull();
    chip(0).click();
    headerPills[0]!.click();
    expect(find(`[data-line="1"]`).classList.contains(SOLID_SCRIPT_EDITOR_CLASSES.current)).toBe(true);

    setPeers([peerMake(2, 'AL', blocks[2]!.id, [blocks[2]!.id])]);
    expect(find(`[data-line="1"]`).classList.contains(SOLID_SCRIPT_EDITOR_CLASSES.current)).toBe(true);
    expect(published.length).toBeGreaterThan(0);
  });

  it('renders remote badges on ModifierStackCard and scripting marker on OutlinerItem', () => {
    const volume = ModifierVolume.create({ modifiers: [] });
    const entry = {
      id: 'm1',
      kind: 'solid-script',
      name: 'Solid Script',
      enabled: true,
      expanded: false,
      parameters: {},
    };
    const card = new ModifierStackCard(volume, entry, modifierStackKindFind(entry.kind), {
      onToggleEnabled: () => {},
      onToggleExpanded: () => {},
      onMenu: () => {},
      onParameter: () => {},
      onParameters: () => {},
      onPreview: () => {},
      onDrop: () => {},
      commandStack: () => null,
      history: { undo: () => {}, redo: () => {}, state: () => ({ undo: false, redo: false }) },
      refresh: () => {},
    });
    card.setRemotePeers([peerMake(2, 'AL', 'b1', ['b1'])]);
    expect(card.getElement().textContent).toContain('AL');

    const item = new OutlinerItem(new THREE.Object3D(), 0, false);
    item.setRemoteHolder({ name: 'Alice', color: '#2e9e5b', editing: false, scripting: true });
    expect(item.getElement().dataset['remote']).toBe('scripting');
    expect(item.getElement().title).toBe('In script: Alice');
    item.startRename();
    expect(item.getElement().querySelector('input')).not.toBeNull();
    vi.restoreAllMocks();
  });

  it('publishes editing line id while Configurator is open and clears it when cancelled', () => {
    const { published } = providerInstall();
    const { script } = editorFixture([{ command: 'cube' }]);
    const blockId = script().blocks[0]!.id;
    chip(0).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect((published.at(-1) as { editing?: string })?.editing).toBe(blockId);
    const cancel = [...document.querySelectorAll('button')].find((button) => button.textContent === 'Cancel');
    cancel?.click();
    expect((published.at(-1) as { editing?: string })?.editing).toBeUndefined();
  });
});
