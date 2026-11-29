import * as THREE from 'three';
import type { ModifierStackField, ModifierStackUnit } from '@/modifier/stack/modifier_stack_types.js';
import type { ModifierStackCategory, ModifierStackPoseFollow } from '@/modifier/stack/kinds/modifier_stack_kind.js';
import type { ModifierStackContext } from '@/modifier/stack/evaluate/modifier_stack_context.js';
import { modifierStackFrame, modifierStackModelTransform } from '@/modifier/stack/evaluate/modifier_stack_frame.js';
import { modifierStackReshapeTransform } from '@/modifier/stack/evaluate/modifier_stack_reshape.js';
import { modifierStackSolidScriptClipUnits } from './modifier_stack_solid_script_clip.js';
import { modifierStackUnitCopy } from '@/modifier/stack/evaluate/modifier_stack_unit_copy.js';
import {
  solidScriptDocumentCreate,
  solidScriptDocumentNormalize,
  solidScriptDocumentUseProblem,
  solidScriptDocumentUsesWith,
} from '@/solid_script/document/solid_script_document.js';
import { SOLID_SCRIPT_EXAMPLE_PEDESTAL } from '@/solid_script/examples/solid_script_examples_basics.js';
import { solidScriptBodyFacesMoved } from '@/solid_script/language/solid_script_body.js';
import { solidScriptBrushModeLabel } from '@/solid_script/language/solid_script_mode.js';
import type { SolidScriptUseFacts } from '@/solid_script/language/solid_script_system.js';
import { ModifierStackKindSolidScript, modifierStackSolidScriptFields } from './modifier_stack_kind_solid_script.js';
import {
  MODIFIER_STACK_SOLID_SCRIPT_KEY,
  MODIFIER_STACK_SOLID_SCRIPT_MODIFIER_KIND,
} from './modifier_stack_solid_script_keys.js';
import type { ModifierStackSolidScriptPassed } from './modifier_stack_solid_script_layout.js';
import {
  modifierStackSolidScriptPassedGroups,
  modifierStackSolidScriptPassedModeUnits,
} from './modifier_stack_solid_script_passed_mode.js';
import { modifierStackSolidScriptHostMode } from './modifier_stack_solid_script_host_mode.js';
import { modifierStackSolidScriptReceivedFaces } from './modifier_stack_solid_script_received_faces.js';
import { modifierStackSolidScriptReceivedWrite } from './modifier_stack_solid_script_received.js';

/**
 * Modifier that runs a SolidScript on the brushes it receives, from the brush,
 * mesh or group it is added to. Like a generator, only what the script outputs
 * comes out, placed around their centre: Input Objects passes the received
 * brushes on. The script reads them as Input.Objects, Input.Size and the other
 * Input values, Script.Usage is Modifier, and Script.Mode is the host's mode in
 * the scene.
 */
export class ModifierStackKindSolidScriptModifier extends ModifierStackKindSolidScript {
  override readonly id: string = MODIFIER_STACK_SOLID_SCRIPT_MODIFIER_KIND;
  override readonly label: string = 'Solid Script';
  override readonly category: ModifierStackCategory = 'script';
  override readonly description: string =
    'Runs a Solid Script on what it is added to: only what the script outputs comes out, and Input Objects passes the received solids on. The script must allow Modifier under Can Be Used As.';
  protected override readonly specificFields = modifierStackSolidScriptFields('modifier');

  /**
   * Returns the script fields, the texture and a visible Operation; the input
   * always passes on, so there is no Keep Input.
   *
   * @returns Field list.
   */
  override get fields(): readonly ModifierStackField[] {
    return super.fields
      .filter((field) => field.key !== 'keepInput')
      .map((field) =>
        field.key === 'operation'
          ? {
              ...field,
              hidden: false,
              hint: 'How the shapes the script builds join what it receives: added, cut out or kept where they overlap.',
            }
          : field,
      );
  }

