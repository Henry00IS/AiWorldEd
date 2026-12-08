import { describe, expect, it, vi } from 'vitest';
import { PanelDebugMenu } from '@/ui/debug_menu/panel_debug_menu.js';
import { StoreAiCaptureDebug } from '@/ai/client/store_ai_capture_debug.js';
import { ManagerImage } from '@/texture/image_manager/manager_image.js';
import {
  debugMenuImagesCells,
  debugMenuImagesLevelStates,
  debugMenuImagesPathShort,
  debugMenuImagesState,
} from '@/ui/debug_menu/debug_menu_images.js';
import type { ImageManagerEntryInfo } from '@/texture/image_manager/image_manager_types.js';
import { debugMenuMemorySections, type DebugMenuMemoryInput } from '@/ui/debug_menu/debug_menu_memory.js';
import type { ImageManagerFullImage } from '@/texture/image_manager/image_manager_types.js';

/** A manager with one loaded full image. */
function managerWithImage(): ManagerImage {
  const manager = new ManagerImage({
    now: () => 10_000,
    fullLoad: (_source, done) =>
      done({ width: 2048, height: 1024, close: () => {} } as unknown as ImageManagerFullImage),
    thumbnailMake: () => Promise.resolve(null),
  });
  manager.sourceSet({
    name: 'brick.png',
    origin: 'project',
    blob: new Blob(['x']),
    url: 'blob:x/1234',
    hash: () => 'abcdef0123456789',
  });
  manager.acquireFull('blob:x/1234');
  return manager;
}

