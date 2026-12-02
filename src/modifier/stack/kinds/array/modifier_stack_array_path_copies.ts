import * as THREE from 'three';
import { PATH_ASSET_DEFAULT, pathAssetDecode, pathAssetEncode, type PathAsset } from '@/path/model/path_asset.js';
import { pathAssetScriptPath } from '@/path/model/path_asset_script.js';
import { pathReferenceRead } from '@/path/model/path_reference.js';
import type { ModifierStackContext } from '@/modifier/stack/evaluate/modifier_stack_context.js';
import { modifierStackScenePathsLinkReported } from '@/modifier/stack/kinds/generator/path/modifier_stack_scene_paths.js';
import { MODIFIER_STACK_PATH_INPUT } from '@/modifier/stack/kinds/generator/path/modifier_stack_path_object.js';
import { MODIFIER_STACK_SOLID_SCRIPT_INPUTS_KEY } from '@/modifier/stack/kinds/generator/solid_script/modifier_stack_solid_script_keys.js';
import { modifierStackPathRecord } from '@/modifier/stack/widgets/modifier_stack_path_record.js';
import { solidScriptArrayAlong, solidScriptArrayMatrices } from '@/solid_script/language/solid_script_array.js';
import { solidScriptPathAssetFromStored } from '@/solid_script/language/solid_script_input_path.js';

/** Where the copies of a Path Array go, or why only the original stays. */
export interface ModifierStackArrayPathCopies {
  /** Move of each copy after the original, in the frame of the array. */
  moves: THREE.Matrix4[];
  /** Why the path lays out no copies, or empty. */
  error: string;
}

/** What a Path Array lays its copies out by. */
export interface ModifierStackArrayPathRequest {
  /** Normalized parameters. */
  parameters: Record<string, unknown>;
  /** Matrix from the frame of the array to the world. */
  frame: THREE.Matrix4;
  /** Box of what the array repeats, in its frame. */
  bounds: THREE.Box3;
  /** Copies wanted, the original included. */
  count: number;
}

/**
 * Returns the path text a Path Array stores: its own path, or a reference to a
 * Path object of the scene.
 *
 * @param parameters Step parameters.
 * @returns Stored text, or empty when none is stored.
 */
export function modifierStackArrayPathText(parameters: Record<string, unknown>): string {
  const inputs = parameters[MODIFIER_STACK_SOLID_SCRIPT_INPUTS_KEY] as Record<string, unknown> | undefined;
  const text = inputs?.[MODIFIER_STACK_PATH_INPUT];
  return typeof text === 'string' ? text : '';
}

/**
 * Returns stored path text that reads as a path or a reference, or the first of
 * the candidates that does, or the default path.
 *
 * @param candidates Texts in order of preference.
 * @returns Path text.
 */
export function modifierStackArrayPathTextValid(candidates: readonly unknown[]): string {
  const valid = candidates.find(
    (text): text is string =>
      typeof text === 'string' && (pathReferenceRead(text) !== null || pathAssetDecode(text) !== null),
  );
  return valid ?? pathAssetEncode(PATH_ASSET_DEFAULT);
}

/**
 * Lays out the copies of a Path Array along its path, as it lies around the
 * centre of what it repeats, the way Array Along Path lays them out in a
 * script; keeps its own path for editing in the scene.
 *
 * @param request What the copies are laid out by.
 * @param context Evaluation context.
 * @returns Moves of the copies, or why there are none.
 */
export function modifierStackArrayPathCopies(
  request: ModifierStackArrayPathRequest,
  context: ModifierStackContext,
): ModifierStackArrayPathCopies {
  const centre = request.bounds.isEmpty() ? new THREE.Vector3() : request.bounds.getCenter(new THREE.Vector3());
  const toCentre = new THREE.Matrix4().makeTranslation(centre.x, centre.y, centre.z);
  const origin = request.frame.clone().multiply(toCentre);
  const stored = modifierStackArrayPathText(request.parameters);
  const linked = modifierStackScenePathsLinkReported(context, { [MODIFIER_STACK_PATH_INPUT]: stored }, origin);
  const asset = solidScriptPathAssetFromStored(linked[MODIFIER_STACK_PATH_INPUT] ?? '') ?? PATH_ASSET_DEFAULT;
  if (pathReferenceRead(stored) === null)
    modifierStackPathRecord(
      context.volume,
      context.step.id,
      { name: MODIFIER_STACK_PATH_INPUT, label: 'Path' },
      asset,
      origin,
    );
  return modifierStackArrayPathCentred(request, asset, toCentre);
}

/**
 * Lays out the copies around the centre of what is repeated and moves them back
 * to placement coordinates.
 *
 * @param request What the copies are laid out by.
 * @param asset Path around that centre.
 * @param toCentre Move from placement coordinates to that centre.
 * @returns Moves of the copies, or why there are none.
 */
function modifierStackArrayPathCentred(
  request: ModifierStackArrayPathRequest,
  asset: PathAsset,
  toCentre: THREE.Matrix4,
): ModifierStackArrayPathCopies {
  try {
    const scripted = modifierStackArrayPathScripted(request, asset);
    const fromCentre = toCentre.clone().invert();
    return { moves: scripted.map((move) => toCentre.clone().multiply(move).multiply(fromCentre)), error: '' };
  } catch (problem) {
    return { moves: [], error: problem instanceof Error ? problem.message : String(problem) };
  }
}

/**
 * Lays out the copies along a path in the coordinates around the centre of what
 * is repeated.
 *
 * @param request What the copies are laid out by.
 * @param asset Path around that centre.
 * @returns Move of each copy after the original.
 */
function modifierStackArrayPathScripted(request: ModifierStackArrayPathRequest, asset: PathAsset): THREE.Matrix4[] {
  return solidScriptArrayMatrices({
    count: request.count,
    shape: 'Along Path',
    offset: new THREE.Vector3(),
    axis: new THREE.Vector3(0, 1, 0),
    center: new THREE.Vector3(),
    angle: 0,
    ...solidScriptArrayAlong(pathAssetScriptPath(asset)),
    align: request.parameters['align'] === true,
  });
}
