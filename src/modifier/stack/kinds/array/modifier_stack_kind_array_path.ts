import * as THREE from 'three';
import type { ModifierStackField, ModifierStackUnit } from '@/modifier/stack/modifier_stack_types.js';
import type { ModifierStackContext } from '@/modifier/stack/evaluate/modifier_stack_context.js';
import { modifierStackFieldsNormalize } from '@/modifier/stack/modifier_stack_fields.js';
import { modifierStackUnitsBounds } from '@/modifier/stack/evaluate/modifier_stack_frame.js';
import { pathReferenceRead } from '@/path/model/path_reference.js';
import { MODIFIER_STACK_PATH_INPUT } from '@/modifier/stack/kinds/generator/path/modifier_stack_path_object.js';
import { modifierStackPathWidget } from '@/modifier/stack/kinds/generator/path/modifier_stack_path_widget.js';
import { modifierStackScenePathsKey } from '@/modifier/stack/kinds/generator/path/modifier_stack_scene_paths.js';
import { MODIFIER_STACK_SOLID_SCRIPT_INPUTS_KEY } from '@/modifier/stack/kinds/generator/solid_script/modifier_stack_solid_script_keys.js';
import {
  MODIFIER_STACK_ARRAY_COUNT_FIELD,
  ModifierStackKindArray,
  type ModifierStackArrayPlacement,
  type ModifierStackArrayPlan,
} from './modifier_stack_kind_array.js';
import {
  modifierStackArrayPathCopies,
  modifierStackArrayPathText,
  modifierStackArrayPathTextValid,
} from './modifier_stack_array_path_copies.js';

/** Kind id of the Path Array modifier. */
export const MODIFIER_STACK_ARRAY_PATH_KIND = 'pathArray';

/** Key assistants write the path under, as text. */
const MODIFIER_STACK_ARRAY_PATH_TEXT_KEY = 'path';

/** Hover text of the path row. */
const MODIFIER_STACK_ARRAY_PATH_HINT =
  'The path the copies follow: a Path object of the scene picked by name, or a path of its own, drawn and edited in the scene with Edit.';

/** What the step says when its path lays out no copies. */
const MODIFIER_STACK_ARRAY_PATH_NO_LENGTH = 'The path has no length, so only the original stays.';

/** Placement of a Path Array, with where each copy goes. */
interface ModifierStackArrayPathPlacement extends ModifierStackArrayPlacement {
  /** Move of every object, the original first, in placement coordinates. */
  moves: readonly THREE.Matrix4[];
}

/** Evaluation plan of a Path Array, with where each copy goes. */
interface ModifierStackArrayPathPlan extends ModifierStackArrayPlan {
  /** Move of every object, the original first, in placement coordinates. */
  moves: readonly THREE.Matrix4[];
}

/** Repeats the input evenly along a path. */
export class ModifierStackKindArrayPath extends ModifierStackKindArray {
  readonly id = MODIFIER_STACK_ARRAY_PATH_KIND;
  readonly label = 'Path Array';
  readonly description = 'Repeats the input evenly along a path, from its start to its end.';
  protected readonly specificFields: readonly ModifierStackField[] = [
    {
      key: MODIFIER_STACK_ARRAY_PATH_TEXT_KEY,
      label: 'Path',
      type: 'widget',
      default: '',
      hint: MODIFIER_STACK_ARRAY_PATH_HINT,
      acceptsText: true,
      widget: (targetOf) =>
        modifierStackPathWidget(targetOf, {
          label: 'Path',
          hint: MODIFIER_STACK_ARRAY_PATH_HINT,
          textOf: modifierStackArrayPathText,
          follows: true,
        }),
    },
    {
      key: 'align',
      label: 'Align',
      type: 'boolean',
      default: false,
      hint: 'Turns each copy as the path turns, and rolls it by the twist of the path.',
    },
  ];

