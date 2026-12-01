import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  VR_WORKBENCH_BUTTON_HEIGHT,
  VR_WORKBENCH_DEPTH,
  VR_WORKBENCH_TOOLS_PER_PAGE,
  VR_WORKBENCH_TOP_HEIGHT,
  VR_WORKBENCH_WIDTH,
  vrWorkbenchButtons,
  vrWorkbenchPageStep,
} from '@/vr/workbench/vr_workbench_layout.js';
import { VrWorkbenchPages } from '@/vr/workbench/vr_workbench_pages.js';
import { VrWorkbenchPoke, VR_WORKBENCH_POKE_DEPTH } from '@/vr/workbench/vr_workbench_poke.js';
import { vrTestTool } from './vr_workbench_test_tools.js';

describe('vrWorkbenchButtons', () => {
  it('lays every button on the bench top without overlaps', () => {
    const buttons = vrWorkbenchButtons();
    expect(buttons.filter((button) => button.role.kind === 'tool')).toHaveLength(VR_WORKBENCH_TOOLS_PER_PAGE);
    buttons.forEach((a, index) => {
      expect(Math.abs(a.x) + a.width / 2).toBeLessThanOrEqual(VR_WORKBENCH_WIDTH / 2);
      expect(Math.abs(a.z) + a.depth / 2).toBeLessThanOrEqual(VR_WORKBENCH_DEPTH / 2);
      buttons.slice(index + 1).forEach((b) => {
        const apart = Math.abs(a.x - b.x) >= (a.width + b.width) / 2 || Math.abs(a.z - b.z) >= (a.depth + b.depth) / 2;
        expect(apart).toBe(true);
      });
    });
  });

  it('wraps page steps both ways', () => {
    expect(vrWorkbenchPageStep(0, -1, 3)).toBe(2);
    expect(vrWorkbenchPageStep(2, 1, 3)).toBe(0);
  });
});

describe('VrWorkbenchPoke', () => {
  it('presses once per push and again only after the finger lifted', () => {
    const buttons = vrWorkbenchButtons();
    const top = VR_WORKBENCH_TOP_HEIGHT + VR_WORKBENCH_BUTTON_HEIGHT;
    const poke = new VrWorkbenchPoke(buttons, top);
    const first = buttons[0];
    const tip = new THREE.Vector3(first?.x, top + 0.02, first?.z);
    const step = (y: number): number => {
      poke.begin();
      const pressed = poke.tip(tip.setY(y), 0.008);
      poke.end();
      return pressed;
    };
    expect(step(top + 0.02)).toBe(-1);
    expect(step(top + 0.008 - VR_WORKBENCH_POKE_DEPTH - 0.001)).toBe(0);
    expect(poke.isHeld(0)).toBe(true);
    expect(step(top + 0.008 - 0.01)).toBe(-1);
    expect(step(top + 0.02)).toBe(-1);
    expect(poke.isHeld(0)).toBe(false);
    expect(step(top + 0.008 - VR_WORKBENCH_POKE_DEPTH - 0.001)).toBe(0);
  });

  it('ignores a fingertip reaching up from under the bench', () => {
    const buttons = vrWorkbenchButtons();
    const poke = new VrWorkbenchPoke(buttons, 1);
    poke.begin();
    expect(poke.tip(new THREE.Vector3(buttons[0]?.x, 0.9, buttons[0]?.z), 0.008)).toBe(-1);
  });
});

describe('VrWorkbenchPages', () => {
  it('pages through a category and scrolls the tabs', () => {
    const pages = new VrWorkbenchPages();
    const many = Array.from({ length: VR_WORKBENCH_TOOLS_PER_PAGE + 2 }, (_, index) =>
      vrTestTool('Add', `Item ${index}`),
    );
    const categories = ['Edit', 'Face', 'View', 'Light', 'Toys', 'Laser'];
    pages.catalogSet([...many, ...categories.map((category) => vrTestTool(category, 'One'))]);
    expect(pages.getCategory()).toBe('Add');
    expect(pages.describe()).toBe('Add · Page 1 / 2');
    pages.pageStep(1);
    expect(pages.toolAt(0)?.label).toBe(`Item ${VR_WORKBENCH_TOOLS_PER_PAGE}`);
    expect(pages.toolAt(2)).toBeNull();
    pages.tabPick(1);
    expect(pages.getCategory()).toBe('Edit');
    expect(pages.describe()).toBe('Edit · Page 1 / 1');
    expect(pages.tabAt(0)).toBe('Add');
    pages.tabsStep(1);
    pages.tabsStep(1);
    pages.tabsStep(1);
    expect(pages.tabAt(0)).toBe('Face');
    expect(pages.tabAt(4)).toBe('Laser');
    pages.catalogSet([vrTestTool('Other', 'Only')]);
    expect(pages.getCategory()).toBe('Other');
    expect(pages.tabAt(0)).toBe('Other');
  });
});
