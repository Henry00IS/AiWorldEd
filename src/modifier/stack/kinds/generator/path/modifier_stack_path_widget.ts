import type { ModifierStackActionTarget, ModifierStackWidget } from '@/modifier/stack/modifier_stack_types.js';
import { modifierStackParametersCommit } from '@/modifier/stack/modifier_stack_parameters_commit.js';
import { pathInputRow } from '@/path/ui/path_input_row.js';
import { MODIFIER_STACK_SOLID_SCRIPT_INPUTS_KEY } from '@/modifier/stack/kinds/generator/solid_script/modifier_stack_solid_script_keys.js';
import { modifierStackScenePathNames } from './modifier_stack_scene_paths.js';
import { MODIFIER_STACK_PATH_INPUT } from './modifier_stack_path_object.js';

/** What the path row of a step shows. */
export interface ModifierStackPathWidgetOptions {
  /** Caption. */
  label: string;
  /** Row tooltip. */
  hint: string;
  /** Reads the stored path text of the step's parameters. */
  textOf: (parameters: Record<string, unknown>) => string;
  /** True offers a Follows choice that picks a Path object of the scene. */
  follows: boolean;
}

/**
 * Builds the inspector row of the path a step keeps in its Path input, as one
 * undo step per change.
 *
 * @param targetOf Builds what the row acts on.
 * @param options What the row shows.
 * @returns Inspector widget.
 */
export function modifierStackPathWidget(
  targetOf: (status: (text: string) => void) => ModifierStackActionTarget | null,
  options: ModifierStackPathWidgetOptions,
): ModifierStackWidget {
  const row = pathInputRow({
    name: MODIFIER_STACK_PATH_INPUT,
    label: options.label,
    hint: options.hint,
    commit: (text) =>
      modifierStackPathWidgetCommit(
        targetOf(() => undefined),
        text,
      ),
    placeOf: () => targetOf(() => undefined),
    ...(options.follows ? { scenePathsOf: (place) => modifierStackScenePathNames(place.volume) } : {}),
  });
  return { element: row.element, write: (parameters) => row.write(options.textOf(parameters)) };
}

/**
 * Stores new path text in the step's Path input.
 *
 * @param target What the row acts on, or null when it is gone.
 * @param text Path text.
 */
function modifierStackPathWidgetCommit(target: ModifierStackActionTarget | null, text: string): void {
  if (!target) return;
  const patch = { [MODIFIER_STACK_SOLID_SCRIPT_INPUTS_KEY]: { [MODIFIER_STACK_PATH_INPUT]: text } };
  modifierStackParametersCommit(target.volume, target.stepId, patch, target.commandStack);
  target.refresh?.();
}
