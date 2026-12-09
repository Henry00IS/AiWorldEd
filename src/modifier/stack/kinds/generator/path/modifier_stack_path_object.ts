import * as THREE from 'three';
import { pathAssetDecode, pathAssetEncode, PATH_ASSET_DEFAULT, type PathAsset } from '@/path/model/path_asset.js';
import { modifierStackFrame, modifierStackVolumeBox } from '@/modifier/stack/evaluate/modifier_stack_frame.js';
import { ModifierVolume } from '@/modifier/stack/modifier_volume.js';
import { MODIFIER_STACK_SOLID_SCRIPT_INPUTS_KEY } from '@/modifier/stack/kinds/generator/solid_script/modifier_stack_solid_script_keys.js';

/** Kind id of a Path object. */
export const MODIFIER_STACK_PATH_KIND = 'path';

/** Name of the input a Path object stores its path in. */
export const MODIFIER_STACK_PATH_INPUT = 'Path';

/**
 * Returns whether an object is a Path object.
 *
 * @param object Object.
 * @returns True for a Path object.
 */
export function modifierStackIsPathObject(object: THREE.Object3D): boolean {
  return (
    ModifierVolume.isGenerator(object) && ModifierVolume.read(object).modifiers[0]?.kind === MODIFIER_STACK_PATH_KIND
  );
}

/**
 * Returns the path a Path object's step stores, or the default path.
 *
 * @param parameters Step parameters.
 * @returns Path in the object's own coordinates.
 */
export function modifierStackPathObjectAsset(parameters: Record<string, unknown>): PathAsset {
  const inputs = parameters[MODIFIER_STACK_SOLID_SCRIPT_INPUTS_KEY] as Record<string, unknown> | undefined;
  const text = inputs?.[MODIFIER_STACK_PATH_INPUT];
  return (typeof text === 'string' ? modifierStackPathDecoded(text) : null) ?? PATH_ASSET_DEFAULT;
}

/**
 * The last path text read and its path, so a large path read every frame is
 * read once.
 */
const MODIFIER_STACK_PATH_LAST: { text: string; path: PathAsset | null } = { text: '', path: null };

/** Texts of paths this module encoded, by path. */
const MODIFIER_STACK_PATH_TEXTS = new WeakMap<PathAsset, string>();

/**
 * Reads a stored path, remembering the last one read.
 *
 * @param text Stored text.
 * @returns Path, or null for text that is no path.
 */
function modifierStackPathDecoded(text: string): PathAsset | null {
  if (MODIFIER_STACK_PATH_LAST.path && MODIFIER_STACK_PATH_LAST.text === text) return MODIFIER_STACK_PATH_LAST.path;
  const path = pathAssetDecode(text);
  if (path) {
    MODIFIER_STACK_PATH_LAST.text = text;
    MODIFIER_STACK_PATH_LAST.path = path;
    MODIFIER_STACK_PATH_TEXTS.set(path, pathAssetEncode(path));
  }
  return path;
}

/**
 * Returns the stored text of a path, reusing the text of a path read before.
 *
 * @param path Path.
 * @returns Text.
 */
export function modifierStackPathObjectText(path: PathAsset): string {
  return MODIFIER_STACK_PATH_TEXTS.get(path) ?? pathAssetEncode(path);
}

/**
 * Returns the matrix from a Path object's own coordinates to the world: its
 * position and rotation, centred in its box like a script origin. Its scale
 * never stretches the path.
 *
 * @param node Path object.
 * @returns Matrix.
 */
export function modifierStackPathObjectFrame(node: THREE.Object3D): THREE.Matrix4 {
  const centre = modifierStackVolumeBox(node).getCenter(new THREE.Vector3());
  return modifierStackFrame(node, 'volume').multiply(new THREE.Matrix4().makeTranslation(centre.x, centre.y, centre.z));
}
