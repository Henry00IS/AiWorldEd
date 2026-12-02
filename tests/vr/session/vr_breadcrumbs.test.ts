import { describe, expect, it, vi } from 'vitest';
import {
  VR_BREADCRUMBS_KEY,
  VR_BREADCRUMBS_LIMIT,
  VrBreadcrumbs,
  vrBreadcrumbsParse,
} from '@/vr/session/vr_breadcrumbs.js';

/**
 * Builds an in-memory storage.
 *
 * @returns Storage.
 */
function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
    clear: () => items.clear(),
    key: () => null,
    get length() {
      return items.size;
    },
  };
}

describe('VrBreadcrumbs', () => {
  it('keeps the steps of the last start, stamped, in storage and the console', () => {
    let clock = 1000;
    const storage = memoryStorage();
    const log = vi.fn();
    const crumbs = new VrBreadcrumbs(storage, () => clock, log);
    crumbs.begin('requesting immersive-vr session');
    clock += 250;
    crumbs.add('session granted');
    expect(crumbs.last()).toBe('+250 ms session granted');
    expect(log).toHaveBeenLastCalledWith('[AiWorldEd VR] +250 ms session granted');
    expect(new VrBreadcrumbs(storage).read()).toEqual(crumbs.read());
    crumbs.begin('again');
    expect(crumbs.read()).toHaveLength(1);
    expect(vrBreadcrumbsParse(storage.getItem(VR_BREADCRUMBS_KEY))).toHaveLength(1);
  });

  it('keeps the first step and the latest ones when the trail grows long', () => {
    const crumbs = new VrBreadcrumbs(
      memoryStorage(),
      () => 0,
      () => undefined,
    );
    crumbs.begin('start');
    for (let index = 0; index < 100; index++) crumbs.add(`step ${index}`);
    expect(crumbs.read()).toHaveLength(VR_BREADCRUMBS_LIMIT);
    expect(crumbs.read()[0]).toMatch(/start$/);
    expect(crumbs.last()).toBe('+0 ms step 99');
  });

  it('survives broken or blocked storage', () => {
    expect(vrBreadcrumbsParse('{oops')).toEqual([]);
    expect(vrBreadcrumbsParse('[1,"a"]')).toEqual(['a']);
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    } as unknown as Storage;
    const crumbs = new VrBreadcrumbs(
      blocked,
      () => 0,
      () => undefined,
    );
    expect(crumbs.read()).toEqual([]);
    expect(() => crumbs.begin('start')).not.toThrow();
    expect(crumbs.last()).toMatch(/start$/);
  });
});
