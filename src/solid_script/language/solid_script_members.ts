import {
  SOLID_SCRIPT_MEMBERS_BOUNDS,
  solidScriptMemberBounds,
  solidScriptMemberElement,
  solidScriptMemberRound,
} from './solid_script_members_element.js';

export { solidScriptMemberRound, solidScriptMemberVector } from './solid_script_members_element.js';

import type { SolidScriptElements } from './solid_script_elements.js';
import { solidScriptKindNamed } from './solid_script_kinds.js';
import { solidScriptVectorRead } from './solid_script_vector.js';

import { solidScriptNameKey } from './solid_script_name_key.js';
import { solidScriptMemberIdOf } from './solid_script_member_id.js';
import { solidScriptMemberForm } from './solid_script_shown_names.js';
import {
  SolidScriptElement,
  SolidScriptPoint,
  solidScriptValueNumbers,
  solidScriptValueType,
  type SolidScriptValue,
} from './solid_script_value.js';
import { solidScriptValueSafe } from './solid_script_number_safe.js';

/** Kinds whose lists also have bounds of the whole list. */
const SOLID_SCRIPT_MEMBERS_GEOMETRY = ['Object', 'Solid', 'Mesh', 'Face', 'Edge', 'Vertex'] as const;

/** Kinds of a scene object: any object, a convex solid, or a mesh. */
const SOLID_SCRIPT_MEMBERS_OBJECTS: readonly string[] = ['Object', 'Solid', 'Mesh'];

/** Members of a list of objects that keep only the solids or only the meshes. */
const SOLID_SCRIPT_MEMBERS_OBJECT_FILTERS: Readonly<Record<string, string>> = {
  Solids: 'Solid List',
  Meshes: 'Mesh List',
};

/** Official Vector axis members, in X, Y, Z order. */
export const SOLID_SCRIPT_VECTOR_AXES = ['X', 'Y', 'Z'] as const;

/** How a geometry list is named in messages, such as Vertices for a Vertex List. */
const SOLID_SCRIPT_MEMBER_LIST_WORDS: Readonly<Record<string, string>> = {
  'Object List': 'Objects',
  'Solid List': 'Solids',
  'Mesh List': 'Meshes',
  'Face List': 'Faces',
  'Edge List': 'Edges',
  'Vertex List': 'Vertices',
  'FaceCorner List': 'FaceCorners',
};

/** One declared member, with the name used through a list. */
interface SolidScriptMemberDecl {
  singular: string;
  plural: string;
  type: string;
}

const form = solidScriptMemberForm;

/**
 * Every member of every kind, each with the name used on one value and the name
 * used through a list.
 */