  /**
   * Returns the copy count only; the path sets where and which way copies go.
   *
   * @returns Shared fields.
   */
  protected override sharedFields(): ModifierStackField[] {
    return [MODIFIER_STACK_ARRAY_COUNT_FIELD];
  }

  /**
   * Keeps the stored path, or one an assistant wrote as text, or the default
   * path.
   *
   * @param input Stored or partial parameters.
   * @returns Normalized parameters.
   */
  protected override normalizeCurrent(input: Record<string, unknown>): Record<string, unknown> {
    const text = modifierStackArrayPathTextValid([
      input[MODIFIER_STACK_ARRAY_PATH_TEXT_KEY],
      modifierStackArrayPathText(input),
    ]);
    return {
      ...modifierStackFieldsNormalize(this.fields, input),
      [MODIFIER_STACK_SOLID_SCRIPT_INPUTS_KEY]: { [MODIFIER_STACK_PATH_INPUT]: text },
    };
  }

  /**
   * Has an edit mode while the path is its own.
   *
   * @param parameters Normalized parameters.
   * @returns True unless it follows a Path object.
   */
  override hasEditMode(parameters: Record<string, unknown>): boolean {
    return pathReferenceRead(modifierStackArrayPathText(parameters)) === null;
  }

  /**
   * Returns where the Path object it follows is and what it holds.
   *
   * @param volume Owning volume.
   * @param parameters Stored parameters.
   * @returns Key text, or empty for a path of its own.
   */
  override sceneReadsKey(volume: THREE.Object3D, parameters: Record<string, unknown>): string {
    return modifierStackScenePathsKey(volume, { [MODIFIER_STACK_PATH_INPUT]: modifierStackArrayPathText(parameters) });
  }

  /**
   * Collects the shared plan and lays the copies out along the path; a path
   * that lays out none keeps only the original and says why.
   *
   * @param units Working set.
   * @param context Evaluation context.
   * @returns Evaluation plan.
   */
  protected override planOf(
    units: readonly ModifierStackUnit[],
    context: ModifierStackContext,
  ): ModifierStackArrayPathPlan {
    const plan = super.planOf(units, context);
    const bounds = modifierStackUnitsBounds(units, plan.frame);
    const copies = modifierStackArrayPathCopies({ ...plan, bounds }, context);
    if (copies.error) context.report.error = MODIFIER_STACK_ARRAY_PATH_NO_LENGTH;
    return { ...plan, count: copies.error ? 1 : plan.count, moves: copies.moves };
  }

  /**
   * Returns the placement of a group, with where each copy goes.
   *
   * @param plan Evaluation plan.
   * @param group Units measured together.
   * @param salt Piece index, zero for the whole input.
   * @returns Placement.
   */
  protected override placementOf(
    plan: ModifierStackArrayPlan,
    group: readonly ModifierStackUnit[],
    salt = 0,
  ): ModifierStackArrayPathPlacement {
    const moves = 'moves' in plan ? (plan as ModifierStackArrayPathPlan).moves : [];
    return { ...super.placementOf(plan, group, salt), moves };
  }

  /**
   * Moves the original to the start of the path.
   *
   * @param placement Shared placement data.
   * @returns Placement-space operator, or null when the path lays out nothing.
   */
  protected override originalTransform(placement: ModifierStackArrayPlacement): THREE.Matrix4 | null {
    const moves = 'moves' in placement ? (placement as ModifierStackArrayPathPlacement).moves : [];
    return moves[0]?.clone() ?? null;
  }

  /**
   * Moves copy N to its spot along the path.
   *
   * @param index Copy index.
   * @param placement Shared placement data.
   * @returns Placement-space operator.
   */
  protected copyTransform(index: number, placement: ModifierStackArrayPlacement): THREE.Matrix4 {
    const moves = 'moves' in placement ? (placement as ModifierStackArrayPathPlacement).moves : [];
    return moves[index]?.clone() ?? new THREE.Matrix4();
  }
}
