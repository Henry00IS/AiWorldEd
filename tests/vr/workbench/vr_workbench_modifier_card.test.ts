import { describe, expect, it, vi } from 'vitest';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import type { VrNumpadField } from '@/vr/numpad/vr_numpad_field.js';
import { vrModifierCardFields, vrModifierChoiceNext } from '@/vr/workbench/vr_workbench_modifier_card.js';
import {
  vrModifierCommandBuild,
  vrModifierEditStatus,
  vrWorkbenchCatalogModifiers,
  type VrModifierEdit,
} from '@/vr/workbench/vr_workbench_modifiers.js';

/**
 * Builds a modifier volume holding a Linear Array and a Mirror, and a host that
 * edits it as the editor would (each edit one command).
 *
 * @returns Volume, host, the open-card holder and the fields the pad was opened
 *   on.
 */
function stackHost() {
  const volume = ModifierVolume.create({});
  const edit = (change: VrModifierEdit): void => vrModifierCommandBuild(volume, change)?.execute();
  edit({ kind: 'add', id: 'linear' });
  edit({ kind: 'add', id: 'mirror' });
  const card: { id: string | null } = { id: null };
  const opened: VrNumpadField[] = [];
  const host = {
    modifierEdit: vi.fn(edit),
    modifierStack: () => ModifierVolume.read(volume),
    modifierCard: card,
    numpadOpen: (field: VrNumpadField) => opened.push(field),
    numpadFieldKey: () => opened.at(-1)?.key ?? null,
  };
  return { volume, host, card, opened };
}

/**
 * Runs the tile whose label starts with a text.
 *
 * @param host Host.
 * @param start Label start.
 */
function tap(host: ReturnType<typeof stackHost>['host'], start: string): void {
  const tool = vrWorkbenchCatalogModifiers(host).find((candidate) => candidate.label.startsWith(start));
  if (!tool) throw new Error(`no tile ${start}`);
  tool.run();
}

/**
 * Lists the stack's kinds in order.
 *
 * @param volume Volume.
 * @returns Kind ids.
 */
function kinds(volume: ReturnType<typeof ModifierVolume.create>): string[] {
  return ModifierVolume.read(volume).modifiers.map((entry) => entry.kind);
}

