import * as THREE from 'three';
import {
  modifierStackSlidersPlaced,
  modifierStackSlidersRecord,
  type ModifierStackSliderLocal,
} from '@/modifier/stack/widgets/modifier_stack_slider_record.js';
import { SolidBrushInstance } from '@/solid/model/solid_brush_instance.js';
import type { SolidBrush } from '@/solid/brush/solid_brush.js';
import type { ModifierStackField, ModifierStackUnit } from '@/modifier/stack/modifier_stack_types.js';
import type { ModifierStackContext } from '@/modifier/stack/evaluate/modifier_stack_context.js';
import {
  ModifierStackKind,
  type ModifierStackCategory,
  type ModifierStackPoseFollow,
} from '@/modifier/stack/kinds/modifier_stack_kind.js';
import { modifierStackChoices } from '@/modifier/stack/modifier_stack_fields.js';
import { modifierStackFrame, modifierStackVolumeBox } from '@/modifier/stack/evaluate/modifier_stack_frame.js';
import { modifierStackDerivedMesh } from '@/modifier/stack/evaluate/modifier_stack_copy.js';
import type { FaceSurfaceDescription } from '@/texture/uv_matrix/face_surface_description.js';
import { SolidOperation } from '@/solid/types/solid_operation.js';
import { markAsSolidCsgGroup } from '@/solid/model/solid_group.js';
import {
  MODIFIER_STACK_GENERATOR_TEXTURE_FIELDS,
  modifierStackGeneratorTextureApply,
} from './modifier_stack_generator_texture.js';
import { modifierStackCapSurfaces, modifierStackCapTexturesApply } from './modifier_stack_generator_cap_textures.js';
import { MODIFIER_STACK_SHAPE_EPSILON } from './modifier_stack_generator_shapes.js';
import { modifierStackGeneratorSmoothTag } from './modifier_stack_generator_smooth.js';
import {
  modifierStackGeneratorUvFrameMeshPose,
  modifierStackGeneratorUvFramePlace,
  modifierStackGeneratorUvFrameRead,
} from './modifier_stack_generator_uv_frame.js';
import { modifierSmoothTagSet, type ModifierSmoothTag } from '@/modifier/smooth/modifier_smooth_shading.js';

/**
 * Face surfaces of one piece in frame coordinates; undefined keeps a face's
 * default.
 */
export type ModifierStackPieceSurfaces = readonly (FaceSurfaceDescription | undefined)[];

/** CSG operation of each stored Operation choice. */
export const MODIFIER_STACK_GENERATOR_OPERATIONS: Readonly<Record<string, SolidOperation>> = {
  add: SolidOperation.Additive,
  subtract: SolidOperation.Subtractive,
  intersect: SolidOperation.Intersecting,
};

/** Output fields shared by every generator kind. */
const MODIFIER_STACK_GENERATOR_OUTPUT_FIELDS: readonly ModifierStackField[] = [
  {
    key: 'operation',
    label: 'Operation',
    type: 'choice',
    default: 'add',
    choices: modifierStackChoices([
      ['add', 'Add'],
      ['subtract', 'Subtract'],
      ['intersect', 'Intersect'],
    ]),
    hint: 'Set with the solid Additive / Subtractive / Intersect buttons and the A key, like brushes.',
    hidden: true,
  },
  {
    key: 'keepInput',
    label: 'Keep Input',
    type: 'boolean',
    default: false,
    group: 'Output',
    hint: 'Also pass the incoming brushes to the modifiers below. Captured brushes always stay in the level.',
  },
];

/**
 * Base class of modifiers that build new convex brushes inside the volume box.
 * Units are built in the volume frame, so volume scale sizes the result without
 * distorting it.
 */
export abstract class ModifierStackKindGeneratorBase extends ModifierStackKind {
  readonly category: ModifierStackCategory = 'generate';
  /** Kind-specific fields shown before the shared ones. */
  protected abstract readonly specificFields: readonly ModifierStackField[];
  /** Shading fields shown after the texture, such as smooth shading. */
  protected readonly shadingFields: readonly ModifierStackField[] = [];

