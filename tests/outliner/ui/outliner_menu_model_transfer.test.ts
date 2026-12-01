import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  OUTLINER_MENU_MODEL_TRANSFER_LABEL,
  outlinerMenuModelTransferItems,
} from '@/outliner/ui/outliner_menu_model_transfer.js';
import type { MenuContextItem } from '@/ui/menu/menu_context.js';
import { fixtureModelTransferScene } from '../commands/fixture_model_transfer.js';

/**
 * Returns the labels of the rows inside the submenu, or null without one.
 *
 * @param items Built items.
 * @returns Child labels.
 */
function childLabels(items: readonly MenuContextItem[]): string[] | null {
  const submenu = items[0];
  if (submenu?.kind !== 'submenu') return null;
  expect(submenu.label).toBe(OUTLINER_MENU_MODEL_TRANSFER_LABEL);
  return submenu.children.map((child) => (child.kind === 'separator' ? '' : child.label));
}

describe('outliner Move To Model submenu', () => {
  it('lists every other solid for solid content and moves into the chosen root', () => {
    const scene = fixtureModelTransferScene();
    const move = vi.fn<(root: THREE.Object3D) => void>();
    const items = outlinerMenuModelTransferItems(scene.world, [scene.mover.mesh!, scene.group], move);
    expect(childLabels(items)).toEqual([scene.target.root.name, scene.bystander.root.name]);
    const first = items[0];
    if (first?.kind !== 'submenu') throw new Error('no submenu');
    const row = first.children[0];
    if (row === undefined || row.kind === 'separator' || row.kind === 'heading' || row.kind === 'submenu') {
      throw new Error('no row');
    }
    row.callback();
    expect(move).toHaveBeenCalledWith(scene.target.root);
  });

  it('offers every solid when the selection spans two solids', () => {
    const scene = fixtureModelTransferScene();
    const targetBrush = scene.target.getBrushes()[0]!.mesh!;
    const items = outlinerMenuModelTransferItems(scene.world, [scene.mover.mesh!, targetBrush], () => undefined);
    expect(childLabels(items)).toEqual([scene.source.root.name, scene.target.root.name, scene.bystander.root.name]);
  });

  it('offers nothing for solid roots, world objects or a world without other solids', () => {
    const scene = fixtureModelTransferScene();
    const crate = new THREE.Mesh(new THREE.BoxGeometry());
    scene.world.add(crate);
    expect(outlinerMenuModelTransferItems(scene.world, [scene.target.root], () => undefined)).toEqual([]);
    expect(outlinerMenuModelTransferItems(scene.world, [crate], () => undefined)).toEqual([]);
    scene.target.root.removeFromParent();
    scene.bystander.root.removeFromParent();
    expect(outlinerMenuModelTransferItems(scene.world, [scene.mover.mesh!], () => undefined)).toEqual([]);
  });
});
