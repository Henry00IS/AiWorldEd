import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EditorWindow } from '@/editor/window/editor_window.js';
import { Tool } from '@/editor/tools/tool.js';
import { EditorInputBridge } from '@/editor/window/editor_input_bridge.js';
import { FloatingPanelStack } from '@/ui/floating_panel/panel_floating_stack.js';
import {
  registerBusyToolOptionControl,
  resetBusyToolOptionControlsForTests,
  type BusyToolOptionAction,
} from '@/editor/window/editor_busy_tool_option_controls.js';

/** Busy tool fake that records owned option actions delivered to it. */
class BusyOptionTool extends Tool {
  readonly actions: BusyToolOptionAction[] = [];
  private busy = true;

  /**
   * Sets the busy flag.
   *
   * @param value Busy state.
   */
  setBusy(value: boolean): void {
    this.busy = value;
  }

  /** @inheritdoc */
  override isBusy(): boolean {
    return this.busy;
  }

  /** @inheritdoc */
  onBusyToolOptionAction(action: BusyToolOptionAction): void {
    this.actions.push(action);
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
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: 0,
    buttons: type === 'pointerdown' ? 1 : 0,
  });
}

describe('Busy tool owned options-bar buttons through the exclusive shield', () => {
  let editor: EditorWindow;
  let tool: BusyOptionTool;
  let bridge: EditorInputBridge;
  let host: HTMLElement;
  let viewportContent: HTMLElement;
  let optionsBar: HTMLElement;
  let clipButton: HTMLButtonElement;
  let railButton: HTMLButtonElement;
  let menuItem: HTMLButtonElement;
  let shield: HTMLElement;

  beforeEach(() => {
    FloatingPanelStack.resetForTests();
    resetBusyToolOptionControlsForTests();
    editor = new EditorWindow();
    tool = new BusyOptionTool();
    editor.switchTool(tool);
    host = document.createElement('div');
    viewportContent = document.createElement('div');
    viewportContent.className = 'editor-viewport-content';
    optionsBar = document.createElement('div');
    clipButton = document.createElement('button');
    clipButton.textContent = 'Clip';
    optionsBar.appendChild(clipButton);
    const rail = document.createElement('div');
    railButton = document.createElement('button');
    railButton.textContent = 'Move';
    rail.appendChild(railButton);
    const menu = document.createElement('div');
    menuItem = document.createElement('button');
    menuItem.textContent = 'Save';
    menu.appendChild(menuItem);
    viewportContent.append(optionsBar, rail, menu);
    host.appendChild(viewportContent);
    document.body.appendChild(host);
    setRect(viewportContent, 0, 0, 400, 400);
    setRect(optionsBar, 10, 10, 220, 34);
    setRect(clipButton, 140, 14, 50, 26);
    setRect(rail, 0, 100, 40, 200);
    setRect(railButton, 4, 110, 32, 32);
    setRect(menu, 250, 0, 120, 80);
    setRect(menuItem, 255, 10, 100, 24);
    FloatingPanelStack.registerPointerBlockSurface(optionsBar);
    FloatingPanelStack.registerPointerBlockSurface(rail);
    FloatingPanelStack.registerPointerBlockSurface(menu);
    registerBusyToolOptionControl(clipButton, 'clip_commit');
    bridge = new EditorInputBridge(editor);
    bridge.setExclusiveViewportRoot(viewportContent);
    bridge.install(host);
    shield = bridge.getMountedExclusiveShieldElement(document)!;
    expect(shield).toBeTruthy();
  });

  afterEach(() => {
    bridge.uninstall();
    FloatingPanelStack.resetForTests();
    resetBusyToolOptionControlsForTests();
    host.remove();
  });

  it('delivers a press on the owned Clip button to the busy tool and never to the viewport', () => {
    const mouseDownSpy = vi.spyOn(editor, 'onMouseDown');
    const domClick = vi.fn();
    clipButton.addEventListener('click', domClick);

    shield.dispatchEvent(pointer('pointerdown', 160, 26));
    shield.dispatchEvent(pointer('pointerup', 160, 26));

    expect(tool.actions).toEqual(['clip_commit']);
    expect(mouseDownSpy).not.toHaveBeenCalled();
    expect(domClick).not.toHaveBeenCalled();
  });

  it('still eats a press on the tool rail while busy and sends it to the busy tool', () => {
    const mouseDownSpy = vi.spyOn(editor, 'onMouseDown');
    const railClick = vi.fn();
    railButton.addEventListener('click', railClick);

    shield.dispatchEvent(pointer('pointerdown', 20, 126));
    shield.dispatchEvent(pointer('pointerup', 20, 126));

    expect(railClick).not.toHaveBeenCalled();
    expect(mouseDownSpy).toHaveBeenCalledTimes(1);
    expect(tool.actions).toEqual([]);
  });

  it('still eats a press on an open menu while busy and sends it to the busy tool', () => {
    const mouseDownSpy = vi.spyOn(editor, 'onMouseDown');
    const menuClick = vi.fn();
    menuItem.addEventListener('click', menuClick);

    shield.dispatchEvent(pointer('pointerdown', 300, 22));
    shield.dispatchEvent(pointer('pointerup', 300, 22));

    expect(menuClick).not.toHaveBeenCalled();
    expect(mouseDownSpy).toHaveBeenCalledTimes(1);
    expect(tool.actions).toEqual([]);
  });

  it('does not deliver the action when the release lands outside the owned button', () => {
    const mouseDownSpy = vi.spyOn(editor, 'onMouseDown');

    shield.dispatchEvent(pointer('pointerdown', 160, 26));
    shield.dispatchEvent(pointer('pointerup', 300, 300));

    expect(tool.actions).toEqual([]);
    expect(mouseDownSpy).not.toHaveBeenCalled();
  });

  it('does not deliver the action for a disabled owned button, and still keeps the press from the viewport', () => {
    const mouseDownSpy = vi.spyOn(editor, 'onMouseDown');
    clipButton.disabled = true;

    shield.dispatchEvent(pointer('pointerdown', 160, 26));
    shield.dispatchEvent(pointer('pointerup', 160, 26));

    expect(tool.actions).toEqual([]);
    expect(mouseDownSpy).not.toHaveBeenCalled();
  });
});