  /**
   * Starts new modifiers with the Pedestal example, which works both ways.
   *
   * @returns Partial parameters.
   */
  override createParameters(): Record<string, unknown> {
    const document = solidScriptDocumentCreate(SOLID_SCRIPT_EXAMPLE_PEDESTAL, 'Pedestal');
    return {
      [MODIFIER_STACK_SOLID_SCRIPT_KEY]: solidScriptDocumentUsesWith(document, { generator: true, modifier: true }),
    };
  }

  /**
   * Returns that the received brushes always flow on.
   *
   * @returns True.
   */
  override passesAuthoredInput(): boolean {
    return true;
  }

  /**
   * Returns that a moved owner evaluates again, since the script reads what it
   * receives.
   *
   * @returns Null.
   */
  override volumePoseFollow(): ModifierStackPoseFollow | null {
    return null;
  }

  /**
   * Outputs what the script builds around the received brushes, which pass on
   * only through Input Objects, or says why the script may not be used here.
   *
   * @param units Previous output.
   * @param context Evaluation context.
   * @returns Units Input Objects passed on, then the script's.
   */
  override apply(units: readonly ModifierStackUnit[], context: ModifierStackContext): ModifierStackUnit[] {
    const parameters = context.step.parameters;
    if (this.useProblemReported(parameters, context)) return [...units];
    const received = modifierStackSolidScriptReceived(units, context);
    if (received.box.isEmpty()) {
      context.report.error = 'The modifier receives no solids to work on.';
      return [...units];
    }
    const centre = received.box.getCenter(new THREE.Vector3());
    const use = this.useFacts(parameters, context, received, centre);
    const size = received.box.getSize(new THREE.Vector3());
    modifierStackSolidScriptReceivedWrite(context.volume, context.step.id, {
      use,
      box: [size.x, size.y, size.z],
      origin: [centre.x, centre.y, centre.z],
    });
    const result = this.scriptResult(parameters, received.box, context, use);
    return [...this.passedUnits(units, result.passed, received.frame, centre, context), ...result.units];
  }

  /**
   * Reports why the script may not be used in a modifier, if it may not.
   *
   * @param parameters Step parameters.
   * @param context Evaluation context.
   * @returns True when a problem was reported.
   */
  private useProblemReported(
    parameters: ModifierStackContext['step']['parameters'],
    context: ModifierStackContext,
  ): boolean {
    const problem = solidScriptDocumentUseProblem(
      solidScriptDocumentNormalize(parameters[MODIFIER_STACK_SOLID_SCRIPT_KEY]),
      'modifier',
    );
    if (problem) context.report.error = problem;
    return Boolean(problem);
  }

  /**
   * Describes the received brushes to the script, centred on their box.
   *
   * @param parameters Step parameters.
   * @param context Evaluation context.
   * @param received Received brushes.
   * @param centre Centre of their box.
   * @returns Use facts.
   */
  private useFacts(
    parameters: ModifierStackContext['step']['parameters'],
    context: ModifierStackContext,
    received: ModifierStackSolidScriptReceived,
    centre: THREE.Vector3,
  ): SolidScriptUseFacts {
    const { brushes, models, corners, toFrame } = received;
    const centred = (point: THREE.Vector3) => [point.x - centre.x, point.y - centre.y, point.z - centre.z] as const;
    return {
      usage: 'Modifier',
      mode: modifierStackSolidScriptHostMode(context.volume),
      insertMode: solidScriptBrushModeLabel(this.pieceOperation(parameters)),
      solids: models.map((model, index) => ({
        corners: corners[index]!.map(centred),
        faces: solidScriptBodyFacesMoved(
          model.faces.map((face) => model.getFaceVertexIndices(face)),
          toFrame,
        ),
      })),
      modes: brushes.map((brush) => solidScriptBrushModeLabel(brush.operation)),
      faces: brushes.reduce((sum, brush) => sum + brush.brush.faces.length, 0),
      textures: modifierStackSolidScriptReceivedFaces(brushes, toFrame, centre),
    };
  }

