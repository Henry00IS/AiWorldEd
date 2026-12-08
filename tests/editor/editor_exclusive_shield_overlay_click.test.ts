import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EditorWindow } from '@/editor/window/editor_window.js';
import { Tool } from '@/editor/tools/tool.js';
import { EditorInputBridge } from '@/editor/window/editor_input_bridge.js';
import { FloatingPanelStack } from '@/ui/floating_panel/panel_floating_stack.js';

/** Busy tool fake so the exclusive shield mounts. */
class BusyTool extends Tool {
  /** @inheritdoc */
  override isBusy(): boolean {
    return true;
  }
}

/**
 * Gives an element a fixed bounding box.
 *
 * @param element Element to size.
 * @param left Left edge.
 * @param top Top edge.
 * @param width Width.
 * @param height Height.
 */
function setRect(element: HTMLElement, left: number, top: number, width: number, height: number): void {
  element.getBoundingClientRect = () =>
    ({
      left,
      top,
      right: left + width,
      bottom: top + height,
      width,
      height,
      x: left,
      y: top,
      toJSON: () => ({}),
    }) as DOMRect;
}

/**
 * Builds a pointer event at a client point.
 *
 * @param type Event type.
 * @param x Client X.
 * @param y Client Y.
 * @returns Pointer event.
 */
function pointer(type: string, x: number, y: number): PointerEvent {
  const down = type === 'pointerdown';
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: 0,
    buttons: down ? 1 : 0,
  });
}

describe('Exclusive shield overlay clicks', () => {
  let editor: EditorWindow;
  let host: HTMLElement;
  let viewportContent: HTMLElement;
  let optionsBar: HTMLElement;
  let clipButton: HTMLButtonElement;

  beforeEach(() => {
    FloatingPanelStack.resetForTests();
    editor = new EditorWindow();
    editor.switchTool(new BusyTool());
    host = document.createElement('div');
    viewportContent = document.createElement('div');
    viewportContent.className = 'editor-viewport-content';
    optionsBar = document.createElement('div');
    optionsBar.className = 'editor-viewport-tool-options-bar';
    clipButton = document.createElement('button');
    clipButton.textContent = 'Clip';
    optionsBar.appendChild(clipButton);
    viewportContent.appendChild(optionsBar);
    host.appendChild(viewportContent);
    document.body.appendChild(host);
    setRect(viewportContent, 0, 0, 400, 400);
    setRect(optionsBar, 10, 10, 220, 34);
    setRect(clipButton, 140, 14, 50, 26);
  });

  afterEach(() => {
    FloatingPanelStack.resetForTests();
    host.remove();
  });

  it('clicks an options-bar button above the shield instead of sending the press to the busy tool', () => {
    const bridge = new EditorInputBridge(editor);
    const mouseDownSpy = vi.spyOn(editor, 'onMouseDown');
    const buttonClick = vi.fn();
    clipButton.addEventListener('click', buttonClick);
    FloatingPanelStack.registerPointerBlockSurface(optionsBar);
    bridge.setExclusiveViewportRoot(viewportContent);
    bridge.install(host);
    const shield = bridge.getMountedExclusiveShieldElement(document);
    expect(shield).toBeTruthy();

    shield!.dispatchEvent(pointer('pointerdown', 160, 26));
    shield!.dispatchEvent(pointer('pointerup', 160, 26));

    expect(buttonClick).toHaveBeenCalledTimes(1);
    expect(mouseDownSpy).not.toHaveBeenCalled();
    bridge.uninstall();
  });

  it('still sends shield presses inside the viewport, away from overlays, to the busy tool', () => {
    const bridge = new EditorInputBridge(editor);
    const mouseDownSpy = vi.spyOn(editor, 'onMouseDown');
    FloatingPanelStack.registerPointerBlockSurface(optionsBar);
    bridge.setExclusiveViewportRoot(viewportContent);
    bridge.install(host);
    const shield = bridge.getMountedExclusiveShieldElement(document);

    shield!.dispatchEvent(pointer('pointerdown', 200, 200));
    shield!.dispatchEvent(pointer('pointerup', 200, 200));

    expect(mouseDownSpy).toHaveBeenCalledTimes(1);
    bridge.uninstall();
  });

  it('does not activate the button when the release lands outside it', () => {
    const bridge = new EditorInputBridge(editor);
    const mouseDownSpy = vi.spyOn(editor, 'onMouseDown');
    const buttonClick = vi.fn();
    clipButton.addEventListener('click', buttonClick);
    FloatingPanelStack.registerPointerBlockSurface(optionsBar);
    bridge.setExclusiveViewportRoot(viewportContent);
    bridge.install(host);
    const shield = bridge.getMountedExclusiveShieldElement(document);

    shield!.dispatchEvent(pointer('pointerdown', 160, 26));
    shield!.dispatchEvent(pointer('pointerup', 300, 300));

    expect(buttonClick).not.toHaveBeenCalled();
    expect(mouseDownSpy).not.toHaveBeenCalled();
    bridge.uninstall();
  });
});