export const SOLID_SCRIPT_MEMBER_DECLS = {
  List: {
    Count: form('Count', 'Number'),
    First: form('First', 'Item'),
    Last: form('Last', 'Item'),
  },
  Bounds: {
    Center: form('Centers', 'Vector'),
    Min: form('Mins', 'Vector'),
    Max: form('Maxes', 'Vector'),
    Size: form('Sizes', 'Vector'),
    Extents: form('Extents', 'Vector'),
  },
  Vector: {
    X: form('Xs', 'Number'),
    Y: form('Ys', 'Number'),
    Z: form('Zs', 'Number'),
    Length: form('Lengths', 'Number'),
  },
  Text: {
    Length: form('Lengths', 'Number'),
    Words: form('Words', 'Text List'),
  },
  Path: {
    Points: form('Points', 'Vector List'),
    Closed: form('Closed', 'Yes/No'),
    Length: form('Lengths', 'Number'),
    HandlesLeft: form('HandlesLefts', 'Vector List'),
    HandlesRight: form('HandlesRights', 'Vector List'),
    Tilts: form('Tilts', 'Number List'),
    Normals: form('Normals', 'Vector List'),
    Resolution: form('Resolutions', 'Number'),
    HandleTypesLeft: form('HandleTypesLefts', 'Text List'),
    HandleTypesRight: form('HandleTypesRights', 'Text List'),
  },
  Curve: {
    Points: form('Points', 'Vector List'),
    Length: form('Lengths', 'Number'),
    Segments: form('Segments', 'Dictionary List'),
  },
  Object: {
    Name: form('Names', 'Text'),
    Faces: form('Faces', 'Face List'),
    Edges: form('Edges', 'Edge List'),
    Vertices: form('Vertices', 'Vertex List'),
    Center: form('Centers', 'Vector'),
    Min: form('Mins', 'Vector'),
    Max: form('Maxes', 'Vector'),
    Size: form('Sizes', 'Vector'),
    Extents: form('Extents', 'Vector'),
    Mode: form('Modes', 'Text'),
    Islands: form('Islands', 'List'),
    Textures: form('Textures', 'Text List'),
    Data: form('Data', 'Dictionary'),
  },
  Face: {
    Center: form('Centers', 'Vector'),
    Normal: form('Normals', 'Vector'),
    Area: form('Areas', 'Number'),
    Width: form('Widths', 'Number'),
    Height: form('Heights', 'Number'),
    Tag: form('Tags', 'Text'),
    Tags: form('Tags', 'Text List'),
    Id: form('Ids', 'Number'),
    Edges: form('Edges', 'Edge List'),
    Vertices: form('Vertices', 'Vertex List'),
    Neighbors: form('Neighbors', 'Face List'),
    Island: form('Islands', 'Number'),
    Parent: form('Parents', 'Object'),
    UVs: form('UVs', 'Vector List'),
    Angles: form('Angles', 'Number List'),
    IsPlanar: form('IsPlanar', 'Yes/No'),
    Warp: form('Warps', 'Number'),
    FaceCorners: form('FaceCorners', 'FaceCorner List'),
    Texture: form('Textures', 'Text'),
    Data: form('Data', 'Dictionary'),
  },
  Edge: {
    Start: form('Starts', 'Vector'),
    End: form('Ends', 'Vector'),
    Center: form('Centers', 'Vector'),
    Length: form('Lengths', 'Number'),
    Direction: form('Directions', 'Vector'),
    Angle: form('Angles', 'Number'),
    SignedAngle: form('SignedAngles', 'Number'),
    IsConvex: form('IsConvex', 'Yes/No'),
    IsBoundary: form('IsBoundaries', 'Yes/No'),
    IsManifold: form('IsManifold', 'Yes/No'),
    IsUVSplit: form('IsUVSplits', 'Yes/No'),
    Id: form('Ids', 'Number'),
    Faces: form('Faces', 'Face List'),
    FaceCorners: form('FaceCorners', 'FaceCorner List'),
    Parent: form('Parents', 'Object'),
    Data: form('Data', 'Dictionary'),
  },
  Vertex: {
    Position: form('Positions', 'Vector'),
    Normal: form('Normals', 'Vector'),
    Id: form('Ids', 'Number'),
    Faces: form('Faces', 'Face List'),
    Edges: form('Edges', 'Edge List'),
    IsUVSplit: form('IsUVSplits', 'Yes/No'),
    FaceCorners: form('FaceCorners', 'FaceCorner List'),
    Parent: form('Parents', 'Object'),
    Data: form('Data', 'Dictionary'),
  },
  FaceCorner: {
    Face: form('Faces', 'Face'),
    Vertex: form('Vertices', 'Vertex'),
    Index: form('Indices', 'Number'),
    Position: form('Positions', 'Vector'),
    Normal: form('Normals', 'Vector'),
    UV: form('UVs', 'Vector'),
    Angle: form('Angles', 'Number'),
    NextEdge: form('NextEdges', 'Edge'),
    PreviousEdge: form('PreviousEdges', 'Edge'),
    NextCorner: form('NextCorners', 'FaceCorner'),
    PreviousCorner: form('PreviousCorners', 'FaceCorner'),
    Ring: form('Rings', 'FaceCorner List'),
    Parent: form('Parents', 'Object'),
    Data: form('Data', 'Dictionary'),
  },
  Point: {
    Position: form('Positions', 'Vector'),
    Normal: form('Normals', 'Vector'),
    Id: form('Ids', 'Number'),
  },
} as const;

