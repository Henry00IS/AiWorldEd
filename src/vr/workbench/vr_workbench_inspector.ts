import * as THREE from 'three';
import type { UndoCommand } from '@/commands/command_undo.js';
import { CommandTransformPositionSet } from '@/transform/commands/command_transform_position_set.js';
import { CommandTransformRotationSet } from '@/transform/commands/command_transform_rotation_set.js';
import { CommandTransformScaleSet } from '@/transform/commands/command_transform_scale_set.js';
import { vrNumpadFormat, type VrNumpadField } from '@/vr/numpad/vr_numpad_field.js';
import { vrWorkbenchToolId, type VrWorkbenchTool } from './vr_workbench_tool.js';

/** Bench tab of the Inspector's number fields. */
export const VR_WORKBENCH_INSPECTOR = 'Inspector';

/**
 * One Inspector transform field: position, rotation (degrees) or scale, and its
 * axis.
 */
export interface VrTransformField {
  kind: 'position' | 'rotation' | 'scale';
  axis: 'x' | 'y' | 'z';
}

/** Grid snap steps the nudges use. */
export interface VrSnapSteps {
  /** Grid interval (meters). */
  move: number;
  /** Rotation snap (degrees). */
  rotate: number;
  /** Scale snap interval. */
  scale: number;
}

/** What the Inspector tab needs from the editor and the pad. */
export interface VrWorkbenchInspectorHost {
  /** Reads a field of the first selected object, or null with nothing selected. */
  transformFieldRead?: (field: VrTransformField) => number | null;
  /** Writes a field on every unlocked selected object (one undo step). */
  transformFieldSet?: (field: VrTransformField, value: number) => void;
  /** Returns the grid snap steps. */
  snapSteps?: () => VrSnapSteps;
  /** Opens the number pad on a field (closes it when it is already open there). */
  numpadOpen?: (field: VrNumpadField) => void;
  /** Returns the key of the field the pad is open on, or null. */
  numpadFieldKey?: () => string | null;
}

/** Field captions by kind (short, so a tile's caption and value stay large). */
const VR_TRANSFORM_FIELD_TITLES: Record<VrTransformField['kind'], string> = {
  position: 'Pos',
  rotation: 'Rot',
  scale: 'Scale',
};

/**
 * Reads a field from an object as the Inspector shows it (rotation in degrees).
 *
 * @param object Object.
 * @param field Field.
 * @returns Value.
 */
export function vrTransformFieldRead(object: THREE.Object3D, field: VrTransformField): number {
  if (field.kind === 'position') return object.position[field.axis];
  if (field.kind === 'scale') return object.scale[field.axis];
  return THREE.MathUtils.radToDeg(object.rotation[field.axis]);
}

/**
 * Builds an object's next transform part with one axis replaced, as the
 * Inspector's fields write it.
 *
 * @param object Object.
 * @param field Field.
 * @param value New value (degrees for rotation).
 * @returns Next position, rotation or scale.
 */
function vrTransformFieldNext(
  object: THREE.Object3D,
  field: VrTransformField,
  value: number,
): THREE.Vector3 | THREE.Euler {
  if (field.kind === 'position') return object.position.clone().setComponent('xyz'.indexOf(field.axis), value);
  if (field.kind === 'scale') return object.scale.clone().setComponent('xyz'.indexOf(field.axis), value);
  const rotation = new THREE.Euler(object.rotation.x, object.rotation.y, object.rotation.z, 'XYZ');
  rotation[field.axis] = THREE.MathUtils.degToRad(value);
  return rotation;
}

/**
 * Builds the undo step of a field edit on every object (null when nothing would
 * change, as the Inspector skips unchanged writes).
 *
 * @param objects Unlocked selected objects.
 * @param field Field.
 * @param value New value (degrees for rotation).
 * @returns Command, or null.
 */
export function vrTransformFieldCommandBuild(
  objects: THREE.Object3D[],
  field: VrTransformField,
  value: number,
): UndoCommand | null {
  if (objects.every((object) => Math.abs(vrTransformFieldRead(object, field) - value) < 1e-9)) return null;
  const next = objects.map((object) => vrTransformFieldNext(object, field, value));
  if (field.kind === 'rotation') return new CommandTransformRotationSet(objects, next as THREE.Euler[]);
  if (field.kind === 'scale') return new CommandTransformScaleSet(objects, next as THREE.Vector3[]);
  return new CommandTransformPositionSet(objects, next as THREE.Vector3[]);
}

/**
 * Builds the pad field of an Inspector transform field.
 *
 * @param host Editor.
 * @param field Field.
 * @returns Pad field, or null without editor support.
 */
export function vrTransformNumpadField(host: VrWorkbenchInspectorHost, field: VrTransformField): VrNumpadField | null {
  const read = host.transformFieldRead;
  const set = host.transformFieldSet;
  if (!read || !set) return null;
  const steps = (): VrSnapSteps => host.snapSteps?.() ?? { move: 0.25, rotate: 15, scale: 0.25 };
  const step = { position: () => steps().move, rotation: () => steps().rotate, scale: () => steps().scale }[field.kind];
  return {
    key: `transform.${field.kind}.${field.axis}`,
    title: `${VR_TRANSFORM_FIELD_TITLES[field.kind]} ${field.axis.toUpperCase()}`,
    read: () => read(field),
    commit: (value) => set(field, value),
    step: () => Math.max(1e-4, step()),
    ...(field.kind === 'rotation' ? { unit: '°' } : {}),
  };
}

/**
 * Builds a field tile: shows the field's value, opens the pad on it, and is lit
 * while the pad types into it.
 *
 * @param host Editor and pad.
 * @param category Tab.
 * @param field Pad field.
 * @returns Tool.
 */
export function vrNumpadFieldTool(
  host: VrWorkbenchInspectorHost,
  category: string,
  field: VrNumpadField,
): VrWorkbenchTool {
  const value = field.read();
  const shown = value === null ? '—' : `${vrNumpadFormat(value)}${field.unit ?? ''}`;
  return {
    id: vrWorkbenchToolId(category, field.key),
    category,
    label: `${field.title}: ${shown}`,
    kind: 'toggle',
    run: () => host.numpadOpen?.(field),
    isEnabled: () => field.read() !== null,
    isOn: () => host.numpadFieldKey?.() === field.key,
  };
}

/**
 * Builds the Inspector tab: position, rotation and scale per axis, each typed
 * on the number pad.
 *
 * @param host Editor and pad.
 * @returns Tools (none without pad or editor support).
 */
export function vrWorkbenchCatalogInspector(host: VrWorkbenchInspectorHost): VrWorkbenchTool[] {
  if (!host.numpadOpen) return [];
  const kinds: VrTransformField['kind'][] = ['position', 'rotation', 'scale'];
  return kinds.flatMap((kind) =>
    (['x', 'y', 'z'] as const).flatMap((axis) => {
      const field = vrTransformNumpadField(host, { kind, axis });
      return field ? [vrNumpadFieldTool(host, VR_WORKBENCH_INSPECTOR, field)] : [];
    }),
  );
}
