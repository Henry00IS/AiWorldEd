import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ManagerSelection } from '@/selection/object/manager_selection.js';
import { PanelPropertiesGroup } from '@/ui/properties/panel_properties_group.js';
import { PanelProperties } from '@/ui/properties/panel_properties.js';

/**
 * Reads the X, Y and Z position fields of one Inspector.
 *
 * @param host Element holding one Inspector.
 * @returns Field values.
 */
function positionValues(host: HTMLElement): string[] {
  const panel = host.children[0] as HTMLElement;
  const inputs = panel.children[0]!.querySelectorAll('input');
  return Array.from(inputs)
    .slice(0, 3)
    .map((input) => input.value);
}

/**
 * Builds a mesh at a position.
 *
 * @param x X.
 * @param y Y.
 * @param z Z.
 * @returns Mesh.
 */
function meshAt(x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  mesh.position.set(x, y, z);
  return mesh;
}

describe('PanelPropertiesGroup', () => {
  let selection: ManagerSelection;
  let group: PanelPropertiesGroup;
  let hosts: HTMLElement[];

  beforeEach(() => {
    selection = new ManagerSelection();
    group = new PanelPropertiesGroup(selection);
    hosts = [0, 1].map(() => document.body.appendChild(document.createElement('div')));
  });

  afterEach(() => {
    group.dispose();
    selection.dispose();
    hosts.forEach((host) => host.remove());
  });

  it('shows the current selection in an Inspector opened after it was made', () => {
    selection.selectObject(meshAt(1, 2, 3));
    group.panelMount(hosts[0]!);
    expect(positionValues(hosts[0]!)).toEqual(['1.00', '2.00', '3.00']);
  });

  it('keeps two Inspectors in sync with selection changes', () => {
    hosts.forEach((host) => group.panelMount(host));
    selection.selectObject(meshAt(4, 5, 6));
    hosts.forEach((host) => expect(positionValues(host)).toEqual(['4.00', '5.00', '6.00']));
  });

  it('refreshes every Inspector after the bound object moves', () => {
    const mesh = meshAt(0, 0, 0);
    hosts.forEach((host) => group.panelMount(host));
    selection.selectObject(mesh);
    mesh.position.set(7, 8, 9);
    group.refreshBoundObject();
    hosts.forEach((host) => expect(positionValues(host)).toEqual(['7.00', '8.00', '9.00']));
  });

  it('stops updating a closed Inspector and keeps the other one', () => {
    const release = group.panelMount(hosts[0]!);
    group.panelMount(hosts[1]!);
    release();
    expect(hosts[0]!.children).toHaveLength(0);
    selection.selectObject(meshAt(1, 1, 1));
    expect(positionValues(hosts[1]!)).toEqual(['1.00', '1.00', '1.00']);
  });

  it('gives settings made earlier to Inspectors opened later', () => {
    const afterCommit = vi.fn();
    group.setAfterTransformCommit(afterCommit);
    const spy = vi.spyOn(PanelProperties.prototype, 'setAfterTransformCommit');
    group.panelCreate(hosts[0]!);
    expect(spy).toHaveBeenCalledWith(afterCommit);
    spy.mockRestore();
  });

  it('accepts broadcasts with no Inspector open', () => {
    expect(() => {
      group.refreshBoundObject();
      group.refreshThemeChrome();
    }).not.toThrow();
  });
});