/** What each member of each kind gives on one value, by its singular name. */
export const SOLID_SCRIPT_MEMBER_TYPES: Readonly<Record<string, Readonly<Record<string, string>>>> = Object.fromEntries(
  Object.entries(SOLID_SCRIPT_MEMBER_DECLS).map(([kind, members]) => [
    kind,
    Object.fromEntries(Object.entries(members).map(([singular, decl]) => [singular, decl.type])),
  ]),
);

/** Members of each kind of value, as written on one value. */
export const SOLID_SCRIPT_MEMBERS: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  Object.entries(SOLID_SCRIPT_MEMBER_TYPES).map(([kind, members]) => [kind, Object.keys(members)]),
);

/**
 * Finds a declared member of a kind by either of its names, in any case.
 *
 * @param kind Kind, such as Face or List.
 * @param member Name as typed.
 * @returns The declaration, or undefined when that kind has no such member.
 */

/**
 * Spells a runtime list kind the way members are declared, such as Vector List
 * for List of Vectors.
 *
 * @param type Kind from a value.
 * @returns Kind used in the member tables.
 */
function solidScriptMemberKind(type: string): string {
  if (type === 'List of Vectors') return 'Vector List';
  if (type === 'List of Text') return 'Text List';
  if (type === 'List of Numbers') return 'Number List';
  return type;
}

function solidScriptMemberDecl(kind: string, member: string): SolidScriptMemberDecl | undefined {
  if (kind === 'Mesh') {
    const key = solidScriptNameKey(member);
    if (key === 'mode' || key === 'modes') return undefined;
    return solidScriptMemberDecl('Object', member);
  }
  if (kind === 'Solid') return solidScriptMemberDecl('Object', member);
  if (kind === 'Texture') return solidScriptMemberDecl('Text', member);
  const members = SOLID_SCRIPT_MEMBER_DECLS[kind as keyof typeof SOLID_SCRIPT_MEMBER_DECLS];
  if (!members) return undefined;
  const key = solidScriptNameKey(member);
  let plural: SolidScriptMemberDecl | undefined;
  for (const [singular, decl] of Object.entries(members)) {
    if (solidScriptNameKey(singular) === key) return { singular, plural: decl.plural, type: decl.type };
    if (solidScriptNameKey(decl.plural) === key) plural = { singular, plural: decl.plural, type: decl.type };
  }
  return plural;
}

/**
 * Tells the kind of value a member gives, such as Vector for Face.Normal or
 * Vector List for Brush.Vertices.Positions. A list of geometry also has bounds
 * of the whole list under the singular names, such as Faces.Center.
 *
 * @param type Kind of the value, such as Face or Face List.
 * @param member Member as typed, in any case.
 * @returns Kind it gives, or null when the value has no such member.
 */
export function solidScriptMemberType(type: string, member: string): string | null {
  const key = solidScriptNameKey(member);
  if ((type === 'Mesh' || type === 'Mesh List') && (key === 'mode' || key === 'modes')) return null;
  if (!type.endsWith(' List')) {
    const decl = solidScriptMemberDecl(type, member);
    return decl && solidScriptNameKey(decl.singular) === solidScriptNameKey(member) ? decl.type : null;
  }
  return solidScriptMemberTypeOfList(type.slice(0, -' List'.length), member);
}

/**
 * Tells the kind a member of a list gives: a list's own members, the bounds of
 * a geometry list, or the plural of an item member as a list of those values.
 *
 * @param item Kind of one item, such as Face.
 * @param member Member as typed.
 * @returns Kind it gives, or null when the list has no such member.
 */
function solidScriptMemberTypeOfList(item: string, member: string): string | null {
  const key = solidScriptNameKey(member);
  const listed = solidScriptMemberDecl('List', member);
  if (listed && solidScriptNameKey(listed.singular) === key) return listed.type === 'Item' ? item : listed.type;
  if (SOLID_SCRIPT_MEMBERS_GEOMETRY.includes(item as (typeof SOLID_SCRIPT_MEMBERS_GEOMETRY)[number])) {
    const bounds = solidScriptMemberDecl('Bounds', member);
    if (bounds && solidScriptNameKey(bounds.singular) === key) return bounds.type;
  }
  const filter = solidScriptMemberObjectFilter(item, member);
  if (filter) return filter;
  const decl = solidScriptMemberDecl(item, member);
  if (!decl || solidScriptNameKey(decl.plural) !== key) return null;
  return decl.type === 'List' || decl.type.endsWith(' List') ? decl.type : `${decl.type} List`;
}

