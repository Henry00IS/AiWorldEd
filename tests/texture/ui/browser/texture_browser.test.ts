import { THUMBNAIL_GRID_THUMB_CLASS } from '@/ui/thumbnail_grid/thumbnail_grid.js';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  TextureBrowser,
  TEXTURE_BROWSER_DEFAULT_WIDTH_PX,
  TEXTURE_BROWSER_DEFAULT_HEIGHT_PX,
  TEXTURE_BROWSER_MIN_WIDTH_PX,
  TEXTURE_BROWSER_MIN_HEIGHT_PX,
  TEXTURE_BROWSER_ROOM_TOOLTIP,
  TEXTURE_BROWSER_TOOLBAR_CONTROL_HEIGHT_PX,
} from '@/texture/ui/browser/texture_browser.js';
import { VIRTUAL_LIST_SCROLLBAR_BIND_SCROLLER_CLASS } from '@/ui/virtual_list/virtual_list_scrollbar_bind.js';
import {
  TEXTURE_BROWSER_THUMB_CLASS,
  TEXTURE_BROWSER_GRID_CLASS,
  TEXTURE_BROWSER_MIN_TRACK_PX,
} from '@/texture/ui/browser/texture_browser_styles.js';
import { FloatingPanelStack } from '@/ui/floating_panel/panel_floating_stack.js';
import { TextureBrowserEntry } from '@/texture/library/texture_browser_entry.js';
import { UvEditor } from '@/texture/ui/uv/uv_editor.js';
import { thumbnailGridTestSizeInstall } from '../../../ui/thumbnail_grid/thumbnail_grid_test_layout.js';

