import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import {
  VR_WORKBENCH_MODIFIERS,
  vrModifierCommandBuild,
  vrModifierTarget,
  vrWorkbenchCatalogModifiers,
} from '@/vr/workbench/vr_workbench_modifiers.js';

describe('vrWorkbenchModifiers', () => {
  it('targets only a single modifier volume, brush or group', () => {
    const volume = ModifierVolume.create({});
    expect(vrModifierTarget([volume])).toBe(volume);
    expect(vrModifierTarget([volume, ModifierVolume.create({})])).toBeNull();
    expect(vrModifierTarget([new THREE.Mesh()])).toBeNull();
    expect(vrModifierTarget([])).toBeNull();
  });

  it('adds a modifier and removes the last one as undoable commands', () => {
    const volume = ModifierVolume.create({});
    vrModifierCommandBuild(volume, { kind: 'add', id: 'linear' })?.execute();
    expect(ModifierVolume.read(volume).modifiers.map((entry) => entry.kind)).toEqual(['linear']);
    const remove = vrModifierCommandBuild(volume, { kind: 'removeLast' });
    remove?.execute();
    expect(ModifierVolume.read(volume).modifiers).toEqual([]);
    remove?.undo();
    expect(ModifierVolume.read(volume).modifiers).toHaveLength(1);
    remove?.execute();
    expect(vrModifierCommandBuild(volume, { kind: 'removeLast' })).toBeNull();
  });

  it('offers the Add Modifier menu kinds and Remove Last Modifier', () => {
    const host = { modifierEdit: vi.fn() };
    const tools = vrWorkbenchCatalogModifiers(host);
    expect(tools.every((tool) => tool.category === VR_WORKBENCH_MODIFIERS)).toBe(true);
    expect(tools.map((tool) => tool.label)).toContain('Add Linear Array');
    expect(tools.map((tool) => tool.label)).not.toContain('Add Stairs');
    tools.find((tool) => tool.label === 'Add Linear Array')?.run();
    tools.at(-1)?.run();
    expect(host.modifierEdit.mock.calls).toEqual([[{ kind: 'add', id: 'linear' }], [{ kind: 'removeLast' }]]);
    expect(vrWorkbenchCatalogModifiers({})).toEqual([]);
  });
});
