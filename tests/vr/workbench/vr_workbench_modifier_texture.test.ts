import { describe, expect, it } from 'vitest';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import { vrModifierTextureName, vrModifierTextureNext } from '@/vr/workbench/vr_workbench_modifier_texture.js';
import {
  vrModifierCommandBuild,
  vrModifierEditStatus,
  vrWorkbenchCatalogModifiers,
  type VrModifierEdit,
} from '@/vr/workbench/vr_workbench_modifiers.js';

const LIBRARY = [
  { id: 'tex-a', name: 'Checker' },
  { id: 'tex-b', name: 'Bricks' },
];

/**
 * Builds a Stairs stack with face textures on, and a host editing it.
 *
 * @returns Volume and host.
 */
function stairsHost() {
  const volume = ModifierVolume.create({});
  const edits: VrModifierEdit[] = [];
  const edit = (change: VrModifierEdit): void => {
    edits.push(change);
    vrModifierCommandBuild(volume, change)?.execute();
  };
  edit({ kind: 'add', id: 'stairs' });
  const host = {
    modifierEdit: edit,
    modifierStack: () => ModifierVolume.read(volume),
    modifierCard: { id: ModifierVolume.read(volume).modifiers[0]?.id ?? null },
    textures: () => LIBRARY,
  };
  return { volume, host, edits };
}

/**
 * Finds a tile by the start of its label.
 *
 * @param host Host.
 * @param start Label start.
 * @returns Tool.
 */
function tile(host: ReturnType<typeof stairsHost>['host'], start: string) {
  const tool = vrWorkbenchCatalogModifiers(host).find((candidate) => candidate.label.startsWith(start));
  if (!tool) throw new Error(`no tile ${start}`);
  return tool;
}

describe('VR modifier texture settings', () => {
  it('steps Default, then each library texture, then Default again', () => {
    expect(vrModifierTextureNext(LIBRARY, '')).toBe('tex-a');
    expect(vrModifierTextureNext(LIBRARY, 'tex-a')).toBe('tex-b');
    expect(vrModifierTextureNext(LIBRARY, 'tex-b')).toBe('');
    expect(vrModifierTextureNext(LIBRARY, 'gone')).toBe('');
    expect(vrModifierTextureName(LIBRARY, '')).toBe('Default');
    expect(vrModifierTextureName(LIBRARY, 'gone')).toBe('Missing');
  });

  it('sets a Stairs face texture from its card, one edit per press, named in the status', () => {
    const { volume, host, edits } = stairsHost();
    tile(host, 'Face Textures').run();
    expect(tile(host, 'Top:').label).toBe('Top: Default');
    tile(host, 'Top:').run();
    expect(tile(host, 'Top:').label).toBe('Top: Checker');
    const parameters = ModifierVolume.read(volume).modifiers[0]?.parameters ?? {};
    expect(Object.values(parameters)).toContain('tex-a');
    const last = edits.at(-1);
    expect(last && vrModifierEditStatus(last, true)).toBe('Top: Checker');
    expect(vrModifierEditStatus({ kind: 'param', id: 'a', key: 'k', value: true, label: 'Face Textures' }, true)).toBe(
      'Face Textures: On',
    );
  });

  it('is disabled while the library is empty', () => {
    const { host } = stairsHost();
    tile(host, 'Face Textures').run();
    expect(tile({ ...host, textures: () => [] }, 'Top:').isEnabled()).toBe(false);
  });
});
