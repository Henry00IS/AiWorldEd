import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SolidModel } from '@/solid/model/solid_model.js';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import {
  MODIFIER_GENERATOR_NODE_KINDS,
  modifierGeneratorNodeCreate,
} from '@/modifier/stack/modifier_generator_node.js';
import { modifierStackCompile } from '@/modifier/stack/evaluate/modifier_stack_compile.js';
import {
  modifierStackParametersCommand,
  modifierStackParametersStackRead,
} from '@/modifier/stack/modifier_stack_parameters_commit.js';
import {
  modifierStackEditSteps,
  modifierStackEntryHasEditMode,
} from '@/modifier/stack/widgets/modifier_stack_sliders.js';
import { modifierStackInputPatch } from '@/modifier/stack/widgets/modifier_stack_sliders.js';
import { CommandStack } from '@/commands/command_stack.js';
import { CommandModifierStackSet } from '@/modifier/stack/command_modifier_stack_set.js';
import { ReplicaCollaborationScene } from '@/collaboration/sync/replica_collaboration_scene.js';
import { TrackerCollaboration } from '@/collaboration/sync/tracker_collaboration_commit.js';
import { MODIFIER_STACK_PATH_KIND } from '@/modifier/stack/kinds/generator/path/modifier_stack_path_object.js';
import {
  solidScriptDocumentCreate,
  solidScriptDocumentEditModeWith,
} from '@/solid_script/document/solid_script_document.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import { modifierStackOwnerDecode, modifierStackOwnerIs } from '@/modifier/stack/owner/modifier_stack_owner.js';
import { modifierVolumeTemplateEntries } from '@/modifier/stack/modifier_volume_templates.js';

/**
 * Works out the steps the way they were before they were kept: reading the
 * stack and filtering it.
 *
 * @param owner Stack owner.
 * @returns Steps with an edit mode.
 */
function reference(owner: THREE.Object3D) {
  const stack = modifierStackParametersStackRead(owner);
  return stack?.enabled === false ? [] : (stack?.modifiers.filter(modifierStackEntryHasEditMode) ?? []);
}

/**
 * Builds a Solid Script generator in a solid, with or without an edit mode.
 *
 * @param editMode Has Edit Mode.
 * @returns Node.
 */
function scriptNode(editMode: boolean): THREE.Mesh {
  const model = new SolidModel('Steps');
  const node = modifierGeneratorNodeCreate('solidScript');
  const settings = ModifierVolume.read(node);
  const step = settings.modifiers[0]!;
  const script = solidScriptDocumentCreate([{ command: 'input', values: { name: 'Rail', type: 'Path' } }]);
  step.parameters['script'] = solidScriptDocumentEditModeWith(script, editMode);
  ModifierVolume.write(node, settings);
  model.root.add(node);
  model.root.updateMatrixWorld(true);
  modifierStackCompile(model.getBrushes(), model.root);
  return node;
}

afterEach(() => vi.restoreAllMocks());

