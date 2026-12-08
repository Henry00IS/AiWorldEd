import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { layoutGeneratorEditHostCreate } from '@/layout/setup/layout_generator_edit_host.js';
import { modifierGeneratorNodeCreate } from '@/modifier/stack/modifier_generator_node.js';
import { ManagerSelection } from '@/selection/object/manager_selection.js';
import { PolicyEditorOverlay } from '@/tools/overlay/policy_editor_overlay.js';
import { CommandStack } from '@/commands/command_stack.js';
import { SolidModel } from '@/solid/model/solid_model.js';
import { modifierStackCompile } from '@/modifier/stack/evaluate/modifier_stack_compile.js';
import { PATH_ASSET_DEFAULT, pathAssetDecode, type PathAsset } from '@/path/model/path_asset.js';
import { pathAssetClosedSet, pathAssetPointMove } from '@/path/model/path_asset_edit.js';
import { pathEditAdd, pathEditDelete, pathEditTwist } from '@/path/edit/path_edit_actions.js';
import { setObjectLocked } from '@/utils/object_lock.js';
import { GridSnap } from '@/transform/snap/grid_snap.js';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import { modifierStackParametersRead } from '@/modifier/stack/modifier_stack_parameters_commit.js';
import {
  solidScriptDocumentCreate,
  solidScriptDocumentEditModeWith,
} from '@/solid_script/document/solid_script_document.js';

/**
 * Creates a model with one Solid Script object that has a Path input and an
 * edit mode, and a host editing it.
 *
 * @returns Host, object, step id, selection and undo history.
 */
function setup() {
  const model = new SolidModel('Rail');
  const node = modifierGeneratorNodeCreate('solidScript');
  const settings = ModifierVolume.read(node);
  const step = settings.modifiers[0];
  if (!step) throw new Error('no step');
  const script = solidScriptDocumentCreate([{ command: 'input', values: { name: 'Rail', type: 'Path' } }]);
  step.parameters['script'] = solidScriptDocumentEditModeWith(script, true);
  ModifierVolume.write(node, settings);
  model.root.add(node);
  model.root.updateMatrixWorld(true);
  modifierStackCompile(model.getBrushes(), model.root);
  const selectionManager = new ManagerSelection();
  const commandStack = new CommandStack(64);
  const gridSnap = new GridSnap(true, 0.25);
  const pane = {
    getCamera: () => new THREE.PerspectiveCamera(),
    getContentElement: () => document.createElement('div'),
  };
  const host = layoutGeneratorEditHostCreate({
    selectionManager,
    editorOverlayPolicy: new PolicyEditorOverlay(),
    getInteractiveViewports: () => [pane],
    pickStack: () => [],
    commandStack,
    gridSnap,
    getUserSnapEnabled: () => gridSnap.isEnabled(),
    getTransformInteractionBridge: () => null,
    setRailEditing: () => undefined,
  });
  selectionManager.setSelection([node]);
  const stored = (): PathAsset | null => {
    const raw = (modifierStackParametersRead(node, step.id)?.['inputs'] as Record<string, string> | undefined)?.[
      'Rail'
    ];
    return raw ? pathAssetDecode(raw) : null;
  };
  const current = (): PathAsset => host.paths()[0]?.path ?? PATH_ASSET_DEFAULT;
  const write = (path: PathAsset): void => {
    const [rail] = host.paths();
    if (!rail) throw new Error('no path');
    host.pathWrite(rail, path);
    host.changeEnd();
  };
  return { host, node, commandStack, stored, current, write };
}