  /**
   * Returns kind-specific and shared fields.
   *
   * @returns Field list.
   */
  get fields(): readonly ModifierStackField[] {
    return [
      ...this.specificFields,
      ...MODIFIER_STACK_GENERATOR_TEXTURE_FIELDS,
      ...this.shadingFields,
      ...MODIFIER_STACK_GENERATOR_OUTPUT_FIELDS,
    ];
  }

  /**
   * Returns whether captured brushes keep flowing down the stack.
   *
   * @param parameters Normalized parameters.
   * @returns True when Keep input is on.
   */
  override passesAuthoredInput(parameters: Record<string, unknown>): boolean {
    return parameters['keepInput'] === true;
  }

  /**
   * Returns how the pieces follow a moved or turned volume. Pieces are built in
   * the volume frame, so their shape always follows; textures stay world
   * aligned by default.
   *
   * @param _parameters Normalized parameters.
   * @returns 'translate'.
   */
  override volumePoseFollow(_parameters: Record<string, unknown>): ModifierStackPoseFollow | null {
    return 'translate';
  }

  /**
   * Adds the generated pieces to the working set.
   *
   * @param units Previous output.
   * @param context Evaluation context.
   * @returns Generated units, after the input when Keep input is on.
   */
  apply(units: readonly ModifierStackUnit[], context: ModifierStackContext): ModifierStackUnit[] {
    const parameters = context.step.parameters;
    const kept = this.passesAuthoredInput(parameters) ? [...units] : [];
    if (!context.ownsGenerated) return kept;
    const box = modifierStackVolumeBox(context.volume);
    const size = box.getSize(new THREE.Vector3());
    if (box.isEmpty() || Math.min(size.x, size.y, size.z) < MODIFIER_STACK_SHAPE_EPSILON) {
      context.report.error = 'The volume is too thin to build in.';
      return kept;
    }
    return [...kept, ...this.generatedUnits(parameters, box, context)];
  }

  /**
   * Builds the generated units inside the volume box.
   *
   * @param parameters Normalized parameters.
   * @param box Volume box in frame coordinates.
   * @param context Evaluation context.
   * @returns Generated units in CSG order.
   */
  protected abstract generatedUnits(
    parameters: Record<string, unknown>,
    box: THREE.Box3,
    context: ModifierStackContext,
  ): ModifierStackUnit[];

  /**
   * Returns the CSG operation of the pieces, from the stored Operation that the
   * solid operation buttons set.
   *
   * @param parameters Normalized parameters.
   * @returns Operation.
   */
  protected pieceOperation(parameters: Record<string, unknown>): SolidOperation {
    return MODIFIER_STACK_GENERATOR_OPERATIONS[String(parameters['operation'])] ?? SolidOperation.Additive;
  }

  /**
   * Turns one frame-space piece into a derived brush unit.
   *
   * @param piece Convex piece in frame coordinates.
   * @param index Piece index, used in the derived id.
   * @param context Evaluation context.
   * @param look Parameters holding the texture slot, custom frame-space
   *   surfaces, cap faces with their own placement, per-face replacement
   *   textures, the CSG operation and the smoothing.
   * @returns Derived single-brush unit.
   */
  protected pieceUnit(
    piece: SolidBrush,
    index: number,
    context: ModifierStackContext,
    look: {
      parameters: Record<string, unknown>;
      surfaces: ModifierStackPieceSurfaces | null;
      caps: readonly boolean[] | null;
      textures: readonly (string | undefined)[] | null;
      operation: SolidOperation;
      smooth: ModifierSmoothTag | undefined;
    },
  ): ModifierStackUnit {
    const id = `${context.volume.uuid}#${context.step.id}:${index}`;
    const uvFrame = modifierStackGeneratorUvFrameRead(context.volume);
    const toLocal = context.solidRoot.matrixWorld
      .clone()
      .invert()
      .multiply(modifierStackFrame(context.volume, 'volume'));
    const toTextureSpace = uvFrame ? uvFrame.clone().multiply(toLocal) : toLocal;
    piece.transformVertices(toTextureSpace);
    const brush = new SolidBrushInstance(id, context.step.name, piece, look.operation);
    this.pieceSurfacesApply(brush, look.surfaces, toTextureSpace);
    modifierStackGeneratorTextureApply(brush, look.parameters, look.caps);
    modifierStackCapTexturesApply(brush, look.textures);
    if (uvFrame) modifierStackGeneratorUvFramePlace(brush, uvFrame);
    if (look.smooth) modifierSmoothTagSet(brush, look.smooth);
    brush.mesh = modifierStackDerivedMesh(id, null);
    if (uvFrame) modifierStackGeneratorUvFrameMeshPose(brush);
    context.staging.add(brush.mesh);
    brush.mesh.updateMatrixWorld(true);
    return { tree: brush.mesh, brushes: [brush], authored: false, origin: null };
  }

