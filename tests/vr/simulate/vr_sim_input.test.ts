import { afterEach, describe, expect, it, vi } from 'vitest';
import { vrSimControllerValues, vrSimControllerValuesCreate } from '@/vr/simulate/vr_sim_controls.js';
import { VrSimInput } from '@/vr/simulate/vr_sim_input.js';

/**
 * Builds a viewport element at 0,0 sized 200 by 100.
 *
 * @returns Element.
 */
function viewportElement(): HTMLElement {
  const element = document.createElement('div');
  document.body.appendChild(element);
  element.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100, x: 0, y: 0 }) as DOMRect;
  return element;
}

/**
 * Builds a pointer event at a point.
 *
 * @param type Type.
 * @param x Client x.
 * @param y Client y.
 * @param button Button.
 * @returns Event.
 */
function pointer(type: string, x: number, y: number, button = 0): MouseEvent {
  return new MouseEvent(type, { clientX: x, clientY: y, button, bubbles: true, cancelable: true });
}

describe('VrSimInput', () => {
  afterEach(() => document.body.replaceChildren());

  it('maps keys and mouse onto both controllers and keeps them from the editor', () => {
    const element = viewportElement();
    const input = new VrSimInput(window, element, null, false);
    const editorKey = vi.fn();
    const editorClick = vi.fn();
    window.addEventListener('keydown', editorKey);
    element.addEventListener('pointerdown', editorClick);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyB', cancelable: true }));
    element.dispatchEvent(pointer('pointerdown', 150, 25));
    const values = vrSimControllerValuesCreate();
    vrSimControllerValues(input, values);
    expect(values.left.stickY).toBe(1);
    expect(values.right.stickX).toBe(1);
    expect(values.right.secondaryPressed).toBe(true);
    expect(values.right.trigger).toBe(1);
    expect(input.mouse).toEqual({ x: 0.5, y: 0.5 });
    expect(editorKey).not.toHaveBeenCalled();
    expect(editorClick).not.toHaveBeenCalled();
    element.dispatchEvent(pointer('pointerup', 150, 25));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', cancelable: true }));
    vrSimControllerValues(input, values);
    expect(values.left.stickY).toBe(0);
    expect(values.right.trigger).toBe(0);
    input.dispose();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
    expect(editorKey).toHaveBeenCalledOnce();
    window.removeEventListener('keydown', editorKey);
  });

  it('leaves typing, other keys and panels over the viewport to the page', () => {
    const element = viewportElement();
    const panel = document.createElement('div');
    const field = document.createElement('input');
    document.body.append(panel, field);
    const input = new VrSimInput(window, element, null, false);
    field.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', bubbles: true }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ' }));
    panel.dispatchEvent(pointer('pointerdown', 50, 50));
    expect(input.keys.size).toBe(0);
    expect(input.isLeftDown).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyH' }));
    element.dispatchEvent(new WheelEvent('wheel', { deltaY: -400, clientX: 10, clientY: 10, bubbles: true }));
    expect(input.isReaching).toBe(true);
    expect(input.reachDelta).toBeCloseTo(0.1);
    input.dispose();
  });
});

describe('VrSimInput focus', () => {
  it('keeps held buttons when an element inside the page loses focus, and drops them when the window does', () => {
    const element = viewportElement();
    const input = new VrSimInput(window, element, null, false);
    element.dispatchEvent(pointer('pointerdown', 50, 50));
    const field = document.createElement('input');
    document.body.appendChild(field);
    field.dispatchEvent(new FocusEvent('blur'));
    expect(input.isLeftDown).toBe(true);
    window.dispatchEvent(new FocusEvent('blur'));
    expect(input.isLeftDown).toBe(false);
    input.dispose();
  });
});
