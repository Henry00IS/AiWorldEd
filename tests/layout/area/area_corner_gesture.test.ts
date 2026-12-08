import { describe, expect, it } from 'vitest';
import {
  AreaCornerGesture,
  resolveCornerJoinIds,
  type AreaCornerGestureResult,
} from '@/layout/area/area_corner_gesture.js';
import { ControllerAreaLayout } from '@/layout/area/controller_area_layout.js';
import { createAreaLeafNode, createAreaSplitNode } from '@/layout/area/area_tree_node.js';
import { createAreaLeafPayload } from '@/layout/area/area_editor_type.js';
import { ViewportKind } from '@/viewports/core/viewport_kind.js';
import { AreaPanelKind } from '@/layout/area/area_pane_kind.js';

describe('resolveCornerJoinIds', () => {
  it('keeps the drag source and closes the neighbor under the pointer', () => {
    const join = resolveCornerJoinIds('front', 'perspective');
    expect(join.survivorId).toBe('front');
    expect(join.removeId).toBe('perspective');
  });

  it('does not invert when dragging the other direction', () => {
    const join = resolveCornerJoinIds('perspective', 'front');
    expect(join.survivorId).toBe('perspective');
    expect(join.removeId).toBe('front');
  });
});

function createCornerTestLayer(): {
  layer: HTMLElement;
  controller: ControllerAreaLayout;
  gesture: AreaCornerGesture;
  results: AreaCornerGestureResult[];
} {
  const layer = document.createElement('div');
  layer.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      right: 1000,
      bottom: 500,
      width: 1000,
      height: 500,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
  document.body.appendChild(layer);
  const root = createAreaSplitNode(
    'horizontal',
    0.5,
    createAreaLeafNode(createAreaLeafPayload('view-pane', ViewportKind.PERSPECTIVE)),
    createAreaLeafNode(createAreaLeafPayload('outliner-pane', AreaPanelKind.OUTLINER)),
  );
  const controller = new ControllerAreaLayout(layer, root);
  controller.apply();
  const results: AreaCornerGestureResult[] = [];
  const gesture = new AreaCornerGesture(layer, controller, {
    onGestureComplete: (result) => results.push(result),
  });
  gesture.rebuild(controller.getPlacements());
  return { layer, controller, gesture, results };
}

function dragCorner(
  layer: HTMLElement,
  grip: Element,
  startX: number,
  startY: number,
  moveX: number,
  moveY: number,
): {
  highlightDisplayDuringDrag: string;
  lineDisplayDuringDrag: string;
} {
  grip.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: startX, clientY: startY }));
  window.dispatchEvent(new PointerEvent('pointermove', { clientX: moveX, clientY: moveY }));
  const highlight = layer.querySelector('.editor-area-corner-preview-highlight') as HTMLElement;
  const line = layer.querySelector('.editor-area-split-preview-line') as HTMLElement;
  const highlightDisplayDuringDrag = highlight.style.display;
  const lineDisplayDuringDrag = line.style.display;
  window.dispatchEvent(new PointerEvent('pointerup', { clientX: moveX, clientY: moveY }));
  return { highlightDisplayDuringDrag, lineDisplayDuringDrag };
}

describe('AreaCornerGesture detach preview alignment', () => {
  it('does not show a detach highlight when dragging a panel pane corner outside the layer', () => {
    const { layer, gesture, results } = createCornerTestLayer();
    try {
      const grips = layer.querySelectorAll('.editor-area-corner-grip');
      // Placements: [0..3] = view-pane, [4..7] = outliner-pane; [5] = top-right of outliner-pane
      const outlinerTopRight = grips[5]!;
      const preview = dragCorner(layer, outlinerTopRight, 990, 10, 990, -50);
      expect(preview.highlightDisplayDuringDrag).toBe('none');
      expect(preview.lineDisplayDuringDrag).toBe('none');
      expect(results).toEqual([{ type: 'none' }]);
    } finally {
      gesture.dispose();
      layer.remove();
    }
  });

  it('still shows detach preview and emits detach when dragging a 3D viewport corner outside the layer', () => {
    const { layer, gesture, results } = createCornerTestLayer();
    try {
      const grips = layer.querySelectorAll('.editor-area-corner-grip');
      const viewTopLeft = grips[0]!;
      const preview = dragCorner(layer, viewTopLeft, 10, 10, 10, -50);
      expect(preview.highlightDisplayDuringDrag).toBe('block');
      expect(results).toEqual([{ type: 'detach', areaId: 'view-pane', viewportKind: ViewportKind.PERSPECTIVE }]);
    } finally {
      gesture.dispose();
      layer.remove();
    }
  });

  it('still supports split and join gestures on panel panes inside the layer', () => {
    const { layer, gesture, results } = createCornerTestLayer();
    try {
      const grips = layer.querySelectorAll('.editor-area-corner-grip');
      const outlinerTopRight = grips[5]!;
      const splitPreview = dragCorner(layer, outlinerTopRight, 990, 10, 750, 10);
      expect(splitPreview.lineDisplayDuringDrag).toBe('block');
      expect(results[0]).toMatchObject({ type: 'split', areaId: 'outliner-pane', direction: 'horizontal' });

      const outlinerTopLeft = grips[4]!;
      const joinPreview = dragCorner(layer, outlinerTopLeft, 510, 10, 250, 10);
      expect(joinPreview.highlightDisplayDuringDrag).toBe('block');
      expect(results[1]).toEqual({ type: 'join', survivorId: 'outliner-pane', removeId: 'view-pane' });
    } finally {
      gesture.dispose();
      layer.remove();
    }
  });
});