describe('modifierStackEditSteps', () => {
  it('gives exactly what reading and filtering the stack gives, for every built-in generator, asked again and again', () => {
    for (const kind of MODIFIER_GENERATOR_NODE_KINDS) {
      const node = modifierGeneratorNodeCreate(kind);
      const expected = JSON.stringify(reference(node));
      for (let times = 0; times < 3; times++) expect(JSON.stringify(modifierStackEditSteps(node)), kind).toBe(expected);
    }
  });

  it('gives the same for a disabled stack, a disabled step and an object without a stack', () => {
    const node = modifierGeneratorNodeCreate('stairs');
    expect(modifierStackEditSteps(node).length).toBeGreaterThan(0);
    const off = ModifierVolume.read(node);
    ModifierVolume.write(node, { ...off, enabled: false });
    expect(modifierStackEditSteps(node)).toEqual([]);
    ModifierVolume.write(node, { ...off, modifiers: off.modifiers.map((step) => ({ ...step, enabled: false })) });
    expect(modifierStackEditSteps(node)).toEqual([]);
    expect(modifierStackEditSteps(new THREE.Object3D())).toEqual([]);
    expect(modifierStackEditSteps(new THREE.Mesh())).toEqual([]);
  });

  it('reads the stack once while it stays, and hands out copies of the list', () => {
    const node = modifierGeneratorNodeCreate('stairs');
    const read = vi.spyOn(ModifierVolume, 'read');
    const first = modifierStackEditSteps(node);
    const second = modifierStackEditSteps(node);
    modifierStackEditSteps(node);
    expect(read).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    first.pop();
    expect(modifierStackEditSteps(node)).toEqual(second);
  });

  it('follows every edit, written by the Inspector, a handle or a command', () => {
    const node = scriptNode(false);
    expect(modifierStackEditSteps(node)).toEqual([]);
    const edit = ModifierVolume.read(node);
    edit.modifiers[0]!.parameters['script'] = solidScriptDocumentEditModeWith(
      solidScriptDocumentCreate([{ command: 'input', values: { name: 'Rail', type: 'Path' } }]),
      true,
    );
    ModifierVolume.write(node, edit);
    expect(modifierStackEditSteps(node)).toHaveLength(1);
    const step = modifierStackEditSteps(node)[0]!;
    const patch = modifierStackInputPatch(node, step.id, 'Rail', 'text');
    modifierStackParametersCommand(node, step.id, patch!)?.execute();
    expect(modifierStackEditSteps(node)).toEqual(reference(node));
    expect(JSON.stringify(modifierStackEditSteps(node)[0]?.parameters['inputs'])).toContain('text');
  });

  it('follows undo and redo, one step at a time', () => {
    const node = scriptNode(true);
    const commands = new CommandStack(16);
    const seen: string[] = [];
    const inputs = () => JSON.stringify(modifierStackEditSteps(node)[0]?.parameters['inputs']);
    seen.push(inputs());
    for (const text of ['a', 'b', 'c']) {
      const before = ModifierVolume.read(node);
      const step = before.modifiers[0]!;
      const after = ModifierVolume.read(node);
      after.modifiers[0]!.parameters['inputs'] = { Rail: text };
      new CommandModifierStackSet(node, before, after).execute();
      commands.push(new CommandModifierStackSet(node, before, after));
      expect(step.id).toBe(modifierStackEditSteps(node)[0]?.id);
      seen.push(inputs());
    }
    expect(new Set(seen).size).toBe(4);
    for (let i = 2; i >= 0; i--) {
      commands.undo();
      expect(inputs()).toBe(seen[i]);
      expect(modifierStackEditSteps(node)).toEqual(reference(node));
    }
    for (let i = 1; i <= 3; i++) {
      commands.redo();
      expect(inputs()).toBe(seen[i]);
    }
  });

  it('follows a change a remote member made', () => {
    const owner = new ReplicaCollaborationScene(new THREE.Group());
    owner.locks.selfSet(1);
    owner.baselineInitialize();
    const joiner = new ReplicaCollaborationScene(new THREE.Group());
    joiner.locks.selfSet(2);
    joiner.snapshotApply(JSON.parse(JSON.stringify(owner.snapshotStates())));
    const tracker = new TrackerCollaboration(owner, 1 << 22);
    const node = modifierGeneratorNodeCreate(MODIFIER_STACK_PATH_KIND);
    owner.world.add(node);
    const send = () => joiner.remoteApply(JSON.parse(JSON.stringify(tracker.commit().ops)));
    send();
    const theirs = () => {
      joiner.applier.invalidate();
      return joiner.applier.nodes().get(node.uuid)!.object;
    };
    const before = JSON.stringify(modifierStackEditSteps(theirs()));
    expect(before).toBe(JSON.stringify(reference(theirs())));
    const step = ModifierVolume.read(node).modifiers[0]!;
    modifierStackParametersCommand(
      node,
      step.id,
      modifierStackInputPatch(node, step.id, 'Path', '{"points":[[0,0,0],[9,0,0]]}')!,
    )?.execute();
    send();
    const after = JSON.stringify(modifierStackEditSteps(theirs()));
    expect(after).not.toBe(before);
    expect(after).toBe(JSON.stringify(reference(theirs())));
    expect(after).toContain('9');
  });

  it('follows a generator being rebuilt, copied or replaced', () => {
    const node = scriptNode(true);
    const model = node.parent!;
    const first = JSON.stringify(modifierStackEditSteps(node));
    modifierStackCompile(new SolidModel('Again').getBrushes(), model);
    expect(JSON.stringify(modifierStackEditSteps(node))).toBe(first);
    const copy = node.clone();
    ModifierVolume.write(copy, { ...ModifierVolume.read(node), enabled: false });
    expect(modifierStackEditSteps(copy)).toEqual([]);
    expect(JSON.stringify(modifierStackEditSteps(node))).toBe(first);
    const replacement = modifierGeneratorNodeCreate('stairs');
    expect(JSON.stringify(modifierStackEditSteps(replacement))).toBe(JSON.stringify(reference(replacement)));
    expect(JSON.stringify(modifierStackEditSteps(replacement))).not.toBe(first);
  });

  it('follows the stack a brush owns being given, changed and cleared, as reading it does', () => {
    const model = new SolidModel('Owner');
    const mesh = model.addBoxBrush(1, SolidOperation.Additive).mesh as THREE.Mesh;
    expect(modifierStackEditSteps(mesh)).toEqual(reference(mesh));
    modifierStackOwnerDecode(mesh, { modifiers: modifierVolumeTemplateEntries(['bevel']) });
    const read = vi.spyOn(ModifierVolume, 'read');
    expect(modifierStackEditSteps(mesh)).toEqual(reference(mesh));
    expect(modifierStackOwnerIs(mesh)).toBe(true);
    read.mockClear();
    modifierStackEditSteps(mesh);
    modifierStackEditSteps(mesh);
    expect(read).toHaveBeenCalledTimes(0);
    modifierStackOwnerDecode(mesh, { modifiers: modifierVolumeTemplateEntries(['mirror']) });
    expect(modifierStackEditSteps(mesh)).toEqual(reference(mesh));
    modifierStackOwnerDecode(mesh, undefined);
    expect(modifierStackOwnerIs(mesh)).toBe(false);
    expect(modifierStackEditSteps(mesh)).toEqual([]);
  });
});