describe('TextureBrowser', () => {
  beforeEach(() => thumbnailGridTestSizeInstall());
  afterEach(() => vi.restoreAllMocks());
  let host: HTMLElement;
  let onOpenProject: ReturnType<typeof vi.fn<() => void>>;
  let onSelectTexture: ReturnType<typeof vi.fn<(entryId: string) => void>>;
  let browser: TextureBrowser;

  beforeEach(() => {
    FloatingPanelStack.resetForTests();
    host = document.createElement('div');
    document.body.appendChild(host);
    onOpenProject = vi.fn<() => void>();
    onSelectTexture = vi.fn<(entryId: string) => void>();
    browser = new TextureBrowser(host, {
      onOpenProject,
      onSelectTexture,
    });
  });

  afterEach(() => {
    browser.dispose();
    if (host.parentNode) host.parentNode.removeChild(host);
  });

  it('should start hidden until shown', () => {
    expect(browser.isOpen()).toBe(false);
    expect(browser.isMountedInHost()).toBe(false);
    expect(host.contains(browser.getRootElement())).toBe(false);
  });

  it('should open and close without a pin control', () => {
    browser.show();
    expect(browser.isOpen()).toBe(true);
    expect(host.contains(browser.getRootElement())).toBe(true);
    expect(host.textContent).not.toContain('Pin');
    browser.hide(true);
    expect(browser.isOpen()).toBe(false);
    expect(host.contains(browser.getRootElement())).toBe(false);
  });

  it('should toggle visibility', () => {
    browser.toggle();
    expect(browser.isOpen()).toBe(true);
    browser.toggle();
    expect(browser.isOpen()).toBe(false);
  });

  it('should invoke open-project when the toolbar button is clicked', () => {
    browser.show();
    const openButton = host.querySelector('button[aria-label="Open Project Folder"]') as HTMLButtonElement;
    openButton.click();
    expect(onOpenProject).toHaveBeenCalledTimes(1);
  });

  it('should hide the open-project button once a project provides textures', () => {
    browser.show();
    const openButton = host.querySelector('button[aria-label="Open Project Folder"]') as HTMLButtonElement;
    browser.setSource('project');
    expect(openButton.style.display).toBe('none');
    browser.setSource('remote');
    browser.setEntries([createEntry('a.png', 'a', 'blob:a')], 'a.png', null);
    expect(openButton.style.display).toBe('none');
    expect(host.textContent).toContain('Textures From the Room Owner');
    const label = [...host.querySelectorAll<HTMLElement>('*')].find(
      (element) => element.textContent === 'Textures From the Room Owner',
    );
    expect(label?.title).toBe(TEXTURE_BROWSER_ROOM_TOOLTIP);
    browser.setSource('none');
    expect(openButton.style.display).toBe('');
  });

  it('should filter tiles by the search text', () => {
    browser.setEntries(
      [createEntry('walls/brick.png', 'brick', 'blob:b'), createEntry('floor.png', 'floor', 'blob:f')],
      null,
      'P',
    );
    browser.show();
    const search = host.querySelector('input[aria-label="Search textures"]') as HTMLInputElement;
    search.value = 'WALL';
    search.dispatchEvent(new Event('input'));
    const shown = [...host.querySelectorAll<HTMLElement>('[data-entry-id]')].filter(
      (tile) => tile.style.display !== 'none',
    );
    expect(shown.map((tile) => tile.dataset['entryId'])).toEqual(['walls/brick.png']);
  });

  it('should render thumbs as background-image squares with names below', () => {
    const entries = [createEntry('brick.png', 'brick', 'blob:brick'), createEntry('floor.png', 'floor', 'blob:floor')];
    browser.setEntries(entries, 'brick.png', 'MyTextures');
    browser.show();
    expect(host.textContent).toContain('Texture Browser');
    expect(host.textContent).toContain('Project: MyTextures');
    expect(host.textContent).toContain('brick');
    expect(host.textContent).toContain('floor');
    expect(host.textContent).toContain('2 textures');
    const thumbs = host.querySelectorAll('[data-preview-thumb="true"]');
    expect(thumbs).toHaveLength(2);
    expect((thumbs[0] as HTMLElement).dataset['thumbnailUrl']).toBe('blob:brick');
    expect((thumbs[1] as HTMLElement).dataset['thumbnailUrl']).toBe('blob:floor');
    expect((thumbs[0] as HTMLElement).classList.contains(TEXTURE_BROWSER_THUMB_CLASS)).toBe(true);
  });

  it('hides the missing heading while searching unless its tiles match, and says when nothing matches', () => {
    browser.setEntries([createEntry('floor.png', 'floor', 'blob:floor')], null, 'MyGame', ['gone.png']);
    browser.show();
    const search = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    const visible = () =>
      [...browser.getGridElement().children]
        .filter((child) => (child as HTMLElement).style.display !== 'none')
        .map((child) => (child as HTMLElement).dataset['entryId'] ?? `# ${child.textContent}`);
    const type = (text: string) => {
      search.value = text;
      search.dispatchEvent(new Event('input'));
    };
    type('floor');
    expect(visible()).toEqual(['floor.png']);
    type('gone');
    expect(visible()).toEqual(['# Used in the level, missing on disk', 'gone.png']);
    type('zzz');
    expect(visible()).toEqual(['# Nothing matches “zzz”']);
    type('');
    expect(visible()).toEqual(['floor.png', '# Used in the level, missing on disk', 'gone.png']);
  });

  it('should report selection when a tile is clicked', () => {
    browser.setEntries([createEntry('metal.png', 'metal', 'blob:metal')], null, 'Pack');
    browser.show();
    const tile = host.querySelector('[aria-label="metal.png"]') as HTMLElement;
    tile.click();
    expect(onSelectTexture).toHaveBeenCalledWith('metal.png');
  });

  it('should highlight the selected tile with aria-selected', () => {
    browser.setEntries([createEntry('a.png', 'a', 'blob:a'), createEntry('b.png', 'b', 'blob:b')], 'a.png', 'Pack');
    browser.setSelectedId('b.png');
    browser.show();
    const selected = host.querySelector('[aria-label="b.png"]') as HTMLElement;
    const unselected = host.querySelector('[aria-label="a.png"]') as HTMLElement;
    expect(selected.getAttribute('aria-selected')).toBe('true');
    expect(unselected.getAttribute('aria-selected')).toBe('false');
  });

  it('should open near the bottom-right of the default anchor', () => {
    const anchor = document.createElement('div');
    document.body.appendChild(anchor);
    Object.defineProperty(anchor, 'getBoundingClientRect', {
      value: () => ({
        left: 100,
        top: 100,
        right: 900,
        bottom: 700,
        width: 800,
        height: 600,
        x: 100,
        y: 100,
        toJSON: () => ({}),
      }),
    });
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1200 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1000 });
    browser.setDefaultAnchor(anchor);
    browser.show();
    const panel = browser.getRootElement();
    const paddingPx = 8;
    expect(panel.style.left).toBe(`${900 - TEXTURE_BROWSER_DEFAULT_WIDTH_PX - paddingPx}px`);
    expect(panel.style.top).toBe(`${700 - TEXTURE_BROWSER_DEFAULT_HEIGHT_PX - paddingPx}px`);
    expect(panel.style.bottom).toBe('auto');
    expect(panel.style.width).toBe(`${TEXTURE_BROWSER_DEFAULT_WIDTH_PX}px`);
    expect(panel.style.height).toBe(`${TEXTURE_BROWSER_DEFAULT_HEIGHT_PX}px`);
    document.body.removeChild(anchor);
  });

  it('should use CSS auto-fill columns for the grid', () => {
    const grid = browser.getGridElement();
    expect(grid.classList.contains(TEXTURE_BROWSER_GRID_CLASS)).toBe(true);
    const sheet = document.getElementById('tb-browser-stylesheet');
    expect(sheet?.textContent).toContain(`repeat(auto-fill, minmax(${TEXTURE_BROWSER_MIN_TRACK_PX}px, 1fr))`);
  });

  it('should expose a resize handle and enforce minimum panel size', () => {
    browser.show();
    const panel = browser.getRootElement();
    const handle = host.querySelector('[aria-label="Resize browser"]') as HTMLElement;
    expect(handle).toBeTruthy();
    expect(panel.style.minWidth).toBe(`${TEXTURE_BROWSER_MIN_WIDTH_PX}px`);
    expect(panel.style.minHeight).toBe(`${TEXTURE_BROWSER_MIN_HEIGHT_PX}px`);
    expect(panel.style.overflow).toBe('hidden');
    Object.defineProperty(panel, 'getBoundingClientRect', {
      value: () => ({
        left: 40,
        top: 50,
        right: 40 + TEXTURE_BROWSER_DEFAULT_WIDTH_PX,
        bottom: 50 + TEXTURE_BROWSER_DEFAULT_HEIGHT_PX,
        width: TEXTURE_BROWSER_DEFAULT_WIDTH_PX,
        height: TEXTURE_BROWSER_DEFAULT_HEIGHT_PX,
        x: 40,
        y: 50,
        toJSON: () => ({}),
      }),
    });
    handle.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        button: 0,
        clientX: 500,
        clientY: 600,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: 500 + 80,
        clientY: 600 + 40,
      }),
    );
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    expect(panel.style.width).toBe(`${TEXTURE_BROWSER_DEFAULT_WIDTH_PX + 80}px`);
    expect(panel.style.height).toBe(`${TEXTURE_BROWSER_DEFAULT_HEIGHT_PX + 40}px`);
  });

  it('should use the shared thumbnail, the same one as the project browser', () => {
    browser.setEntries([createEntry('tile.png', 'tile', 'blob:tile')], 'tile.png', 'Pack');
    browser.show();
    const thumb = host.querySelector('[data-preview-thumb="true"]') as HTMLElement;
    expect(thumb.classList.contains(TEXTURE_BROWSER_THUMB_CLASS)).toBe(true);
    expect(thumb.classList.contains(THUMBNAIL_GRID_THUMB_CLASS)).toBe(true);
    expect(thumb.dataset['thumbnailFit']).toBe('contain');
  });

  it('should bring the texture browser above the UV editor when clicked', () => {
    const uvEditor = new UvEditor(host, {
      onAlign: vi.fn(),
      onApplyPartialTrs: vi.fn(),
      onRelativeOp: vi.fn(),
      onReset: vi.fn(),
    });
    uvEditor.show();
    browser.show();
    const browserRoot = browser.getRootElement();
    const uvEditorRoot = uvEditor.getRootElement();
    expect(Number(browserRoot.style.zIndex)).toBeGreaterThan(Number(uvEditorRoot.style.zIndex));
    uvEditorRoot.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(Number(uvEditorRoot.style.zIndex)).toBeGreaterThan(Number(browserRoot.style.zIndex));
    uvEditor.dispose();
  });

  it('should show empty-state copy when no entries are loaded', () => {
    browser.setEntries([], null, null);
    browser.show();
    expect(host.textContent).toContain('Open a project folder to browse textures');
    expect(host.textContent).toContain('No project open');
  });
  describe('scrolling and toolbar', () => {
    /**
     * Builds entries for ids.
     *
     * @param ids Texture ids.
     * @returns Entries.
     */
    const entriesOf = (ids: readonly string[]): TextureBrowserEntry[] => ids.map((id) => createEntry(id, id, ''));

    /**
     * Tops of the grid's children in its content, laid out as one column of 100
     * px rows (92 px tiles and the 8 px gap) with the window's spacers.
     *
     * @returns Top of each child, and the content height.
     */
    const contentLayout = (): { tops: Map<Element, number>; heightPx: number } => {
      const tops = new Map<Element, number>();
      let top = 0;
      for (const child of browser.getGridElement().children) {
        tops.set(child, top);
        const spacer = (child as HTMLElement).dataset['height'];
        top += spacer === undefined ? 100 : Number(spacer) + 8;
      }
      return { tops, heightPx: Math.max(0, top - 8) };
    };

    /**
     * Shows the browser with its grid laid out as one 100 px row per tile,
     * scrolled by scrollTop.
     */
    const layoutFake = (): void => {
      const grid = browser.getGridElement();
      // One narrow column in a 300 px viewport (a hidden grid builds no tile).
      thumbnailGridTestSizeInstall(120, 300);
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        if (this === grid) return new DOMRect(0, 0, 400, 300);
        const top = contentLayout().tops.get(this);
        return top === undefined ? new DOMRect(0, 0, 0, 0) : new DOMRect(0, top - grid.scrollTop, 100, 92);
      });
      browser.show();
    };

    afterEach(() => vi.restoreAllMocks());

    it('keeps the tiles in view in place when imported textures are listed or hidden, however often', () => {
      const project = Array.from({ length: 20 }, (_, index) => `p${String(index).padStart(2, '0')}.png`);
      const imported = Array.from({ length: 10 }, (_, index) => `embedded:i${index}.png`);
      browser.setEntries(entriesOf(project), null, 'game');
      layoutFake();
      browser.getGridElement().scrollTop = 1000;
      for (let toggle = 0; toggle < 6; toggle++) {
        browser.setEntries(entriesOf([...imported, ...project]), null, 'game');
        expect(browser.getGridElement().scrollTop).toBe(2000);
        browser.setEntries(entriesOf(project), null, 'game');
        expect(browser.getGridElement().scrollTop).toBe(1000);
      }
    });

    it('anchors on the next tile still listed when the first one in view is hidden', () => {
      const project = ['p0.png', 'p1.png', 'p2.png'];
      const imported = ['embedded:i0.png', 'embedded:i1.png'];
      const withImported = [project[0]!, ...imported, ...project.slice(1)];
      browser.setEntries(entriesOf(withImported), null, 'game');
      layoutFake();
      browser.getGridElement().scrollTop = 250;
      browser.setEntries(entriesOf(project), null, 'game');
      // i1 (half in view) is hidden; p1 sat 50 px below the top and stays there.
      expect(browser.getGridElement().scrollTop).toBe(50);
      // Listing them again, without scrolling in between, returns to where the user was.
      browser.setEntries(entriesOf(withImported), null, 'game');
      expect(browser.getGridElement().scrollTop).toBe(250);
    });

    it('returns to the tile the user scrolled to after the browser clamped a shorter list', () => {
      const grid = browser.getGridElement();
      // A browser-like grid: 100 px rows, a 300 px viewport, scrollTop clamped to the content and
      // a scroll event after every change of the offset (user or clamp).
      let offset = 0;
      const range = (): number => Math.max(0, contentLayout().heightPx - 300);
      Object.defineProperty(grid, 'scrollTop', {
        configurable: true,
        get: () => Math.min(offset, range()),
        set: (value: number) => {
          offset = Math.max(0, Math.min(value, range()));
          grid.dispatchEvent(new Event('scroll'));
        },
      });
      layoutFake();
      const project = Array.from({ length: 20 }, (_, index) => `p${String(index).padStart(2, '0')}.png`);
      const imported = Array.from({ length: 10 }, (_, index) => `embedded:i${index}.png`);
      browser.setEntries(entriesOf([...project, ...imported]), null, 'game');
      grid.scrollTop = 2400; // the user scrolls to p24 … the end
      const userTop = grid.scrollTop;
      for (let toggle = 0; toggle < 6; toggle++) {
        browser.setEntries(entriesOf(project), null, 'game');
        expect(grid.scrollTop).toBe(1692); // clamped: the list got shorter (20 rows, no gap after the last)
        grid.dispatchEvent(new Event('scroll'));
        browser.setEntries(entriesOf([...project, ...imported]), null, 'game');
        expect(grid.scrollTop).toBe(userTop);
      }
      grid.scrollTop = 500; // a real scroll moves the anchor
      browser.setEntries(entriesOf(project), null, 'game');
      expect(grid.scrollTop).toBe(500);
    });

    it("uses the outliner's custom scrollbar and gives the search box and buttons one height", () => {
      const grid = browser.getGridElement();
      expect(grid.classList.contains(VIRTUAL_LIST_SCROLLBAR_BIND_SCROLLER_CLASS)).toBe(true);
      expect(grid.parentElement?.children.length).toBe(2);
      const root = browser.getRootElement();
      const search = root.querySelector('input[type="search"]') as HTMLInputElement;
      const showImported = root.querySelector('[data-texture-browser-show-imported]') as HTMLButtonElement;
      expect(search.style.height).toBe(`${TEXTURE_BROWSER_TOOLBAR_CONTROL_HEIGHT_PX}px`);
      expect(showImported.style.height).toBe(search.style.height);
      expect(search.style.boxSizing).toBe('border-box');
      expect(showImported.style.boxSizing).toBe('border-box');
    });
  });
});

/**
 * Creates a lightweight entry for UI tests (no real object URL).
 *
 * @param id Entry id / relative path.
 * @param displayName Label under the thumbnail.
 * @param previewObjectUrl Fake blob URL.
 * @returns Texture browser entry.
 */
function createEntry(id: string, displayName: string, previewObjectUrl: string): TextureBrowserEntry {
  const file = new File(['x'], `${displayName}.png`, { type: 'image/png' });
  return {
    id,
    displayName,
    fileName: `${displayName}.png`,
    relativePath: id,
    previewObjectUrl,
    mimeType: 'image/png',
    byteSize: file.size,
    sourceFile: file,
  };
}
