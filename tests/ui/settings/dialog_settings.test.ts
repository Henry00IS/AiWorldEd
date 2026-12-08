import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { EditorSettingsStore } from '@/settings/store/editor_settings_store.js';
import { MemorySettingsStorage } from '@/settings/storage/settings_storage.js';
import { DialogSettings } from '@/ui/settings/dialog_settings.js';

describe('SettingsDialog', () => {
  let host: HTMLElement;
  let store: EditorSettingsStore;
  let dialog: DialogSettings;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    store = new EditorSettingsStore(new MemorySettingsStorage());
    dialog = new DialogSettings(host, store);
  });

  afterEach(() => {
    dialog.dispose();
    host.remove();
  });

  it('should start hidden until toggled open', () => {
    expect(dialog.isOpen()).toBe(false);
    expect(dialog.isMountedInHost()).toBe(false);
    expect(dialog.getBackdropElement().style.display).toBe('none');
    expect(host.contains(dialog.getBackdropElement())).toBe(false);
    dialog.toggle();
    expect(dialog.isOpen()).toBe(true);
    expect(dialog.isMountedInHost()).toBe(true);
    expect(host.contains(dialog.getBackdropElement())).toBe(true);
    expect(dialog.getBackdropElement().style.display).toBe('flex');
    dialog.toggle();
    expect(dialog.isOpen()).toBe(false);
    expect(dialog.isMountedInHost()).toBe(false);
    expect(host.contains(dialog.getBackdropElement())).toBe(false);
  });

  it('should expose settings tabs without the removed Themes tab', () => {
    dialog.show();
    const panel = dialog.getPanelElement();
    const labels = Array.from(panel.querySelectorAll('[role="tab"]')).map((tab) => (tab.textContent || '').trim());
    expect(labels).toEqual(['View', 'Mouse', 'Keyboard', 'Update']);
    // Export targets are chosen in the Export dialog, not in a Games tab.
    expect(panel.querySelector('[data-settings-tab="games"]')).toBeNull();
    expect(panel.querySelector('[data-settings-tab="themes"]')).toBeNull();
  });

  it('should place the header close button flush in the top-right corner', () => {
    dialog.show();
    const panel = dialog.getPanelElement();
    const closeButton = panel.querySelector('button[aria-label="Close settings"]') as HTMLButtonElement;
    expect(closeButton).toBeTruthy();
    expect(closeButton.style.position).toBe('absolute');
    expect(closeButton.style.top).toBe('0px');
    expect(closeButton.style.right).toBe('0px');
    expect(closeButton.style.width).toBe('31px');
    expect(closeButton.style.height).toBe('31px');
    expect(closeButton.style.borderStyle).toBe('none');
  });

  it('should place a Reset… control on the right of the tab bar', () => {
    dialog.show();
    const panel = dialog.getPanelElement();
    const reset = panel.querySelector('[data-settings-action="reset-all-settings"]') as HTMLButtonElement;
    expect(reset).toBeTruthy();
    expect(reset.textContent).toBe('Reset…');
    expect(reset.style.marginLeft).toBe('auto');
  });

  it('should confirm before invoking the reset host callback', async () => {
    let resetCalls = 0;
    dialog.dispose();
    dialog = new DialogSettings(host, store, {
      onResetAllSettings: () => {
        resetCalls += 1;
      },
    });
    dialog.show();
    const reset = dialog
      .getPanelElement()
      .querySelector('[data-settings-action="reset-all-settings"]') as HTMLButtonElement;
    reset.click();
    await Promise.resolve();
    const yes = host.querySelector('[data-message-box-accept="true"]') as HTMLButtonElement;
    expect(yes).toBeTruthy();
    expect(resetCalls).toBe(0);
    yes.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(resetCalls).toBe(1);
  });

  it('should expose View tab controls for theme textures icon size and font', () => {
    dialog.show();
    dialog.showTab('view');
    const content = dialog.getContentElement();
    expect(content.textContent).toContain('User Interface');
    expect(content.textContent).not.toContain('Viewports');
    expect(content.querySelector('[data-settings-field="viewport-pane-count"]')).toBeNull();
    expect(content.textContent).toContain('Textures');
    expect(content.textContent).toContain('Texture Browser');
    expect(content.textContent).toContain('Expanded Toolbar Button Labels');
    expect(content.textContent).toContain('Renderer Font Size');
    expect(content.textContent).toContain('Fonts');

    const theme = content.querySelector('[data-settings-field="theme"]') as HTMLSelectElement;
    theme.value = 'system';
    theme.dispatchEvent(new Event('change', { bubbles: true }));
    expect(store.getViewSettings().theme).toBe('system');

    expect(content.querySelector('[data-settings-field="brightness"]')).toBeNull();
    expect(content.textContent).not.toContain('Brightness');

    const toolbarLabels = content.querySelector('[data-settings-field="toolbar-button-labels"]') as HTMLInputElement;
    toolbarLabels.checked = false;
    toolbarLabels.dispatchEvent(new Event('change', { bubbles: true }));
    expect(store.getViewSettings().toolbarButtonLabels).toBe(false);

    const textureFilter = content.querySelector('[data-settings-field="texture-filter-mode"]') as HTMLSelectElement;
    expect(textureFilter.value).toBe('trilinear');
    textureFilter.value = 'point';
    textureFilter.dispatchEvent(new Event('change', { bubbles: true }));
    expect(store.getViewSettings().textureFilterMode).toBe('point');

    const refreshedContent = dialog.getContentElement();
    const anisotropy = refreshedContent.querySelector(
      '[data-settings-field="anisotropy-preference"]',
    ) as HTMLSelectElement;
    expect(anisotropy.value).toBe('max');
    expect(anisotropy.disabled).toBe(true);

    store.setTextureFilterMode('trilinear');
    const afterFilterReset = dialog.getContentElement();
    const enabledAnisotropy = afterFilterReset.querySelector(
      '[data-settings-field="anisotropy-preference"]',
    ) as HTMLSelectElement;
    expect(enabledAnisotropy.disabled).toBe(false);
    enabledAnisotropy.value = '8x';
    enabledAnisotropy.dispatchEvent(new Event('change', { bubbles: true }));
    expect(store.getViewSettings().anisotropyPreference).toBe('8x');

    const afterAnisotropy = dialog.getContentElement();
    const iconSize = afterAnisotropy.querySelector('[data-settings-field="material-icon-size"]') as HTMLSelectElement;
    iconSize.value = '200';
    iconSize.dispatchEvent(new Event('change', { bubbles: true }));
    expect(store.getViewSettings().materialBrowserIconSizePercent).toBe(200);

    const afterIconSize = dialog.getContentElement();
    const fontSize = afterIconSize.querySelector('[data-settings-field="renderer-font-size"]') as HTMLSelectElement;
    fontSize.value = '18';
    fontSize.dispatchEvent(new Event('change', { bubbles: true }));
    expect(store.getViewSettings().rendererFontSize).toBe(18);
  });

  it('should capture and persist keyboard shortcuts from the Keyboard tab', () => {
    dialog.show();
    dialog.showTab('keyboard');
    const moveInput = dialog
      .getContentElement()
      .querySelector('[data-settings-field="keyboard-shortcut-move"]') as HTMLInputElement;
    const deleteInput = dialog
      .getContentElement()
      .querySelector('[data-settings-field="keyboard-shortcut-delete_selected"]') as HTMLInputElement;
    const saveInput = dialog
      .getContentElement()
      .querySelector('[data-settings-field="keyboard-shortcut-save"]') as HTMLInputElement;
    const clipInput = dialog
      .getContentElement()
      .querySelector('[data-settings-field="keyboard-shortcut-clip_commit"]') as HTMLInputElement;

    moveInput.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', bubbles: true }));
    deleteInput.dispatchEvent(new KeyboardEvent('keydown', { code: 'Backspace', bubbles: true }));
    saveInput.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP', ctrlKey: true, bubbles: true }));

    expect(store.getKeyboardShortcutSettings().move.code).toBe('KeyM');
    expect(store.getKeyboardShortcutSettings().delete_selected.code).toBe('Backspace');
    expect(store.getKeyboardShortcutSettings().save.code).toBe('KeyP');
    expect(store.getKeyboardShortcutSettings().save.ctrl).toBe(true);
    expect(clipInput.value).toBe('Enter');
  });

  it('should rebind the play gear key by physical position, ignoring modifiers and the produced character', () => {
    dialog.show();
    dialog.showTab('keyboard');
    const content = dialog.getContentElement();
    const titles = Array.from(content.querySelectorAll('.settings-dialog-category-title')).map((element) =>
      (element.textContent || '').trim(),
    );
    const gearInput = () =>
      content.querySelector('[data-settings-field="keyboard-shortcut-play_gear"]') as HTMLInputElement;
    expect(titles).toContain('Play Mode');
    expect(gearInput().value).toBe('Q');
    gearInput().dispatchEvent(
      new KeyboardEvent('keydown', { code: 'KeyA', key: 'q', shiftKey: true, ctrlKey: true, bubbles: true }),
    );
    expect(store.getKeyboardShortcutSettings().play_gear).toEqual({
      code: 'KeyA',
      ctrl: false,
      shift: false,
      alt: false,
      meta: false,
    });
  });

  it('should show fixed reminders for UV smear and 3D fly navigation keys', () => {
    dialog.show();
    dialog.showTab('keyboard');
    const content = dialog.getContentElement();
    const categoryTitles = Array.from(content.querySelectorAll('.settings-dialog-category-title')).map((element) =>
      (element.textContent || '').trim(),
    );
    const reminders = Array.from(content.querySelectorAll('[data-settings-reminder]')).map((element) => ({
      id: element.getAttribute('data-settings-reminder'),
      value: (element as HTMLInputElement).value,
      readOnly: (element as HTMLInputElement).readOnly,
    }));

    expect(categoryTitles).toContain('Navigation & Modifiers');
    expect(categoryTitles).not.toContain('Navigation & Modifiers (Fixed)');
    expect(reminders).toEqual([
      { id: 'keyboard-reminder-edit-knife', value: 'K', readOnly: true },
      { id: 'keyboard-reminder-edit-loop-cut', value: 'Ctrl+R', readOnly: true },
      { id: 'keyboard-reminder-edit-merge', value: 'M', readOnly: true },
      { id: 'keyboard-reminder-edit-extrude', value: 'E', readOnly: true },
      { id: 'keyboard-reminder-edit-inset', value: 'I', readOnly: true },
      { id: 'keyboard-reminder-edit-connect', value: 'J', readOnly: true },
      { id: 'keyboard-reminder-edit-split', value: 'Y', readOnly: true },
      { id: 'keyboard-reminder-edit-bevel', value: 'Ctrl+B', readOnly: true },
      { id: 'keyboard-reminder-edit-duplicate-faces', value: 'Shift+D', readOnly: true },
      { id: 'keyboard-reminder-edit-select-all', value: 'Ctrl+A / Alt+A', readOnly: true },
      { id: 'keyboard-reminder-edit-select-invert', value: 'Ctrl+I', readOnly: true },
      { id: 'keyboard-reminder-edit-select-more-less', value: 'Ctrl+] / Ctrl+[', readOnly: true },
      { id: 'keyboard-reminder-edit-select-linked', value: 'Ctrl+L', readOnly: true },
      { id: 'keyboard-reminder-edit-select-loop-ring', value: 'Alt+L / Alt+R', readOnly: true },
      { id: 'keyboard-reminder-uv-smear', value: 'M', readOnly: true },
      { id: 'keyboard-reminder-one-shot-transform', value: 'G / R / S', readOnly: true },
      { id: 'keyboard-reminder-uv-transform', value: 'G / R / S', readOnly: true },
      { id: 'keyboard-reminder-fly-forward-backward', value: 'W / S', readOnly: true },
      { id: 'keyboard-reminder-fly-left-right', value: 'A / D', readOnly: true },
      { id: 'keyboard-reminder-fly-down-up', value: 'Q / E', readOnly: true },
      { id: 'keyboard-reminder-fly-speed-boost', value: 'Shift', readOnly: true },
      { id: 'keyboard-reminder-path-add', value: 'E', readOnly: true },
      { id: 'keyboard-reminder-path-subdivide', value: 'K', readOnly: true },
      { id: 'keyboard-reminder-path-delete', value: 'Del', readOnly: true },
      { id: 'keyboard-reminder-path-kinds', value: 'Shift+1 … Shift+5', readOnly: true },
      { id: 'keyboard-reminder-path-closed', value: 'C', readOnly: true },
      { id: 'keyboard-reminder-path-reverse', value: 'Shift+R', readOnly: true },
      { id: 'keyboard-reminder-path-twist', value: '[ / ]', readOnly: true },
      { id: 'keyboard-reminder-path-twist-fine', value: 'Shift+[ / Shift+]', readOnly: true },
      { id: 'keyboard-reminder-path-twist-reset', value: 'Alt+T', readOnly: true },
      { id: 'keyboard-reminder-path-select-all', value: 'Ctrl+A / Alt+A', readOnly: true },
    ]);
  });

  it('should persist Mouse tab sensitivities and navigation options', () => {
    dialog.show();
    dialog.showTab('mouse');
    const content = dialog.getContentElement();
    expect(content.textContent).toContain('Mouse Look');
    expect(content.textContent).toContain('Mouse Pan');
    expect(content.textContent).toContain('Mouse Move');

    const moveSpeed = content.querySelector('[data-settings-field="move-speed"]') as HTMLInputElement;
    moveSpeed.value = '8';
    moveSpeed.dispatchEvent(new Event('input', { bubbles: true }));
    const rebuiltLookSensitivity = content.querySelector(
      '[data-settings-field="look-sensitivity"]',
    ) as HTMLInputElement;
    rebuiltLookSensitivity.value = '61';
    rebuiltLookSensitivity.dispatchEvent(new Event('input', { bubbles: true }));
    const panInvertYAxis = content.querySelector('[data-settings-field="pan-invert-y-axis"]') as HTMLInputElement;
    panInvertYAxis.click();
    const moveTowardsCursor = content.querySelector(
      '[data-settings-field="move-camera-towards-cursor"]',
    ) as HTMLInputElement;
    moveTowardsCursor.click();

    const mouse = store.getMouseSettings();
    expect(mouse.moveSpeed).toBe(8);
    expect(mouse.lookSensitivity).toBe(61);
    expect(mouse.panInvertYAxis).toBe(true);
    expect(mouse.moveCameraTowardsCursor).toBe(true);
  });

  it('should close when Escape is pressed', () => {
    dialog.show();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(dialog.isOpen()).toBe(false);
  });

  it('should inject settings dialog styles once', () => {
    dialog.show();
    expect(document.getElementById('aiworlded-settings-dialog-styles')).toBeTruthy();
  });

  it('should use editor theme tokens for panel chrome', () => {
    dialog.show();
    const panel = dialog.getPanelElement();
    expect(panel.style.background).toContain('26, 26, 26');
    expect(panel.style.fontFamily).toContain('Segoe UI');
    expect(panel.style.color.replace(/\s/g, '')).toMatch(/#e0e0e0|rgb\(224,224,224\)/);
    expect(panel.style.border).toContain('10, 10, 10');
  });
});
