import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { layoutGeneratorEditHostCreate } from '@/layout/setup/layout_generator_edit_host.js';
import { ManagerSelection } from '@/selection/object/manager_selection.js';
import { PolicyEditorOverlay } from '@/tools/overlay/policy_editor_overlay.js';
import { CommandStack } from '@/commands/command_stack.js';
import { SolidModel } from '@/solid/model/solid_model.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import { markAsSolidCsgGroup } from '@/solid/model/solid_group.js';
import { modifierStackCompile } from '@/modifier/stack/evaluate/modifier_stack_compile.js';
import { modifierStackEntryCreate } from '@/modifier/stack/modifier_stack_settings.js';
import { modifierStackOwnerDecode, modifierStackOwnerEncode } from '@/modifier/stack/owner/modifier_stack_owner.js';
import { modifierStackParametersStackRead } from '@/modifier/stack/modifier_stack_parameters_commit.js';
import { MODIFIER_STACK_ARRAY_PATH_KIND } from '@/modifier/stack/kinds/array/modifier_stack_kind_array_path.js';
import { pathAssetPointMove } from '@/path/model/path_asset_edit.js';
import { GridSnap } from '@/transform/snap/grid_snap.js';
import { ReplicaCollaborationScene } from '@/collaboration/sync/replica_collaboration_scene.js';
import { TrackerCollaboration } from '@/collaboration/sync/tracker_collaboration_commit.js';

/**
 * Builds a solid whose CSG group holds two brushes and carries a Path Array.
 *
 * @param world Scene the solid goes in.
 * @returns Group and its brush meshes.
 */
function groupOf(world: THREE.Group) {
  const model = new SolidModel('Group path');
  world.add(model.root);
  const group = new THREE.Group();
  group.name = 'Fence';
  markAsSolidCsgGroup(group, SolidOperation.Additive);
  model.root.add(group);
  const meshes = [0, 1].map((index) => {
    const mesh = model.addBoxBrush(1, SolidOperation.Additive).mesh as THREE.Mesh;
    mesh.position.set(index * 2, 0, 0);
    group.add(mesh);
    return mesh;
  });
  model.syncBrushOrderFromScene();
  modifierStackOwnerDecode(group, { modifiers: [modifierStackEntryCreate(MODIFIER_STACK_ARRAY_PATH_KIND, [])] });
  world.updateMatrixWorld(true);
  modifierStackCompile(model.getBrushes(), model.root);
  return { group, meshes };
}

/**
 * Builds the group and an Edit host over a selection.
 *
 * @param world Scene the solid goes in.
 * @returns Host, group, brush meshes, selection and undo history.
 */
function setup(world = new THREE.Group()) {
  const selectionManager = new ManagerSelection();
  const commandStack = new CommandStack(16);
  const gridSnap = new GridSnap(true, 0.25);
  const host = layoutGeneratorEditHostCreate({
    selectionManager,
    editorOverlayPolicy: new PolicyEditorOverlay(),
    getInteractiveViewports: () => [],
    pickStack: () => [],
    commandStack,
    gridSnap,
    getUserSnapEnabled: () => gridSnap.isEnabled(),
    getTransformInteractionBridge: () => null,
    setRailEditing: () => undefined,
  });
  return { host, ...groupOf(world), selectionManager, commandStack };
}

/**
 * Returns the stored Path text of the group's Path Array.
 *
 * @param group Group.
 * @returns Stored text.
 */
function pathText(group: THREE.Object3D): unknown {
  const inputs = modifierStackParametersStackRead(group)?.modifiers[0]?.parameters['inputs'];
  return (inputs as Record<string, unknown> | undefined)?.['Path'];
}

describe('Edit on a group that carries a path modifier', () => {
  it('offers Edit for a selected group, as the inspector shows it, and not for a plain brush in it', () => {
    const { host, group, meshes, selectionManager } = setup();
    selectionManager.setSelection(meshes, [group]);
    expect(host.selectedEditable()).toBe(group);
    expect(host.paths().map((record) => record.name)).toEqual(['Path']);
    selectionManager.setSelection([meshes[0]!]);
    expect(host.selectedEditable()).toBeNull();
  });

  it('enters and leaves editing, and undoes and redoes a path edit', () => {
    const { host, group, meshes, selectionManager, commandStack } = setup();
    selectionManager.setSelection(meshes, [group]);
    host.setEditing(true);
    const before = pathText(group);
    const [record] = host.paths();
    if (!record) throw new Error('no path');
    host.pathWrite(record, pathAssetPointMove(record.path, 1, [0, 0, -6]));
    host.changeEnd();
    const edited = pathText(group);
    expect(edited).not.toEqual(before);
    commandStack.undo();
    expect(pathText(group)).toEqual(before);
    commandStack.redo();
    expect(pathText(group)).toEqual(edited);
    host.setEditing(false);
    expect(host.selectedEditable()).toBe(group);
  });

  it('shares a path edit of the group with a joiner', () => {
    const owner = new ReplicaCollaborationScene(new THREE.Group());
    owner.locks.selfSet(1);
    owner.baselineInitialize();
    const joiner = new ReplicaCollaborationScene(new THREE.Group());
    joiner.locks.selfSet(2);
    joiner.snapshotApply(JSON.parse(JSON.stringify(owner.snapshotStates())));
    const tracker = new TrackerCollaboration(owner, 1 << 22);
    const { host, group, meshes, selectionManager } = setup(owner.world);
    const read = (): unknown => {
      joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
      joiner.applier.invalidate();
      const copy = joiner.applier.nodes().get(group.uuid)?.object;
      if (!copy) throw new Error('the joiner has no group');
      return modifierStackOwnerEncode(copy);
    };
    expect(read()).toEqual(modifierStackOwnerEncode(group));
    selectionManager.setSelection(meshes, [group]);
    const [record] = host.paths();
    if (!record) throw new Error('no path');
    host.pathWrite(record, pathAssetPointMove(record.path, 1, [3, 0, -6]));
    host.changeEnd();
    expect(read()).toEqual(modifierStackOwnerEncode(group));
  });
});
