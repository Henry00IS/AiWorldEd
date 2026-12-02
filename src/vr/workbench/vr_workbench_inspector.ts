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
  axis: 'x' | 'y' | 'z' | 'xyz';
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
  const axis = field.axis === 'xyz' ? 'x' : field.axis;
  if (field.kind === 'position') return object.position[axis];
  if (field.kind === 'scale') return object.scale[axis];
  return THREE.MathUtils.radToDeg(object.rotation[axis]);
}

/**
 * Whether a field already holds a value (every axis of an all-axes field).
 *
 * @param object Object.
 * @param field Field.
 * @param value Value (degrees for rotation).
 * @returns True when writing would change nothing.
 */
function vrTransformFieldHolds(object: THREE.Object3D, field: VrTransformField, value: number): boolean {
  const axes = field.axis === 'xyz' ? (['x', 'y', 'z'] as const) : [field.axis];
  return axes.every((axis) => Math.abs(vrTransformFieldRead(object, { kind: field.kind, axis }) - value) < 1e-9);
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
  const axes = field.axis === 'xyz' ? [0, 1, 2] : ['xyz'.indexOf(field.axis)];
  if (field.kind !== 'rotation') {
    const next = (field.kind === 'position' ? object.position : object.scale).clone();
    axes.forEach((index) => next.setComponent(index, value));
    return next;
  }
  const rotation = new THREE.Euler(object.rotation.x, object.rotation.y, object.rotation.z, 'XYZ');
  axes.forEach((index) => (rotation[(['x', 'y', 'z'] as const)[index] ?? 'x'] = THREE.MathUtils.degToRad(value)));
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
  if (objects.every((object) => vrTransformFieldHolds(object, field, value))) return null;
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
    title: `${VR_TRANSFORM_FIELD_TITLES[field.kind]} ${field.axis === 'xyz' ? 'All' : field.axis.toUpperCase()}`,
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
 * Builds an action tile that writes one value to every axis of a part (one undo
 * step).
 *
 * @param host Editor.
 * @param label Label.
 * @param kind Part.
 * @param value Value (degrees for rotation).
 * @returns Tool.
 */
function vrTransformResetTool(
  host: VrWorkbenchInspectorHost,
  label: string,
  kind: VrTransformField['kind'],
  value: number,
): VrWorkbenchTool {
  const field: VrTransformField = { kind, axis: 'xyz' };
  return {
    id: vrWorkbenchToolId(VR_WORKBENCH_INSPECTOR, label),
    category: VR_WORKBENCH_INSPECTOR,
    label,
    kind: 'action',
    run: () => host.transformFieldSet?.(field, value),
    isEnabled: () => host.transformFieldRead?.(field) !== null,
  };
}

/**
 * Builds the Inspector tab, one row of four per part so the axes line up: Pos
 * X/Y/Z and Reset Pos, Rot X/Y/Z and Reset Rot, Scale X/Y/Z and Scale All
 * (uniform). Every field is typed on the number pad.
 *
 * @param host Editor and pad.
 * @returns Tools (none without pad or editor support).
 */
export function vrWorkbenchCatalogInspector(host: VrWorkbenchInspectorHost): VrWorkbenchTool[] {
  if (!host.numpadOpen || !host.transformFieldSet) return [];
  const fields = (kind: VrTransformField['kind'], axes: VrTransformField['axis'][]): VrWorkbenchTool[] =>
    axes.flatMap((axis) => {
      const field = vrTransformNumpadField(host, { kind, axis });
      return field ? [vrNumpadFieldTool(host, VR_WORKBENCH_INSPECTOR, field)] : [];
    });
  return [
    ...fields('position', ['x', 'y', 'z']),
    vrTransformResetTool(host, 'Reset Pos', 'position', 0),
    ...fields('rotation', ['x', 'y', 'z']),
    vrTransformResetTool(host, 'Reset Rot', 'rotation', 0),
    ...fields('scale', ['x', 'y', 'z', 'xyz']),
  ];
}