  /**
   * Turns what Input Objects passed on into units: the first pass moves the
   * received units in place, like Shear; each later pass adds moved copies,
   * like an array.
   *
   * @param units Received units.
   * @param passed Passed brushes in run order; a pass starts again at brush 0.
   * @param frame Frame-to-world matrix.
   * @param context Evaluation context.
   * @returns Units.
   */
  private passedUnits(
    units: readonly ModifierStackUnit[],
    passed: readonly ModifierStackSolidScriptPassed[],
    frame: THREE.Matrix4,
    origin: THREE.Vector3,
    context: ModifierStackContext,
  ): ModifierStackUnit[] {
    const groups = modifierStackSolidScriptPassedGroups(passed);
    const passes = groups.map((group) => group[0]).filter((entry) => entry !== undefined);
    const kept = modifierStackSolidScriptClipUnits(units, passes, frame, origin, context);
    const copies = context.budget.takeCopies(
      kept.reduce((sum, unit) => sum + unit.brushes.length, 0),
      passes.length,
    );
    if (copies < passes.length) context.report.error = `Solid budget reached: ${passes.length} passes wanted.`;
    // Without a pass the received brushes are gone; the stack keeps authored ones unless told.
    if (Math.min(copies, passes.length) === 0)
      for (const unit of units) for (const brush of unit.brushes) context.records.hiddenAdd(brush.id);
    const inverse = frame.clone().invert();
    return passes.slice(0, copies).flatMap((pass, index) => {
      const world = frame.clone().multiply(pass.matrix).multiply(inverse);
      const model = modifierStackModelTransform(world, context.solidRoot);
      const placed = modifierStackSolidScriptPassedPlaced(kept, pass, model, index, context);
      return modifierStackSolidScriptPassedModeUnits(placed, groups[index] ?? []);
    });
  }
}

/**
 * Places one Input Objects pass: the first pass moves the received units, and
 * each later pass adds moved copies.
 *
 * @param kept Clipped received units.
 * @param pass First received brush of the pass, for its move and textures.
 * @param model Model-space move of the pass.
 * @param index Pass index, zero for the first pass.
 * @param context Evaluation context.
 * @returns Placed units, still with their arriving Modes.
 */
function modifierStackSolidScriptPassedPlaced(
  kept: readonly ModifierStackUnit[],
  pass: ModifierStackSolidScriptPassed,
  model: THREE.Matrix4,
  index: number,
  context: ModifierStackContext,
): ModifierStackUnit[] {
  if (index > 0) {
    const policy = {
      uv: pass.textures,
      readable: pass.readable !== false,
      shiftU: pass.shiftU ?? 0,
      shiftV: pass.shiftV ?? 0,
    };
    return kept.map((unit) => modifierStackUnitCopy(unit, model, index, policy, context));
  }
  if (pass.matrix.equals(new THREE.Matrix4())) return [...kept];
  return kept.map((unit) => ({
    ...unit,
    brushes: unit.brushes.map((brush) => modifierStackReshapeTransform(brush, model, pass.textures)),
    reshaped: unit.authored || unit.reshaped,
  }));
}

/** Brushes a Solid Script modifier receives, in the frame of its volume. */
interface ModifierStackSolidScriptReceived {
  frame: THREE.Matrix4;
  toFrame: THREE.Matrix4;
  brushes: ModifierStackUnit['brushes'][number][];
  models: ReturnType<ModifierStackUnit['brushes'][number]['getModelSpaceBrush']>[];
  corners: THREE.Vector3[][];
  box: THREE.Box3;
}

/**
 * Reads the brushes a Solid Script modifier receives into the frame of its
 * volume, with the box around their corners.
 *
 * @param units Previous output.
 * @param context Evaluation context.
 * @returns Received brushes.
 */
function modifierStackSolidScriptReceived(
  units: readonly ModifierStackUnit[],
  context: ModifierStackContext,
): ModifierStackSolidScriptReceived {
  const frame = modifierStackFrame(context.volume, 'volume');
  const toFrame = frame.clone().invert().multiply(context.solidRoot.matrixWorld);
  const brushes = units.flatMap((unit) => unit.brushes);
  const models = brushes.map((brush) => brush.getModelSpaceBrush());
  const corners = models.map((model) => model.vertices.map((vertex) => vertex.clone().applyMatrix4(toFrame)));
  return { frame, toFrame, brushes, models, corners, box: new THREE.Box3().setFromPoints(corners.flat()) };
}
