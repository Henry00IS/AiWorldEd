import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ManagerSelection } from '@/selection/object/manager_selection.js';
import { PanelOutlinerGroup } from '@/outliner/ui/panel_outliner_group.js';
import { PanelOutliner } from '@/outliner/ui/panel_outliner.js';
import { Theme } from '@/theme.js';
import { themeCssResolveDarkStyleValue } from '@/ui/theme/theme_ui_css_resolve.js';

/**
 * Finds the Outliner row showing a name.
 *
 * @param host Element holding one Outliner.
 * @param name Object name.
 * @returns Row element, or null when absent.
 */
function rowByName(host: HTMLElement, name: string): HTMLElement | null {
  for (const span of Array.from(host.querySelectorAll('span'))) {
    if (span.textContent === name) return span.closest('div');
  }
  return null;
}

/**
 * Tells whether a row shows as selected.
 *
 * @param host Element holding one Outliner.
 * @param name Object name.
 * @returns True when highlighted.
 */
function isHighlighted(host: HTMLElement, name: string): boolean {
  const row = rowByName(host, name);
  if (!row) throw new Error(`row ${name} missing`);
  return themeCssResolveDarkStyleValue('background', row.style.background) === Theme.outlinerSelectedColor;
}

/**
 * Builds a named mesh.
 *
 * @param name Mesh name.
 * @returns Mesh.
 */
function namedMesh(name: string): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  mesh.name = name;
  return mesh;
}

describe('PanelOutlinerGroup', () => {
  let selection: ManagerSelection;
  let root: THREE.Group;
  let group: PanelOutlinerGroup;
  let hosts: HTMLElement[];

  beforeEach(() => {
    selection = new ManagerSelection();
    root = new THREE.Group();
    group = new PanelOutlinerGroup(selection, root);
    hosts = [0, 1].map(() => document.body.appendChild(document.createElement('div')));
  });

  afterEach(() => {
    group.dispose();
    selection.dispose();
    hosts.forEach((host) => host.remove());
  });

  it('shows the scene in a newly opened Outliner without a refresh call', () => {
    root.add(namedMesh('Early'));
    group.panelMount(hosts[0]!);
    expect(rowByName(hosts[0]!, 'Early')).not.toBeNull();
  });

  it('shows the current selection in an Outliner opened after it was made', () => {
    const mesh = namedMesh('Picked');
    root.add(mesh);
    selection.selectObject(mesh);
    group.panelMount(hosts[0]!);
    expect(isHighlighted(hosts[0]!, 'Picked')).toBe(true);
  });

  it('keeps two Outliners in sync with selection changes', () => {
    const meshA = namedMesh('A');
    const meshB = namedMesh('B');
    root.add(meshA, meshB);
    hosts.forEach((host) => group.panelMount(host));
    selection.selectObject(meshA);
    hosts.forEach((host) => expect(isHighlighted(host, 'A')).toBe(true));
    selection.selectObject(meshB);
    hosts.forEach((host) => {
      expect(isHighlighted(host, 'A')).toBe(false);
      expect(isHighlighted(host, 'B')).toBe(true);
    });
  });

  it('highlights a row clicked in one Outliner in the other one too', () => {
    const mesh = namedMesh('Clicked');
    root.add(mesh);
    hosts.forEach((host) => group.panelMount(host));
    rowByName(hosts[0]!, 'Clicked')!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(selection.isObjectSelected(mesh)).toBe(true);
    expect(isHighlighted(hosts[1]!, 'Clicked')).toBe(true);
  });

  it('refreshes every Outliner after the scene changes', () => {
    hosts.forEach((host) => group.panelMount(host));
    root.add(namedMesh('Late'));
    group.refresh();
    hosts.forEach((host) => expect(rowByName(host, 'Late')).not.toBeNull());
  });

  it('stops updating a closed Outliner and removes its rows', () => {
    const mesh = namedMesh('Gone');
    root.add(mesh);
    const release = group.panelMount(hosts[0]!);
    group.panelMount(hosts[1]!);
    release();
    expect(rowByName(hosts[0]!, 'Gone')).toBeNull();
    expect(() => selection.selectObject(mesh)).not.toThrow();
    expect(isHighlighted(hosts[1]!, 'Gone')).toBe(true);
    expect(group.getPanels()).toHaveLength(1);
  });

  it('gives settings made earlier to Outliners opened later', () => {
    const rename = vi.fn();
    const visibility = vi.fn();
    group.setRenameCallback(rename);
    group.setVisibilityCallback(visibility);
    const renameSpy = vi.spyOn(PanelOutliner.prototype, 'setRenameCallback');
    const visibilitySpy = vi.spyOn(PanelOutliner.prototype, 'setVisibilityCallback');
    group.panelCreate(hosts[0]!);
    group.panelCreate(hosts[1]!);
    expect(renameSpy).toHaveBeenCalledTimes(2);
    expect(renameSpy).toHaveBeenCalledWith(rename);
    expect(visibilitySpy).toHaveBeenCalledWith(visibility);
    renameSpy.mockRestore();
    visibilitySpy.mockRestore();
  });

  it('runs a gated edit directly when no Outliner is open and no gate is set', () => {
    const apply = vi.fn();
    group.gated(namedMesh('X'), apply);
    expect(apply).toHaveBeenCalledOnce();
  });

  it('runs a gated edit through the edit gate when no Outliner is open', () => {
    const mesh = namedMesh('Gated');
    root.add(mesh);
    const apply = vi.fn();
    const gate = vi.fn((_obj: THREE.Object3D, select: () => boolean, run: () => void) => {
      expect(select()).toBe(true);
      run();
    });
    group.editGateSet(gate);
    group.gated(mesh, apply);
    expect(gate).toHaveBeenCalledOnce();
    expect(apply).toHaveBeenCalledOnce();
    expect(selection.getInspectorObjects()).toContain(mesh);
  });

  it('uses the open Outliner for gated edits when there is one', () => {
    const mesh = namedMesh('Open');
    root.add(mesh);
    const panel = group.panelCreate(hosts[0]!);
    const spy = vi.spyOn(panel, 'gated');
    const apply = vi.fn();
    group.gated(mesh, apply);
    expect(spy).toHaveBeenCalledWith(mesh, apply);
  });

  it('groups the inspected objects when no Outliner is open', () => {
    const mesh = namedMesh('Grouped');
    root.add(mesh);
    selection.selectObject(mesh);
    expect(group.getObjectsForGrouping()).toEqual(selection.getInspectorObjects());
  });

  it('accepts broadcasts with no Outliner open', () => {
    const mesh = namedMesh('Nobody');
    root.add(mesh);
    expect(() => {
      group.refresh();
      group.revealObject(mesh);
      group.refreshThemeChrome();
      group.copyExpandStateFromSource(root, root.clone());
    }).not.toThrow();
  });
});
