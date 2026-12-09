import { ModifierStackKind } from '@/modifier/stack/kinds/modifier_stack_kind.js';
import type { ModifierStackField, ModifierStackUnit } from '@/modifier/stack/modifier_stack_types.js';
import type { ModifierStackContext } from '@/modifier/stack/evaluate/modifier_stack_context.js';
import { modifierStackPathRecord } from '@/modifier/stack/widgets/modifier_stack_path_record.js';
import { pathAssetDecode, pathAssetEncode } from '@/path/model/path_asset.js';
import { pathFieldSummary } from '@/path/ui/path_field.js';
import { MODIFIER_STACK_SOLID_SCRIPT_INPUTS_KEY } from '@/modifier/stack/kinds/generator/solid_script/modifier_stack_solid_script_keys.js';
import { modifierStackPathLineSync } from './modifier_stack_path_line.js';
import { modifierStackPathWidget } from './modifier_stack_path_widget.js';
import {
  MODIFIER_STACK_PATH_INPUT,
  MODIFIER_STACK_PATH_KIND,
  modifierStackPathObjectAsset,
  modifierStackPathObjectFrame,
  modifierStackPathObjectText,
} from './modifier_stack_path_object.js';

/** Hover text of the path row. */
const MODIFIER_STACK_PATH_HINT =
  'The path, drawn and edited in the scene with Edit; scripts follow it by this object’s name. As text, like an .aipath file: {"points": [[x, y, z], ...], "segments": [{"kind": "Straight"}, ...], "closed": false}, in metres from the object’s centre';

/** Key assistants write a Path object's path under, as text. */
const MODIFIER_STACK_PATH_TEXT_KEY = 'path';

/**
 * A Path object: a path of points and stretches that lives in the scene on its
 * own, saved, undone and shared like any other object. It builds nothing; a
 * script's Path input follows it by name.
 */
export class ModifierStackKindPath extends ModifierStackKind {
  readonly id = MODIFIER_STACK_PATH_KIND;
  readonly label = 'Path';
  readonly category = 'generate' as const;
  readonly description = 'A path in the scene that scripts can follow by name. Click Edit to draw and shape it.';
  readonly fields: readonly ModifierStackField[] = [
    {
      key: MODIFIER_STACK_PATH_TEXT_KEY,
      label: 'Path',
      type: 'widget',
      default: '',
      hint: MODIFIER_STACK_PATH_HINT,
      widget: (targetOf) =>
        modifierStackPathWidget(targetOf, {
          label: 'Path',
          hint: MODIFIER_STACK_PATH_HINT,
          textOf: (parameters) => pathAssetEncode(modifierStackPathObjectAsset(parameters)),
          follows: false,
        }),
      acceptsText: true,
    },
  ];

  /**
   * Keeps the stored path, or one an assistant wrote as text, or the default
   * path.
   *
   * @param input Stored or partial parameters.
   * @returns Normalized parameters.
   */
  protected override normalizeCurrent(input: Record<string, unknown>): Record<string, unknown> {
    const text = input[MODIFIER_STACK_PATH_TEXT_KEY];
    const written = typeof text === 'string' ? pathAssetDecode(text) : null;
    const path = modifierStackPathObjectText(written ?? modifierStackPathObjectAsset(input));
    return { [MODIFIER_STACK_SOLID_SCRIPT_INPUTS_KEY]: { [MODIFIER_STACK_PATH_INPUT]: path } };
  }

  /**
   * Always edits its path in the scene.
   *
   * @returns True.
   */
  override hasEditMode(): boolean {
    return true;
  }

  /**
   * Returns the point count and length shown in the header.
   *
   * @param parameters Normalized parameters.
   * @returns Summary text.
   */
  override summary(parameters: Record<string, unknown>): string {
    return pathFieldSummary(modifierStackPathObjectAsset(parameters));
  }

  /**
   * Draws the path and keeps it for editing in the scene; builds nothing.
   *
   * @param units Previous output.
   * @param context Evaluation context.
   * @returns The previous output.
   */
  apply(units: readonly ModifierStackUnit[], context: ModifierStackContext): ModifierStackUnit[] {
    const path = modifierStackPathObjectAsset(context.step.parameters);
    const frame = modifierStackPathObjectFrame(context.volume);
    const input = { name: MODIFIER_STACK_PATH_INPUT, label: context.volume.name || this.label };
    modifierStackPathRecord(context.volume, context.step.id, input, path, frame);
    modifierStackPathLineSync(context.volume, path, frame);
    return [...units];
  }
}