/**
 * Lists the members of a kind of value: singular names on one value, and on a
 * list its own members, bounds, and the plural names of its items.
 *
 * @param type Kind, such as Face List.
 * @returns Members as written.
 */
export function solidScriptMemberNames(type: string): string[] {
  const listed = type.endsWith(' List');
  const item = listed ? type.slice(0, -' List'.length) : type;
  const names = listed
    ? [
        ...Object.keys(SOLID_SCRIPT_MEMBER_DECLS.List),
        ...(SOLID_SCRIPT_MEMBERS_GEOMETRY.includes(item as (typeof SOLID_SCRIPT_MEMBERS_GEOMETRY)[number])
          ? Object.keys(SOLID_SCRIPT_MEMBER_DECLS.Bounds)
          : []),
        ...(SOLID_SCRIPT_MEMBERS_OBJECTS.includes(item) ? Object.keys(SOLID_SCRIPT_MEMBERS_OBJECT_FILTERS) : []),
        ...Object.values(SOLID_SCRIPT_MEMBER_DECLS[solidScriptMemberDeclared(item)] ?? {}).map((decl) => decl.plural),
      ]
    : Object.keys(SOLID_SCRIPT_MEMBER_DECLS[solidScriptMemberDeclared(item)] ?? {});
  return [...new Set(names)].filter((name) => solidScriptMemberType(type, name) !== null);
}

/**
 * Names the member table of a kind: a solid and a mesh read the members of an
 * object.
 *
 * @param kind Kind of one item, such as Mesh.
 * @returns Key of SOLID_SCRIPT_MEMBER_DECLS.
 */
function solidScriptMemberDeclared(kind: string): keyof typeof SOLID_SCRIPT_MEMBER_DECLS {
  if (kind === 'Texture') return 'Text';
  return (SOLID_SCRIPT_MEMBERS_OBJECTS.includes(kind) ? 'Object' : kind) as keyof typeof SOLID_SCRIPT_MEMBER_DECLS;
}

/**
 * Tells the kind a Solids or Meshes member gives on a list of objects.
 *
 * @param item Kind of one item, such as Object.
 * @param member Member as typed.
 * @returns Solid List or Mesh List, or undefined for another member or kind.
 */
function solidScriptMemberObjectFilter(item: string, member: string): string | undefined {
  if (!SOLID_SCRIPT_MEMBERS_OBJECTS.includes(item)) return undefined;
  const key = solidScriptNameKey(member);
  const found = Object.entries(SOLID_SCRIPT_MEMBERS_OBJECT_FILTERS).find(([name]) => solidScriptNameKey(name) === key);
  return found?.[1];
}

/**
 * Suggests the other form of a member when the written name belongs to the
 * other number, such as Position on a Vertex List.
 *
 * @param type Kind of the value, such as Vertex List.
 * @param member Member as typed.
 * @returns A Did-you-mean hint, or undefined when the name is not the other
 *   form.
 */
export function solidScriptMemberHint(type: string, member: string): string | undefined {
  const key = solidScriptNameKey(member);
  if (type.endsWith(' List')) {
    const decl = solidScriptMemberDecl(type.slice(0, -' List'.length), member);
    if (decl && decl.singular !== decl.plural && solidScriptNameKey(decl.singular) === key) {
      const list = SOLID_SCRIPT_MEMBER_LIST_WORDS[type] ?? 'This';
      return `Did you mean ${decl.plural}? ${list} is a list`;
    }
    return undefined;
  }
  const decl = solidScriptMemberDecl(type, member);
  if (decl && decl.singular !== decl.plural && solidScriptNameKey(decl.plural) === key)
    return `Did you mean ${decl.singular}?`;
  return undefined;
}

/** Members that give where each kind of item is, for its Id. */
const SOLID_SCRIPT_MEMBER_ID_PLACES: Readonly<Record<string, readonly string[]>> = {
  face: ['center', 'normal'],
  edge: ['center'],
  vertex: ['position'],
};

