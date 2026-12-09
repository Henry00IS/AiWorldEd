import * as THREE from 'three';
import { SolidModel } from '@/solid/model/solid_model.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import type { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';
import { modifierStackCompile } from '@/modifier/stack/evaluate/modifier_stack_compile.js';
import { modifierStackStatusRead } from '@/modifier/stack/evaluate/modifier_stack_status.js';
import { modifierStackOwnerDecode } from '@/modifier/stack/owner/modifier_stack_owner.js';
import { modifierStackEntryCreate } from '@/modifier/stack/modifier_stack_settings.js';
import {
  solidScriptDocumentCreate,
  solidScriptDocumentUsesWith,
} from '@/solid_script/document/solid_script_document.js';
import { SOLID_SCRIPT_EXAMPLES } from '@/solid_script/examples/solid_script_examples.js';
import { MODIFIER_STACK_SOLID_SCRIPT_MODIFIER_KIND } from '@/modifier/stack/kinds/generator/solid_script/modifier_stack_solid_script_keys.js';

/** A stretched, moved box brush in a solid model, ready for a stack. */
export interface ModifierPortScene {
  /** Scene root. */
  world: THREE.Group;
  /** Solid model holding the brush. */
  model: SolidModel;
  /** Mesh of the brush, which owns the stack. */
  source: THREE.Mesh;
}

/** What one compile of a port scene gave. */
export interface ModifierPortCompiled {
  /** Output brushes. */
  brushes: SolidBrushInstance[];
  /** Error of the first step, or empty. */
  error: string;
  /** Output count of the first step. */
  outputs: number | undefined;
  /** Mesh of the brush that owns the stack. */
  source: THREE.Mesh;
}

/**
 * Builds a stretched, moved box brush in a solid model whose stack holds one
 * modifier.
 *
 * @param kind Modifier kind.
 * @param parameters Its parameters.
 * @returns Scene.
 */
export function modifierPortScene(kind: string, parameters: Record<string, unknown>): ModifierPortScene {
  const world = new THREE.Group();
  const model = new SolidModel('Modifier port test');
  world.add(model.root);
  const brush = model.addBoxBrush(1, SolidOperation.Additive);
  brush.scale.set(2, 1, 0.5);
  brush.position.set(1, 0.5, -2);
  const source = brush.mesh as THREE.Mesh;
  source.position.copy(brush.position);
  source.scale.copy(brush.scale);
  const entry = modifierStackEntryCreate(kind, []);
  Object.assign(entry.parameters, parameters);
  modifierStackOwnerDecode(source, { modifiers: [entry] });
  return { world, model, source };
}

/**
 * Compiles a port scene.
 *
 * @param scene Scene.
 * @returns Output brushes and the step error.
 */
export function modifierPortCompile(scene: ModifierPortScene): ModifierPortCompiled {
  scene.world.updateMatrixWorld(true);
  const result = modifierStackCompile(scene.model.getBrushes(), scene.model.root);
  const step = modifierStackStatusRead(scene.source)?.steps?.[0];
  return { brushes: result.instances, error: step?.error ?? '', outputs: step?.outputs, source: scene.source };
}

/**
 * Rounds the numbers of a value for comparison.
 *
 * @param value Value.
 * @returns Rounded JSON.
 */
export function modifierPortRounded(value: unknown): string {
  return JSON.stringify(value, (_, item: unknown) =>
    typeof item === 'number' ? Math.round(item * 1e4) / 1e4 + 0 : item,
  );
}

/**
 * Corners and face textures of each brush, sorted, in model space.
 *
 * @param brushes Brushes.
 * @returns Keys.
 */
export function modifierPortBrushKeys(brushes: readonly SolidBrushInstance[]): string[] {
  return brushes
    .map((brush) => {
      const corners = brush
        .getModelSpaceBrush()
        .vertices.map((vertex) => modifierPortRounded(vertex.toArray()))
        .sort();
      const faces = brush.brush.faces.map((_, index) => modifierPortRounded(brush.getFaceSurface(index))).sort();
      return `${corners.join(' ')} | ${faces.join(' ')}`;
    })
    .sort();
}

/**
 * Returns the parameters of a Solid Script modifier running a modifier's port.
 *
 * @param id Modifier kind and example id.
 * @param inputs Input values of the port.
 * @returns Parameters.
 */
export function modifierPortScriptParameters(id: string, inputs: Record<string, string>): Record<string, unknown> {
  const example = SOLID_SCRIPT_EXAMPLES.find((entry) => entry.id === id);
  if (!example?.uses) throw new Error(`no modifier example ${id}`);
  const script = solidScriptDocumentUsesWith(solidScriptDocumentCreate(example.lines, example.name), example.uses);
  return { script, inputs };
}

/**
 * Runs a built-in modifier and its SolidScript port with the same settings,
 * each in a scene of its own that a callback can add to first.
 *
 * @param id Modifier kind and example id.
 * @param test Parameters of the built-in and inputs of the port.
 * @param test.parameters Parameters of the built-in.
 * @param test.inputs Inputs of the port.
 * @param decorate Adds to each scene before it compiles.
 * @returns Both outputs.
 */
export function modifierPortBoth(
  id: string,
  test: { parameters: Record<string, unknown>; inputs: Record<string, string> },
  decorate: (scene: ModifierPortScene) => void = () => undefined,
): { port: ModifierPortCompiled; builtIn: ModifierPortCompiled } {
  const portScene = modifierPortScene(
    MODIFIER_STACK_SOLID_SCRIPT_MODIFIER_KIND,
    modifierPortScriptParameters(id, test.inputs),
  );
  const builtInScene = modifierPortScene(id, test.parameters);
  decorate(portScene);
  decorate(builtInScene);
  return { port: modifierPortCompile(portScene), builtIn: modifierPortCompile(builtInScene) };
}
