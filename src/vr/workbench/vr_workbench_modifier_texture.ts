import type { ModifierStackEntry, ModifierStackField } from '@/modifier/stack/modifier_stack_types.js';
import { vrWorkbenchThumbnails } from './vr_workbench_thumbnails.js';
import {
  VR_WORKBENCH_MODIFIERS,
  vrModifierTool,
  type VrModifierEdit,
  type VrModifierTexture,
  type VrWorkbenchModifierHost,
} from './vr_workbench_modifier_types.js';
import { vrWorkbenchToolId, type VrWorkbenchTool } from './vr_workbench_tool.js';

/**
 * Name shown for a texture setting left empty (the modifier keeps the main
 * texture).
 */
export const VR_MODIFIER_TEXTURE_DEFAULT = 'Default';

/**
 * Returns the texture after the current one: Default, then every library
 * texture in order, then Default again.
 *
 * @param textures Library.
 * @param current Current texture id ('' for Default).
 * @returns Next id.
 */
export function vrModifierTextureNext(textures: readonly VrModifierTexture[], current: string): string {
  const ids = ['', ...textures.map((texture) => texture.id)];
  return ids[(ids.indexOf(current) + 1) % ids.length] ?? '';
}

/**
 * Names a texture setting's value.
 *
 * @param textures Library.
 * @param id Texture id.
 * @returns Name, Default, or Missing for an id the library no longer has.
 */
export function vrModifierTextureName(textures: readonly VrModifierTexture[], id: string): string {
  if (!id) return VR_MODIFIER_TEXTURE_DEFAULT;
  return textures.find((texture) => texture.id === id)?.name ?? 'Missing';
}

/**
 * Reads a texture setting from the live stack (so a press right after another
 * steps from the latest value).
 *
 * @param host Host.
 * @param entry Modifier as drawn.
 * @param key Setting key.
 * @returns Texture id ('' for Default).
 */
function vrModifierTextureLive(host: VrWorkbenchModifierHost, entry: ModifierStackEntry, key: string): string {
  const live = host.modifierStack?.()?.modifiers.find((candidate) => candidate.id === entry.id) ?? entry;
  const value = live.parameters[key];
  return typeof value === 'string' ? value : '';
}

/**
 * Builds a texture setting's tile: it shows the texture's name and thumbnail,
 * and each press steps to the next library texture (one undo step).
 *
 * @param host Host.
 * @param edit Stack edit.
 * @param entry Modifier.
 * @param field Texture field.
 * @returns Tool.
 */
export function vrModifierTextureTool(
  host: VrWorkbenchModifierHost,
  edit: (edit: VrModifierEdit) => void,
  entry: ModifierStackEntry,
  field: ModifierStackField,
): VrWorkbenchTool {
  const textures = host.textures?.() ?? [];
  const value = vrModifierTextureLive(host, entry, field.key);
  const run = (): void => {
    const next = vrModifierTextureNext(textures, vrModifierTextureLive(host, entry, field.key));
    const shown = vrModifierTextureName(textures, next);
    edit({ kind: 'param', id: entry.id, key: field.key, value: next, label: field.label, shown });
  };
  const tool: VrWorkbenchTool = {
    ...vrModifierTool(`${field.label}: ${vrModifierTextureName(textures, value)}`, run),
    id: vrWorkbenchToolId(VR_WORKBENCH_MODIFIERS, `field:${entry.id}:${field.key}`),
    kind: 'toggle',
    isEnabled: () => textures.length > 0,
  };
  const url = textures.find((texture) => texture.id === value)?.previewUrl;
  if (url) tool.thumbnail = () => vrWorkbenchThumbnails.get(url);
  return tool;
}