/**
 * Reads the Id of a face, edge, corner or point: a whole number worked out from
 * where it is, so it stays when other items are deleted or reordered.
 *
 * @param value Value the Id is read from.
 * @param elements Geometry values of the run.
 * @returns Id, or undefined when the value has none.
 */
function solidScriptMemberId(value: SolidScriptValue, elements: SolidScriptElements): number | undefined {
  if (value instanceof SolidScriptPoint) return solidScriptMemberIdOf(value.position);
  if (!(value instanceof SolidScriptElement)) return undefined;
  const places = SOLID_SCRIPT_MEMBER_ID_PLACES[value.kind];
  if (!places) return undefined;
  return solidScriptMemberIdOf(
    places.flatMap((place) => solidScriptValueNumbers(solidScriptMemberElement(value, place, elements)) ?? []),
  );
}

/**
 * Reads a member of a value, such as .Count of a list, .Center of a face or a
 * key under .Data; a Dictionary reads its keys directly or under its own
 * .Data.
 *
 * @param value Value the member is read from.
 * @param member Member name, folded to lower case.
 * @param elements Geometry values of the run.
 * @param written Member as written, for messages and Data keys.
 * @returns Value.
 */
export function solidScriptMemberRead(
  value: SolidScriptValue,
  member: string,
  elements: SolidScriptElements,
  written = member,
): SolidScriptValue {
  const key = solidScriptNameKey(member);
  if (key === 'id') {
    const id = solidScriptMemberId(value, elements);
    if (id !== undefined) return id;
  }
  if (value instanceof SolidScriptElement && value.kind === 'data')
    return key === 'data' ? value : solidScriptValueSafe(elements.dataRead(value, member, written));
  const read = solidScriptMemberOwn(value, key, elements, written);
  if (read !== undefined) return read;
  throw solidScriptMemberMissing(value, written);
}

/**
 * Reads a member a value of its kind has: of a point, a geometry value, a list
 * or a text.
 *
 * @param value Value the member is read from.
 * @param key Member, folded.
 * @param elements Geometry values of the run.
 * @param written Member as written.
 * @returns Value, or undefined when values of its kind have no such member.
 */
function solidScriptMemberOwn(
  value: SolidScriptValue,
  key: string,
  elements: SolidScriptElements,
  written: string,
): SolidScriptValue {
  if (value instanceof SolidScriptPoint)
    return key === 'position' ? value.position : key === 'normal' ? value.normal : undefined;
  if (value instanceof SolidScriptElement) return solidScriptMemberElement(value, key, elements);
  if (Array.isArray(value)) return solidScriptMemberList(value, key, elements, written);
  if (typeof value !== 'string') return undefined;
  if (key === 'length') return value.length;
  return key === 'words' ? value.split(/\s+/).filter((word) => word !== '') : undefined;
}

/**
 * Makes the mistake for a member a value does not have, with a hint or the
 * members it does have.
 *
 * @param value Value the member was read from.
 * @param written Member as written.
 * @returns Error.
 */
function solidScriptMemberMissing(value: SolidScriptValue, written: string): Error {
  const type = solidScriptMemberKind(solidScriptValueType(value));
  const named = solidScriptKindNamed(value);
  const hint = solidScriptMemberHint(type, written);
  if (hint) return new Error(`${named} has no .${written}. ${hint}`);
  const known = solidScriptMemberNames(type.startsWith('List') ? 'List' : type);
  return new Error(
    known.length === 0
      ? `${named} has no .${written}; numbers and Yes/No values have no members`
      : `${named} has no .${written}; it has ${known.map((name) => `.${name}`).join(', ')}`,
  );
}

/** Stands for a list member not found yet, since a found value may be undefined. */
const SOLID_SCRIPT_MEMBER_NONE: unique symbol = Symbol('member none');

/** A list member, or none found yet. */
type SolidScriptMemberFound = SolidScriptValue | typeof SOLID_SCRIPT_MEMBER_NONE;

/**
 * Reads a member of a list.
 *
 * @param list List.
 * @param member Member, folded.
 * @param elements Geometry values of the run.
 * @param written Member as written.
 * @returns Value, or undefined when lists have no such member.
 */