  /**
   * Stores custom surfaces on a piece, moving their UV matrices from frame to
   * brush-local coordinates.
   *
   * @param brush Piece brush in local coordinates.
   * @param surfaces Frame-space surfaces, or null.
   * @param toLocal Transform from frame to local coordinates.
   */
  private pieceSurfacesApply(
    brush: SolidBrushInstance,
    surfaces: ModifierStackPieceSurfaces | null,
    toLocal: THREE.Matrix4,
  ): void {
    if (!surfaces) return;
    const toFrame = toLocal.clone().invert();
    surfaces.forEach((surface, index) => {
      if (surface) brush.setFaceSurface(index, { ...surface, uv: surface.uv.multiplyMatrix4(toFrame) });
    });
  }
}

/**
 * Base class of generators that build a list of convex pieces, all with the
 * generator's operation.
 */
export abstract class ModifierStackKindGenerator extends ModifierStackKindGeneratorBase {
  /**
   * True when every face gets frame-space surfaces from pieceSurfaces, so
   * textures turn with the volume; false leaves faces world aligned.
   */
  protected readonly surfacesFollowVolume: boolean = false;

  /**
   * Builds the pieces for a box.
   *
   * @param parameters Normalized parameters.
   * @param box Volume box in frame coordinates.
   * @returns Convex pieces in frame coordinates.
   */
  protected abstract buildPieces(parameters: Record<string, unknown>, box: THREE.Box3): SolidBrush[];

  /**
   * Builds the bare pieces of a box from raw parameters, for previews such as
   * the shape picker icons. Textures and smoothing are left out.
   *
   * @param parameters Raw parameters; missing ones take their defaults.
   * @param box Box in frame coordinates.
   * @returns Convex pieces in frame coordinates.
   */
  previewPieces(parameters: Record<string, unknown>, box: THREE.Box3): SolidBrush[] {
    return this.buildPieces(this.normalizeParameters(parameters), box);
  }

  /**
   * Builds the pieces of a box from raw parameters with the face surfaces this
   * generator gives them, for script blocks that build the same shape with the
   * same texture mapping. Textures and their placement fields stay with what
   * holds the script.
   *
   * @param parameters Raw parameters; missing ones take their defaults.
   * @param box Box in frame coordinates.
   * @returns Convex pieces in frame coordinates, each with its frame-space
   *   surfaces; undefined keeps a face's default.
   */
  surfacedPieces(
    parameters: Record<string, unknown>,
    box: THREE.Box3,
  ): { piece: SolidBrush; surfaces: ModifierStackPieceSurfaces | null }[] {
    const normalized = this.normalizeParameters(parameters);
    // Some generators keep what pieceSurfaces reads from the build, so each
    // piece's surfaces are read right after the build.
    return this.buildPieces(normalized, box).map((piece) => {
      const caps = this.pieceCapFaces(piece, normalized);
      return {
        piece,
        surfaces: modifierStackCapSurfaces(this.pieceSurfaces(piece, normalized, box), caps, piece, box),
      };
    });
  }

