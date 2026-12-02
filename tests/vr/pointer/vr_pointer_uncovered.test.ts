import { afterEach, describe, expect, it } from 'vitest';
import { panelFloatingScopeMark } from '@/ui/floating_panel/panel_floating_scope.js';
import { findPickSurfaceAtClientPoint } from '@/utils/pointer_client_hit.js';
import { vrPointerDispatch } from '@/vr/pointer/vr_pointer_events.js';

const elementFromPoint = document.elementFromPoint;

describe('VR laser over a desktop window', () => {
  afterEach(() => {
    document.elementFromPoint = elementFromPoint;
  });

  it('reaches the viewport under a floating window (the Debug Menu), while the mouse still does not', () => {
    const viewport = document.createElement('div');
    viewport.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0 }) as DOMRect;
    const menu = document.createElement('div');
    panelFloatingScopeMark(menu);
    document.body.append(viewport, menu);
    document.elementFromPoint = () => menu;
    const picks: (HTMLElement | null)[] = [];
    viewport.addEventListener('pointerdown', (event) =>
      picks.push(findPickSurfaceAtClientPoint([viewport], (surface) => surface, event.clientX, event.clientY)),
    );
    vrPointerDispatch(viewport, 'pointerdown', 400, 300, 0);
    viewport.dispatchEvent(new MouseEvent('pointerdown', { clientX: 400, clientY: 300 }));
    expect(picks).toEqual([viewport, null]);
    viewport.remove();
    menu.remove();
  });
});
