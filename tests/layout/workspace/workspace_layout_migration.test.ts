import { describe, expect, it } from 'vitest';
import { workspaceLayoutMigrate } from '@/layout/workspace/workspace_layout_migration.js';
import { WorkspaceStore } from '@/layout/workspace/workspace_store.js';
import { WORKSPACE_IDS, createDefaultWorkspaces } from '@/layout/workspace/workspace_definition.js';
import {
  deserializeAreaLayout,
  serializeAreaLayout,
  type SerializedAreaLayout,
  type SerializedAreaNode,
} from '@/layout/area/area_layout_serializer.js';
import {
  AREA_PANEL_LAYOUT_SIZE,
  areaPanelLayoutViewsRatio,
  DEFAULT_AREA_IDS,
  createQuadLayout,
} from '@/layout/area/area_layout_presets.js';
import { listAreaLeafPlacements } from '@/layout/area/area_layout_tree.js';
import { areaLeafPayloadKind } from '@/layout/area/area_editor_type.js';
import { AreaPanelKind } from '@/layout/area/area_pane_kind.js';
import { ViewportKind } from '@/viewports/core/viewport_kind.js';

/**
 * Builds a layout as main saved it before panel areas existed.
 *
 * @param root Serialized root.
 * @returns Version 1 layout.
 */
function legacyLayout(root: SerializedAreaNode): SerializedAreaLayout {
  return { version: 1, root };
}

/**
 * Builds a serialized 3D view leaf.
 *
 * @param areaId Area id.
 * @param viewportKind View kind.
 * @returns Leaf.
 */
function viewLeaf(areaId: string, viewportKind: ViewportKind): SerializedAreaNode {
  return { type: 'leaf', areaId, editorType: 'viewport', viewportKind };
}

/**
 * Lists area ids and kinds of a serialized layout.
 *
 * @param layout Layout document.
 * @returns Id and kind pairs in layout order.
 */
function leaves(layout: SerializedAreaLayout): [string, string | null][] {
  const root = deserializeAreaLayout(layout);
  expect(root).not.toBeNull();
  return listAreaLeafPlacements(root!).map((item) => [item.payload.areaId, areaLeafPayloadKind(item.payload)]);
}

/** In-memory Storage. */
function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, value),
  };
}