  /**
   * Returns custom face surfaces of a piece, such as wrapped side textures. The
   * default keeps every face on its default mapping.
   *
   * @param _piece Piece in frame coordinates.
   * @param _parameters Normalized parameters.
   * @param _box Volume box in frame coordinates.
   * @returns Surfaces in frame coordinates, or null for defaults.
   */
  protected pieceSurfaces(
    _piece: SolidBrush,
    _parameters: Record<string, unknown>,
    _box: THREE.Box3,
  ): ModifierStackPieceSurfaces | null {
    return null;
  }

  /**
   * Returns textures that replace the main one on some faces of a piece, such
   * as separate top and bottom textures. The default changes no face.
   *
   * @param _piece Piece in frame coordinates.
   * @param _parameters Normalized parameters.
   * @returns Texture per face, undefined keeping the main texture; or null.
   */
  protected pieceFaceTextures(
    _piece: SolidBrush,
    _parameters: Record<string, unknown>,
  ): readonly (string | undefined)[] | null {
    return null;
  }

  /**
   * Returns which faces of a piece are caps with their own texture placement.
   * The default has none.
   *
   * @param _piece Piece in frame coordinates.
   * @param _parameters Normalized parameters.
   * @returns Cap flag per face, or null.
   */
  protected pieceCapFaces(_piece: SolidBrush, _parameters: Record<string, unknown>): readonly boolean[] | null {
    return null;
  }

  /**
   * Returns the smoothing class of each face of a piece. The default puts every
   * face in one class, so only the max angle decides.
   *
   * @param _piece Piece in frame coordinates.
   * @param _parameters Normalized parameters.
   * @param _box Volume box in frame coordinates.
   * @returns Class per face, or undefined.
   */
  protected pieceSmoothClasses(
    _piece: SolidBrush,
    _parameters: Record<string, unknown>,
    _box: THREE.Box3,
  ): readonly number[] | undefined {
    return undefined;
  }

  /**
   * Returns whether a subtractive generator also adds the same pieces back
   * right after cutting them, so the world gets the hole and the hole is filled
   * with loose pieces that later steps, such as Physics Shatter, can take
   * apart. The default never fills back.
   *
   * @param _parameters Normalized parameters.
   * @returns True to fill back.
   */
  protected fillsBack(_parameters: Record<string, unknown>): boolean {
    return false;
  }

  /**
   * Returns how the pieces follow a moved or turned volume. Pieces are built in
   * the volume frame, so their shape always follows; textures follow a turn
   * only when every face carries frame-space surfaces.
   *
   * @param _parameters Normalized parameters.
   * @returns 'rigid' with frame-space surfaces, else 'translate'.
   */
  override volumePoseFollow(_parameters: Record<string, unknown>): ModifierStackPoseFollow {
    return this.surfacesFollowVolume ? 'rigid' : 'translate';
  }

  /**
   * Builds the pieces and turns them into units: filled-back copies after a
   * subtractive cut, and one intersecting group for Intersect.
   *
   * @param parameters Normalized parameters.
   * @param box Volume box in frame coordinates.
   * @param context Evaluation context.
   * @returns Generated units.
   */
  protected generatedUnits(
    parameters: Record<string, unknown>,
    box: THREE.Box3,
    context: ModifierStackContext,
  ): ModifierStackUnit[] {
    this.slidersRecord(parameters, box, context);
    const operation = this.pieceOperation(parameters);
    const fill = operation === SolidOperation.Subtractive && this.fillsBack(parameters);
    const pieces = this.grantedPieces(this.buildPieces(parameters, box), context, fill ? 2 : 1);
    const fillPieces = fill ? pieces.map((piece) => piece.clone()) : [];
    const made = this.pieceUnits(pieces, box, context);
    if (fill) made.push(...this.pieceUnits(fillPieces, box, context, SolidOperation.Additive, pieces.length));
    if (operation !== SolidOperation.Intersecting || made.length === 0) return made;
    return [modifierStackGeneratorIntersectUnit(made, context)];
  }