describe('layoutGeneratorEditHostCreate path undo', () => {
  it('undoes and redoes a mix of point moves, added points, closing and twist step by step', () => {
    const { commandStack, current, write } = setup();
    const states: PathAsset[] = [current()];
    const steps: Array<(p: PathAsset) => PathAsset> = [
      (p) => pathAssetPointMove(p, 1, [2, 0, 0]),
      (p) => pathEditAdd(p, { points: [], segments: [] })?.path ?? p,
      (p) => pathAssetPointMove(p, 2, [2, 0, 3]),
      (p) => pathAssetClosedSet(p, true),
      (p) => pathEditTwist(p, { points: [0, 1], segments: [] }, 90)?.path ?? p,
    ];
    for (const step of steps) {
      write(step(current()));
      states.push(current());
    }
    expect(states[5]?.closed).toBe(true);
    expect(states[5]?.tilts).toBeDefined();
    for (let i = steps.length - 1; i >= 0; i--) {
      commandStack.undo();
      expect(current()).toEqual(states[i]);
    }
    expect(commandStack.canUndo()).toBe(false);
    for (let i = 1; i <= steps.length; i++) {
      commandStack.redo();
      expect(current()).toEqual(states[i]);
    }
    expect(commandStack.canRedo()).toBe(false);
  });

  it('keeps the stored text equal to the shown path after every undo', () => {
    const { commandStack, current, stored, write } = setup();
    write(pathAssetPointMove(current(), 0, [1, 1, 1]));
    write(pathAssetPointMove(current(), 1, [4, 0, 0]));
    commandStack.undo();
    expect(stored()).toEqual(current());
    commandStack.undo();
    expect(current()).toEqual(PATH_ASSET_DEFAULT);
    commandStack.redo();
    expect(stored()?.points[0]).toEqual([1, 1, 1]);
  });

  it('refuses to delete below two points', () => {
    const { commandStack, current } = setup();
    expect(current().points).toHaveLength(2);
    expect(pathEditDelete(current(), { points: [0], segments: [] })).toBeNull();
    expect(pathEditDelete(current(), { points: [0, 1], segments: [] })).toBeNull();
    expect(commandStack.canUndo()).toBe(false);
  });

  it('opens a closed path back up and drops to two points through deleting', () => {
    const { current, write } = setup();
    write(pathEditAdd(current(), { points: [], segments: [] })?.path ?? current());
    write(pathAssetClosedSet(current(), true));
    expect(current().closed).toBe(true);
    const outcome = pathEditDelete(current(), { points: [0], segments: [] });
    expect(outcome?.path.points).toHaveLength(2);
    expect(outcome?.path.closed).toBe(false);
    write(outcome?.path ?? current());
    expect(current().closed).toBe(false);
  });

  it('keeps showing and writing the path after the generator is rebuilt', () => {
    const { host, node, commandStack, current, write } = setup();
    write(pathAssetPointMove(current(), 1, [5, 0, 0]));
    node.parent?.updateMatrixWorld(true);
    expect(host.paths()[0]?.path.points[1]).toEqual([5, 0, 0]);
    write(pathAssetPointMove(current(), 1, [6, 0, 0]));
    commandStack.undo();
    expect(current().points[1]).toEqual([5, 0, 0]);
  });

  it('keeps one undo step for a drag that is taken back after a kept one', () => {
    const { host, commandStack, current, write } = setup();
    write(pathAssetPointMove(current(), 1, [2, 0, 0]));
    const [rail] = host.paths();
    if (!rail) throw new Error('no path');
    host.pathWrite(rail, pathAssetPointMove(current(), 1, [9, 0, 0]));
    host.changeCancel();
    expect(current().points[1]).toEqual([2, 0, 0]);
    commandStack.undo();
    expect(commandStack.canUndo()).toBe(false);
    expect(current()).toEqual(PATH_ASSET_DEFAULT);
  });

  it('offers no path tools for a locked object or a locked parent', () => {
    const { host, node } = setup();
    expect(host.paths()).toHaveLength(1);
    setObjectLocked(node, true);
    expect(host.paths()).toHaveLength(0);
    expect(host.selectedEditable()).toBeNull();
    setObjectLocked(node, false);
    if (node.parent) setObjectLocked(node.parent, true);
    expect(host.paths()).toHaveLength(0);
  });

  it('reports no running change before the first write and after a refused one', () => {
    const { host, commandStack } = setup();
    expect(host.changing()).toBe(false);
    host.changeEnd();
    host.changeCancel();
    expect(host.changing()).toBe(false);
    expect(commandStack.canUndo()).toBe(false);
  });
});
