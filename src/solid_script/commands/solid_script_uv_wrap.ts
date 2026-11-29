import type { SolidScriptShapeSolid } from '@/solid_script/language/solid_script_shape.js';
import { generatorRevolveSurfaces, generatorRevolveUvLayout } from '@/generator/revolve/generator_revolve_surface.js';
import {
  textureUvProjectWrapMatrix,
  textureUvProjectWrapSpace,
  textureUvProjectWrapWhole,
  type TextureUvProjectWrapSpace,
} from '@/texture/uv_project/texture_uv_project_wrap.js';
import { solidScriptUvSpaceSurfaces, type SolidScriptUvSpaceLookup } from './solid_script_uv_space.js';

/** A round shape measured for wrapping, shared with the texture projectors. */
export type SolidScriptUvWrapSpace = TextureUvProjectWrapSpace;

/** Builds the matrix into a wrap space. See textureUvProjectWrapMatrix. */
export const solidScriptUvWrapMatrix = textureUvProjectWrapMatrix;

/** Measures solids stacked on one axis as one round shape. */
export const solidScriptUvWrapSpace = textureUvProjectWrapSpace;

/** Metres of one repeat that closes the seam around the widest ring. */
export const solidScriptUvWrapWhole = textureUvProjectWrapWhole;

/**
 * Maps the faces of one solid the way the built-in round generators wrap
 * theirs: whole repeats around, along the surface from the bottom ring up, and
 * flat ends centred on the axis.
 *
 * @param leaf Solid.
 * @param space Wrap space of the shape it belongs to.
 * @returns Mapping of a face, or null when it gets none.
 */
export function solidScriptUvWrapSurfaces(
  leaf: SolidScriptShapeSolid,
  space: SolidScriptUvWrapSpace,
): SolidScriptUvSpaceLookup {
  const layout = generatorRevolveUvLayout(space.stations, space.frame.sides, space.wrap, space.frame.aspect);
  return solidScriptUvSpaceSurfaces(leaf, space.matrix, (brush) =>
    generatorRevolveSurfaces(brush, space.frame, layout),
  );
}