describe('PanelDebugMenu', () => {
  it('has four tabs and builds only the selected one while open', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const panel = new PanelDebugMenu(host, null, new StoreAiCaptureDebug(), managerWithImage());
    const root = panel.getRootElement();
    const tabs = [...root.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent);
    expect(tabs).toEqual(['View capture', 'Image handles', 'Memory', 'Remote players']);
    expect(root.textContent).toContain('Debug Menu');
    panel.show();
    panel.tabSelect(1);
    expect(panel.tabSelected()).toBe('Image handles');
    expect(root.querySelector('table')?.textContent).toContain('brick.png');
    expect(root.textContent).toContain('8.00 MiB');
    panel.tabSelect(2);
    expect(root.textContent).toContain('Image manager — RAM');
    expect(root.textContent).toContain('MiB');
    panel.hide();
    expect(root.querySelector('table')).toBeNull();
    panel.dispose();
    host.remove();
  });

  it("puts the tool windows' status bar under the tabs, with the resize grip on it and the tab's figures", () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const panel = new PanelDebugMenu(host, null, new StoreAiCaptureDebug(), managerWithImage());
    panel.show();
    const root = panel.getRootElement();
    const status = root.querySelector<HTMLElement>('[role="status"]');
    const content = root.querySelector('[role="tabpanel"]');
    expect(status?.previousElementSibling).toBe(content);
    expect(status?.style.fontFamily).toBe('monospace');
    expect(status?.textContent).toBe('0 captures · 0 B');
    panel.tabSelect(1);
    expect(status?.textContent).toBe('1 image · 8.00 MiB (est.)');
    panel.tabSelect(2);
    expect(status?.textContent).toMatch(/^RAM .+ · VRAM .+ \(est\.\)$/);
    const grip = root.querySelector<HTMLElement>('[aria-label="Resize panel"]');
    expect(grip?.parentElement).toBe(root);
    root.getBoundingClientRect = () => new DOMRect(10, 10, 600, 400);
    grip!.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 600, clientY: 400, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 700, clientY: 300 }));
    window.dispatchEvent(new PointerEvent('pointerup', {}));
    expect(root.style.width).toBe('700px');
    expect(root.style.height).toBe('300px');
    panel.dispose();
    host.remove();
  });

  it('clears the cache from the Memory tab and says what was freed', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const manager = managerWithImage();
    const clear = vi.spyOn(manager, 'cacheClear').mockReturnValue({ ramBytes: 3 * 1024 * 1024, vramBytes: 1024 });
    const panel = new PanelDebugMenu(host, null, new StoreAiCaptureDebug(), manager);
    panel.show();
    panel.tabSelect(2);
    const root = panel.getRootElement();
    expect(root.textContent).toContain('Cache');
    const button = [...root.querySelectorAll('button')].find((each) => each.textContent === 'Clear cache');
    button!.click();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(root.querySelector('[role="status"]')?.textContent).toBe('Freed 3.00 MiB RAM, 1.00 KiB VRAM');
    expect(root.textContent).toContain('Freed 3.00 MiB RAM, 1.00 KiB VRAM.');
    panel.dispose();
    host.remove();
  });

  it('lists a handle row with users per level, binary sizes and state', () => {
    const manager = managerWithImage();
    const row = manager.entriesInfo()[0]!;
    expect(debugMenuImagesCells(row, 12_000)).toEqual([
      'brick.png',
      'project',
      'local',
      '',
      '#abcdef012345',
      '2048×1024',
      '0',
      '1',
      '0',
      '8.00 MiB',
      'full',
      '2 s ago',
    ]);
  });

  it('shows every memory size in binary units', () => {
    const input: DebugMenuMemoryInput = {
      ledger: {
        entries: 2,
        thumbnailBytes: 1536,
        thumbnailCacheBytes: 0,
        fullBytes: 3 * 1024 * 1024,
        gpuBytesPerContext: 4 * 1024 * 1024,
        contexts: 2,
        gpuBytes: 8 * 1024 * 1024,
        pooledRamBytes: 0,
        pooledGpuBytes: 0,
        ramBudgetBytes: 1024 ** 3,
        vramBudgetBytes: 2 * 1024 ** 3,
        evictions: 0,
        fetchedBytes: 0,
      },
      renderers: [{ label: 'shared_workspace', textures: 3, geometries: 4, programs: 2 }],
      gridCache: { count: 1, bytes: 512 },
      captures: { count: 0, bytes: 0 },
      heap: { used: 50 * 1024 * 1024, total: 64 * 1024 * 1024, limit: 4 * 1024 ** 3 },
      storage: null,
      network: {
        thumbnails: 3,
        thumbnailBytes: 48 * 1024,
        fulls: 1,
        fullBytes: 5 * 1024 * 1024,
        cancels: 2,
        failures: 0,
        queued: 1,
        inFlight: 2,
      },
    };
    const text = JSON.stringify(debugMenuMemorySections(input));
    expect(text).toContain('Room textures over the network');
    expect(text).toContain('5.00 MiB');
    expect(text).toContain('1.50 KiB');
    expect(text).toContain('3.00 MiB');
    expect(text).toContain('8.00 MiB');
    expect(text).toContain('2.00 GiB');
    expect(text).toContain('4.00 GiB');
    expect(text).toContain('512 B');
    expect(text).not.toMatch(/\d (KB|MB|GB)\b/);
    expect(text).toContain('shared_workspace');
  });

  it('sums up what an image holds from its levels, never "ready" for an empty one', () => {
    const level = (state: 'empty' | 'loading' | 'ready' | 'failed', bytes = 0, users = 0) => ({ users, state, bytes });
    const row = (levels: Partial<ImageManagerEntryInfo['levels']>, extra: Partial<ImageManagerEntryInfo> = {}) =>
      ({
        sourced: true,
        pooled: false,
        levels: { thumbnail: level('empty'), full: level('empty'), gpu: level('empty'), ...levels },
        ...extra,
      }) as ImageManagerEntryInfo;
    expect(debugMenuImagesState(row({}))).toBe('not loaded');
    expect(debugMenuImagesState(row({ gpu: level('ready', 0) }))).toBe('not loaded');
    expect(debugMenuImagesState(row({ full: level('loading') }))).toBe('loading');
    expect(debugMenuImagesState(row({ thumbnail: level('ready', 2048, 1) }))).toBe('thumbnail');
    expect(debugMenuImagesState(row({ thumbnail: level('ready', 2048) }, { pooled: true }))).toBe(
      'thumbnail (in unused pool)',
    );
    expect(debugMenuImagesState(row({ thumbnail: level('ready', 10), full: level('ready', 99, 1) }))).toBe('full');
    expect(debugMenuImagesState(row({ full: level('failed') }))).toBe('failed');
    expect(debugMenuImagesState(row({}, { sourced: false }))).toBe('missing');
    expect(debugMenuImagesLevelStates(row({ full: level('loading') }))).toBe(
      'thumbnail: not loaded · full: loading · GPU: not loaded',
    );
  });

  it('shows project paths, shortened from the left', () => {
    expect(debugMenuImagesPathShort('textures/decals/dirt.png')).toBe('textures/decals/dirt.png');
    const long = `textures/${'very-long-folder/'.repeat(5)}dirt.png`;
    const short = debugMenuImagesPathShort(long);
    expect(short.startsWith('…')).toBe(true);
    expect(short.endsWith('/dirt.png')).toBe(true);
    expect([...short].length).toBe(48);
  });

  it('marks room textures with what was fetched from the owner', () => {
    const manager = new ManagerImage({ now: () => 10_000, thumbnailMake: () => Promise.resolve(null) });
    const thumbnail = {
      blob: new Blob([new Uint8Array(2048)]),
      width: 256,
      height: 128,
      sourceWidth: 2048,
      sourceHeight: 1024,
    };
    manager.sourceSet({
      name: 'remote.png',
      origin: 'collaboration',
      blob: new File([], 'remote.png'),
      url: 'blob:x/remote',
      remote: {
        thumbnail: () => Promise.resolve(thumbnail),
        full: () => Promise.resolve(null),
        fetchedBytes: () => 2060,
      },
    });
    expect(debugMenuImagesCells(manager.entriesInfo()[0]!, 12_000).slice(2, 4)).toEqual(['remote', '2.01 KiB']);
  });
});