describe('VR modifier cards', () => {
  it('lists the stack and opens a card with its settings', () => {
    const { host, card } = stackHost();
    const labels = vrWorkbenchCatalogModifiers(host).map((tool) => tool.label);
    expect(labels.slice(0, 2)).toEqual(['1. Linear Array ▸', '2. Mirror ▸']);
    tap(host, '1. Linear Array');
    expect(card.id).not.toBeNull();
    const open = vrWorkbenchCatalogModifiers(host).map((tool) => tool.label);
    expect(open.slice(0, 6)).toEqual(['◂ Linear Array', 'Move Up', 'Move Down', 'On', 'Duplicate', 'Remove']);
    expect(open).toContain('Count: 3');
    expect(open.some((label) => label.startsWith('Spacing: '))).toBe(true);
  });

  it('types Linear Array count and step through the pad, one edit each', () => {
    const { volume, host, opened } = stackHost();
    tap(host, '1. Linear Array');
    tap(host, 'Spacing:');
    tap(host, 'Spacing:');
    tap(host, 'Spacing:');
    expect(vrWorkbenchCatalogModifiers(host).map((tool) => tool.label)).toContain('Spacing: Fixed Step');
    expect(vrWorkbenchCatalogModifiers(host).map((tool) => tool.label)).toContain('Step X: 2');
    tap(host, 'Count:');
    opened.at(-1)?.commit(5);
    tap(host, 'Step X:');
    expect(opened.at(-1)?.step()).toBe(0.25);
    opened.at(-1)?.commit(1.5);
    const parameters = ModifierVolume.read(volume).modifiers[0]?.parameters;
    expect(parameters?.['count']).toBe(5);
    expect(parameters?.['offsetX']).toBe(1.5);
    expect(opened[0]).toMatchObject({ integer: true, min: 1 });
    expect(host.modifierEdit).toHaveBeenCalledTimes(5);
  });

  it('steps Mirror axis, reorders, switches off and removes', () => {
    const { volume, host, card } = stackHost();
    tap(host, '2. Mirror');
    tap(host, 'Axis: X');
    expect(ModifierVolume.read(volume).modifiers[1]?.parameters['axis']).toBe('Y');
    tap(host, 'Move Up');
    expect(kinds(volume)).toEqual(['mirror', 'linear']);
    tap(host, 'On');
    expect(ModifierVolume.read(volume).modifiers[0]?.enabled).toBe(false);
    tap(host, 'Remove');
    expect(kinds(volume)).toEqual(['linear']);
    expect(card.id).toBeNull();
  });

  it('steps from the live value when a tile is pressed twice before it redraws', () => {
    const { volume, host } = stackHost();
    tap(host, '2. Mirror');
    const axis = vrWorkbenchCatalogModifiers(host).find((tool) => tool.label.startsWith('Axis:'));
    axis?.run();
    axis?.run();
    expect(ModifierVolume.read(volume).modifiers[1]?.parameters['axis']).toBe('Z');
    expect(vrModifierEditStatus({ kind: 'param', id: 'a', key: 'axis', value: 'Z', label: 'Axis' }, true)).toBe(
      'Axis: Z',
    );
  });

  it('duplicates a modifier right after itself', () => {
    const { volume, host } = stackHost();
    tap(host, '1. Linear Array');
    tap(host, 'Duplicate');
    expect(kinds(volume)).toEqual(['linear', 'linear', 'mirror']);
  });

  it('keeps the first modifier of a generator stack pinned, as the desktop card menu does', () => {
    const { volume, host } = stackHost();
    ModifierVolume.write(volume, { ...ModifierVolume.read(volume), role: 'generator' });
    const [first, second] = ModifierVolume.read(volume).modifiers;
    if (!first || !second) throw new Error('stack');
    expect(vrModifierCommandBuild(volume, { kind: 'move', id: first.id, delta: 1 })).toBeNull();
    expect(vrModifierCommandBuild(volume, { kind: 'move', id: second.id, delta: -1 })).toBeNull();
    expect(vrModifierCommandBuild(volume, { kind: 'remove', id: first.id })).toBeNull();
    expect(vrModifierCommandBuild(volume, { kind: 'duplicate', id: first.id })).toBeNull();
    tap(host, '1. Linear Array');
    const enabled = (label: string) =>
      vrWorkbenchCatalogModifiers(host)
        .find((tool) => tool.label === label)
        ?.isEnabled();
    expect([enabled('Move Up'), enabled('Move Down'), enabled('Duplicate'), enabled('Remove')]).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect(vrModifierEditStatus({ kind: 'remove', id: first.id }, false)).toBe('Not possible for this modifier');
  });

  it('shows a setting its kind leaves out at its default (Stairs Nosing) as that default', () => {
    const { volume, host, opened } = stackHost();
    vrModifierCommandBuild(volume, { kind: 'add', id: 'stairs' })?.execute();
    tap(host, '3. ');
    tap(host, 'Nosing:');
    expect(opened.at(-1)?.read()).toBe(0);
  });

  it('wraps choices, hides fields of other modes and words statuses', () => {
    const field = {
      key: 'axis',
      label: 'Axis',
      type: 'choice' as const,
      default: 'X',
      choices: [
        { value: 'X', label: 'X' },
        { value: 'Z', label: 'Z' },
      ],
    };
    expect(vrModifierChoiceNext(field, 'Z')).toBe('X');
    const { volume } = stackHost();
    const linear = ModifierVolume.read(volume).modifiers[0];
    expect(linear && vrModifierCardFields(linear).some((candidate) => candidate.key === 'offsetX')).toBe(false);
    expect(vrModifierEditStatus({ kind: 'move', id: 'a', delta: -1 }, true)).toBe('Moved the modifier up');
    expect(vrModifierEditStatus({ kind: 'add', id: 'linear' }, false)).toBe('The modifier stack is full');
  });
});