function solidScriptMemberList(
  list: readonly SolidScriptValue[],
  member: string,
  elements: SolidScriptElements,
  written: string,
): SolidScriptValue {
  const key = solidScriptNameKey(member);
  const own = solidScriptMemberListOwn(list, key, written);
  if (own !== SOLID_SCRIPT_MEMBER_NONE) return own;
  const shape = solidScriptMemberListShape(list, key, elements);
  if (shape !== SOLID_SCRIPT_MEMBER_NONE) return shape;
  return solidScriptMemberListItems(list, member, key, elements, written);
}

/**
 * Reads a member every list has: .Count, .First, .Last, or .Solids and .Meshes
 * of a list of brushes.
 *
 * @param list List.
 * @param key Member, folded.
 * @param written Member as written.
 * @returns Value, or none.
 */
function solidScriptMemberListOwn(
  list: readonly SolidScriptValue[],
  key: string,
  written: string,
): SolidScriptMemberFound {
  switch (key) {
    case 'count':
      return list.length;
    case 'solids':
    case 'meshes':
      if (!list.every((item) => item instanceof SolidScriptElement && item.kind === 'brush'))
        return SOLID_SCRIPT_MEMBER_NONE;
      return list.filter((item) => (item as SolidScriptElement).mesh === (key === 'meshes'));
    case 'first':
    case 'last':
      if (list.length === 0) throw new Error(`the list is empty, so it has no .${written}; check its .Count first`);
      return key === 'first' ? list[0] : list[list.length - 1];
  }
  return SOLID_SCRIPT_MEMBER_NONE;
}

/**
 * Reads a member of what a list stands for: an axis or the length of a vector,
 * or the bounds of a list of geometry values; an empty list reads [].
 *
 * @param list List.
 * @param key Member, folded.
 * @param elements Geometry values of the run.
 * @returns Value, or none.
 */
function solidScriptMemberListShape(
  list: readonly SolidScriptValue[],
  key: string,
  elements: SolidScriptElements,
): SolidScriptMemberFound {
  const numbers = solidScriptVectorRead([...list]);
  if (numbers) {
    const axis = SOLID_SCRIPT_VECTOR_AXES.findIndex((name) => solidScriptNameKey(name) === key);
    if (axis >= 0) return numbers[axis];
    if (key === 'length') return solidScriptMemberRound(Math.hypot(...numbers));
  }
  const geometry = list.length > 0 && list.every((item) => item instanceof SolidScriptElement && item.kind !== 'data');
  if (geometry && SOLID_SCRIPT_MEMBERS_BOUNDS.some((name) => solidScriptNameKey(name) === key))
    return solidScriptMemberBounds(elements.bounds(list as SolidScriptElement[]), key);
  return list.length === 0 ? [] : SOLID_SCRIPT_MEMBER_NONE;
}

/**
 * Reads a member of each item of a list, by the plural of a member its items
 * have, such as .Faces of a list of brushes; geometry values found are joined
 * into one list without repeats.
 *
 * @param list List, not empty.
 * @param member Member, folded.
 * @param key Member key.
 * @param elements Geometry values of the run.
 * @param written Member as written.
 * @returns Value, or undefined when its items have no such member.
 */
function solidScriptMemberListItems(
  list: readonly SolidScriptValue[],
  member: string,
  key: string,
  elements: SolidScriptElements,
  written: string,
): SolidScriptValue {
  const itemType = solidScriptMemberKind(solidScriptValueType(list[0]));
  if (itemType === 'Dictionary') return list.map((item) => solidScriptMemberRead(item, member, elements, written));
  const decl = itemType ? solidScriptMemberDecl(itemType, member) : undefined;
  if (!decl || solidScriptNameKey(decl.plural) !== key) return undefined;
  const read = list.map((item) => solidScriptMemberRead(item, decl.singular, elements, written));
  if (!list.every((item) => item instanceof SolidScriptElement)) return read;
  if (!read.every((item) => Array.isArray(item) && item.every((inner) => inner instanceof SolidScriptElement)))
    return read;
  const joined: SolidScriptValue[] = [];
  for (const item of read.flat()) if (!joined.includes(item)) joined.push(item);
  return joined;
}
