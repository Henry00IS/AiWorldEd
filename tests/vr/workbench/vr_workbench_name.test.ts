import { describe, expect, it, vi } from 'vitest';
import { vrWorkbenchNameTools } from '@/vr/workbench/vr_workbench_name.js';

describe('vrWorkbenchNameTools', () => {
  it('shows the name, opens the keyboard on it and lights while typing', () => {
    let open: string | null = null;
    const host = {
      objectNameRead: () => 'Brush.424',
      objectRename: vi.fn(),
      textpadOpen: vi.fn((field: { key: string }) => (open = field.key)),
      textpadFieldKey: () => open,
    };
    const [tile] = vrWorkbenchNameTools(host, 'Inspector');
    expect(tile?.label).toBe('Name: Brush.424');
    expect(tile?.isOn?.()).toBe(false);
    tile?.run();
    expect(tile?.isOn?.()).toBe(true);
    const [quick] = vrWorkbenchNameTools(host, 'Quick', 'Rename');
    expect(quick?.label).toBe('Rename');
    const field = host.textpadOpen.mock.calls[0]?.[0] as unknown as { commit: (name: string) => void };
    field.commit('Door');
    expect(host.objectRename).toHaveBeenCalledWith('Door');
  });

  it('is disabled unless exactly one object is selected, and absent without a keyboard', () => {
    const [tile] = vrWorkbenchNameTools(
      { objectNameRead: () => null, objectRename: vi.fn(), textpadOpen: vi.fn() },
      'Quick',
    );
    expect(tile?.isEnabled()).toBe(false);
    expect(vrWorkbenchNameTools({ objectNameRead: () => 'A', objectRename: vi.fn() }, 'Quick')).toEqual([]);
  });
});