  /**
   * Returns the slider handles of the edit mode, for a kind that turns
   * hasEditMode on; none by default.
   *
   * @param _parameters Normalized parameters.
   * @param _box Volume box in frame coordinates.
   * @returns Sliders in frame coordinates that write parameters.
   */
  protected sliders(_parameters: Record<string, unknown>, _box: THREE.Box3): ModifierStackSliderLocal[] {
    return [];
  }

  /**
   * Keeps the step's slider handles in world coordinates for the edit mode.
   *
   * @param parameters Normalized parameters.
   * @param box Volume box in frame coordinates.
   * @param context Evaluation context.
   */
  private slidersRecord(parameters: Record<string, unknown>, box: THREE.Box3, context: ModifierStackContext): void {
    const sliders = this.hasEditMode(parameters) ? this.sliders(parameters, box) : [];
    const frame = modifierStackFrame(context.volume, 'volume');
    const placed = modifierStackSlidersPlaced(context.step.id, frame, sliders);
    modifierStackSlidersRecord(context.volume, context.step.id, placed);
  }

  /**
   * Turns the pieces into derived units with their surfaces and smoothing.
   * Intersecting pieces are additive; the group around them intersects.
   *
   * @param pieces Pieces in frame coordinates.
   * @param box Volume box in frame coordinates.
   * @param context Evaluation context.
   * @param forced Operation to use instead of the generator's, such as Additive
   *   for filled-back pieces.
   * @param firstIndex Index of the first piece in derived ids.
   * @returns One unit per piece.
   */
  private pieceUnits(
    pieces: SolidBrush[],
    box: THREE.Box3,
    context: ModifierStackContext,
    forced?: SolidOperation,
    firstIndex = 0,
  ): ModifierStackUnit[] {
    const parameters = context.step.parameters;
    const operation = forced ?? this.pieceOperation(parameters);
    const pieceOperation = operation === SolidOperation.Intersecting ? SolidOperation.Additive : operation;
    return pieces.map((piece, index) => {
      const caps = this.pieceCapFaces(piece, parameters);
      const surfaces = modifierStackCapSurfaces(this.pieceSurfaces(piece, parameters, box), caps, piece, box);
      const classes = this.pieceSmoothClasses(piece, parameters, box);
      const smooth = modifierStackGeneratorSmoothTag(parameters, context, classes);
      const textures = this.pieceFaceTextures(piece, parameters);
      return this.pieceUnit(piece, firstIndex + index, context, {
        parameters,
        surfaces,
        caps,
        textures,
        operation: pieceOperation,
        smooth,
      });
    });
  }

  /**
   * Keeps as many pieces as the brush budget allows.
   *
   * @param pieces Built pieces.
   * @param context Evaluation context.
   * @param brushesPerPiece Brushes each piece becomes: two when filled back.
   * @returns Granted pieces.
   */
  private grantedPieces(pieces: SolidBrush[], context: ModifierStackContext, brushesPerPiece = 1): SolidBrush[] {
    const granted = context.budget.takeCopies(brushesPerPiece, pieces.length);
    if (granted < pieces.length)
      context.report.error = `Brush budget reached: ${granted} of ${pieces.length} pieces made.`;
    return pieces.slice(0, granted);
  }
}

/**
 * Joins the pieces in one intersecting CSG group, so Intersect keeps the
 * overlap with the whole shape instead of with each piece in turn.
 *
 * @param made Additive piece units.
 * @param context Evaluation context.
 * @returns One group unit holding every piece.
 */
function modifierStackGeneratorIntersectUnit(
  made: readonly ModifierStackUnit[],
  context: ModifierStackContext,
): ModifierStackUnit {
  const group = new THREE.Group();
  group.name = context.step.name;
  markAsSolidCsgGroup(group, SolidOperation.Intersecting);
  context.staging.add(group);
  for (const unit of made) group.add(unit.tree);
  group.updateMatrixWorld(true);
  return { tree: group, brushes: made.flatMap((unit) => unit.brushes), authored: false, origin: null };
}
