import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { EditorWindow } from '@/editor/window/editor_window.js';
import { ClipTool } from '@/editor/tools/clip_tool.js';
import { ToolClipPlane } from '@/tools/clip_plane/tool_clip_plane.js';
import type { HandlerClipPlane } from '@/tools/clip_plane/handler_clip_plane.js';
import { createDefaultKeyboardShortcutSettings } from '@/settings/store/settings_defaults.js';
import type { KeyboardShortcut, KeyboardShortcutSettings } from '@/settings/store/settings_types.js';

/**
 * Builds a keyboard shortcut with no modifiers.
 *
 * @param code Keyboard event code.
 * @returns Shortcut.
 */
function key(code: string): KeyboardShortcut {
  return { code, ctrl: false, shift: false, alt: false, meta: false };
}

/**
 * Builds a keydown event.
 *
 * @param code Physical key code.
 * @returns Keyboard event.
 */
function keyEvent(code: string): KeyboardEvent {
  return new KeyboardEvent('keydown', { code, key: code.replace(/^Key/, '').toLowerCase() });
}

describe('ClipTool rebound Flip / Clip / Split shortcuts', () => {
  function setup(shortcuts: Partial<KeyboardShortcutSettings>) {
    const placement = new ToolClipPlane();
    const handler = {
      onEditorPointerUp: vi.fn(),
      isMarkerDragging: () => false,
      onPointerDown: vi.fn(() => true),
      createSyntheticMouseEvent: () => ({ clientX: 0, clientY: 0 }) as MouseEvent,
      onEditorPointerMove: vi.fn(),
      commitClip: vi.fn(),
      flipPlane: vi.fn(),
      commitSplit: vi.fn(),
    } as unknown as HandlerClipPlane & {
      commitClip: ReturnType<typeof vi.fn>;
      flipPlane: ReturnType<typeof vi.fn>;
      commitSplit: ReturnType<typeof vi.fn>;
    };
    const editor = new EditorWindow();
    editor.validateTools();
    const clipTool = new ClipTool(placement, handler);
    const settings = { ...createDefaultKeyboardShortcutSettings(), ...shortcuts };
    clipTool.setShortcutSettingsProvider(() => settings);
    editor.setClipTool(clipTool);
    editor.userSwitchToClipTool();
    placement.addPoint(new THREE.Vector3(0, 0, 0));
    placement.addPoint(new THREE.Vector3(1, 0, 0));
    expect(clipTool.isBusy()).toBe(true);
    return { editor, handler };
  }

  it('commits with a rebound Commit Clip key and ignores the old Enter default', () => {
    const { editor, handler } = setup({ clip_commit: key('KeyC') });
    editor.onKeyDown('Enter', keyEvent('Enter'));
    expect(handler.commitClip).not.toHaveBeenCalled();
    editor.onKeyDown('KeyC', keyEvent('KeyC'));
    expect(handler.commitClip).toHaveBeenCalledTimes(1);
  });

  it('flips and splits with rebound keys and ignores the old F and X defaults', () => {
    const { editor, handler } = setup({ clip_flip: key('KeyG'), clip_split: key('KeyB') });
    editor.onKeyDown('KeyF', keyEvent('KeyF'));
    editor.onKeyDown('KeyX', keyEvent('KeyX'));
    expect(handler.flipPlane).not.toHaveBeenCalled();
    expect(handler.commitSplit).not.toHaveBeenCalled();
    editor.onKeyDown('KeyG', keyEvent('KeyG'));
    editor.onKeyDown('KeyB', keyEvent('KeyB'));
    expect(handler.flipPlane).toHaveBeenCalledTimes(1);
    expect(handler.commitSplit).toHaveBeenCalledTimes(1);
  });

  it('keeps the default Enter / F / X keys when nothing is rebound', () => {
    const { editor, handler } = setup({});
    editor.onKeyDown('KeyF', keyEvent('KeyF'));
    expect(handler.flipPlane).toHaveBeenCalledTimes(1);
    editor.onKeyDown('KeyX', keyEvent('KeyX'));
    expect(handler.commitSplit).toHaveBeenCalledTimes(1);
    editor.onKeyDown('Enter', keyEvent('Enter'));
    expect(handler.commitClip).toHaveBeenCalledTimes(1);
  });
});