describe('workspaceLayoutMigrate', () => {
  it('keeps the saved views on the left and adds the Outliner and Inspector side by side on the right', () => {
    const saved = legacyLayout(viewLeaf('pane_perspective', ViewportKind.PERSPECTIVE));
    const migrated = workspaceLayoutMigrate(saved);
    expect(migrated.version).toBe(2);
    expect(migrated.root.type).toBe('split');
    const split = migrated.root as Extract<SerializedAreaNode, { type: 'split' }>;
    expect(split.direction).toBe('horizontal');
    expect(split.ratio).toBe(areaPanelLayoutViewsRatio());
    expect(split.ratio * 1600).toBeCloseTo(1180, 9);
    expect(migrated.size).toEqual(AREA_PANEL_LAYOUT_SIZE);
    const panels = split.second as Extract<SerializedAreaNode, { type: 'split' }>;
    expect([panels.direction, panels.ratio]).toEqual(['horizontal', 220 / 420]);
    expect(split.first).toBe(saved.root);
    expect(leaves(migrated)).toEqual([
      ['pane_perspective', ViewportKind.PERSPECTIVE],
      [DEFAULT_AREA_IDS.outliner, AreaPanelKind.OUTLINER],
      [DEFAULT_AREA_IDS.inspector, AreaPanelKind.INSPECTOR],
    ]);
  });

  it('keeps saved cameras on the views', () => {
    const camera = { kind: 'perspective', position: [1, 2, 3] };
    const root = { ...viewLeaf('pane_perspective', ViewportKind.PERSPECTIVE), camera } as SerializedAreaNode;
    const migrated = workspaceLayoutMigrate(legacyLayout(root));
    expect((migrated.root as Extract<SerializedAreaNode, { type: 'split' }>).first).toEqual(root);
  });

  it('keeps a whole quad arrangement intact', () => {
    const quad = { ...serializeAreaLayout(createQuadLayout()), version: 1 };
    const migrated = workspaceLayoutMigrate(quad);
    expect(leaves(migrated).slice(0, 4)).toEqual(leaves({ ...quad, version: 2 }));
    expect(leaves(migrated)).toHaveLength(6);
  });

  it('picks free area ids when the default panel ids are already used', () => {
    const root: SerializedAreaNode = {
      type: 'split',
      direction: 'horizontal',
      ratio: 0.5,
      first: viewLeaf(DEFAULT_AREA_IDS.outliner, ViewportKind.TOP),
      second: {
        type: 'split',
        direction: 'vertical',
        ratio: 0.5,
        first: viewLeaf(DEFAULT_AREA_IDS.inspector, ViewportKind.FRONT),
        second: viewLeaf(`${DEFAULT_AREA_IDS.outliner}_2`, ViewportKind.SIDE),
      },
    };
    const ids = leaves(workspaceLayoutMigrate(legacyLayout(root))).map(([id]) => id);
    expect(ids.slice(-2)).toEqual([`${DEFAULT_AREA_IDS.outliner}_3`, `${DEFAULT_AREA_IDS.inspector}_2`]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('returns current layouts unchanged, even without panels', () => {
    const current = serializeAreaLayout(createQuadLayout());
    expect(workspaceLayoutMigrate(current)).toBe(current);
  });

  it('migrates only once', () => {
    const once = workspaceLayoutMigrate(legacyLayout(viewLeaf('a', ViewportKind.TOP)));
    expect(workspaceLayoutMigrate(once)).toBe(once);
  });
});

describe('workspace store migration', () => {
  it('gives every default workspace the Outliner and Inspector', () => {
    createDefaultWorkspaces().forEach((workspace) => {
      const kinds = leaves(workspace.layout).map(([, kind]) => kind);
      expect(kinds.filter((kind) => kind === AreaPanelKind.OUTLINER)).toHaveLength(1);
      expect(kinds.filter((kind) => kind === AreaPanelKind.INSPECTOR)).toHaveLength(1);
      expect(kinds.slice(-2)).toEqual([AreaPanelKind.OUTLINER, AreaPanelKind.INSPECTOR]);
      expect(workspace.layout.size).toEqual(AREA_PANEL_LAYOUT_SIZE);
    });
  });

  it('migrates workspaces saved by the previous version on load and keeps the active one', () => {
    const storage = memoryStorage();
    const saved = {
      activeWorkspaceId: 'mine',
      workspaces: [
        { id: 'mine', name: 'Mine', layout: legacyLayout(viewLeaf('pane_side', ViewportKind.SIDE)) },
        {
          id: WORKSPACE_IDS.quad,
          name: 'Quad View',
          layout: { ...serializeAreaLayout(createQuadLayout()), version: 1 },
        },
      ],
    };
    storage.setItem('aiworlded.settings.workspaces', JSON.stringify(saved));
    const store = new WorkspaceStore(storage);
    expect(store.getActiveWorkspaceId()).toBe('mine');
    expect(store.getWorkspaces().map((workspace) => workspace.name)).toEqual(['Mine', 'Quad View']);
    store.getWorkspaces().forEach((workspace) => {
      expect(workspace.layout.version).toBe(2);
      expect(
        leaves(workspace.layout)
          .slice(-2)
          .map(([, kind]) => kind),
      ).toEqual([AreaPanelKind.OUTLINER, AreaPanelKind.INSPECTOR]);
    });
    expect(leaves(store.getActiveWorkspace()!.layout)[0]).toEqual(['pane_side', ViewportKind.SIDE]);
  });

  it('keeps a layout where the user removed every panel', () => {
    const storage = memoryStorage();
    const layout = serializeAreaLayout(createQuadLayout());
    storage.setItem(
      'aiworlded.settings.workspaces',
      JSON.stringify({ activeWorkspaceId: 'w', workspaces: [{ id: 'w', name: 'W', layout }] }),
    );
    const kinds = leaves(new WorkspaceStore(storage).getActiveWorkspace()!.layout).map(([, kind]) => kind);
    expect(kinds).not.toContain(AreaPanelKind.OUTLINER);
    expect(kinds).toHaveLength(4);
  });
});
