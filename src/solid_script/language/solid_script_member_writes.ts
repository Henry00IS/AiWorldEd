import { SOLID_SCRIPT_MEMBER_DECLS, solidScriptMemberType } from './solid_script_members.js';
import { SOLID_SCRIPT_SYSTEM_GLOBALS, SOLID_SCRIPT_SYSTEM_SELECTED } from './solid_script_system.js';
import type { SolidScriptSelectedKind } from './solid_script_machine_variables.js';
import type { SolidScriptMemberWriteKind } from './solid_script_shown_names.js';
import { solidScriptSystemFill } from './solid_script_system_names.js';

/** Writes a member of an element or of a list of elements takes. */
export type SolidScriptElementWriteKind = Exclude<SolidScriptMemberWriteKind, 'component'>;

/** Member names, singular or plural and folded, that a Set writes, by write. */
const SOLID_SCRIPT_MEMBER_WRITE_NAMES: ReadonlyMap<string, SolidScriptElementWriteKind> = (() => {
  const names = new Map<string, SolidScriptElementWriteKind>();
  for (const members of Object.values(SOLID_SCRIPT_MEMBER_DECLS)) {
    for (const [singular, decl] of Object.entries(
      members as Record<string, { plural: string; write?: SolidScriptMemberWriteKind }>,
    )) {
      if (!decl.write || decl.write === 'component' || decl.write === 'data') continue;
      names.set(singular.toLowerCase(), decl.write);
    }
  }
  // A plural only names a write when no singular does, so Face.UVs stays UVs
  // although FaceCorner.UV is UVs through a list.
  for (const members of Object.values(SOLID_SCRIPT_MEMBER_DECLS)) {
    for (const decl of Object.values(
      members as Record<string, { plural: string; write?: SolidScriptMemberWriteKind }>,
    )) {
      if (!decl.write || decl.write === 'component' || decl.write === 'data') continue;
      if (!names.has(decl.plural.toLowerCase())) names.set(decl.plural.toLowerCase(), decl.write);
    }
  }
  return names;
})();

/**
 * Returns how a Set block writes a member, from the member declarations.
 *
 * @param member Member name as written, singular or plural, maybe with an item
 *   number.
 * @returns The write, or undefined when no declaration lets a line set it.
 */
export function solidScriptMemberWriteKindOf(member: string): SolidScriptElementWriteKind | undefined {
  return SOLID_SCRIPT_MEMBER_WRITE_NAMES.get(
    member
      .replace(/\s*\(.*\)$/s, '')
      .trim()
      .toLowerCase(),
  );
}

/** System values by folded name without the $. */
const SOLID_SCRIPT_SYSTEM_BY_NAME = new Map(
  [...SOLID_SCRIPT_SYSTEM_SELECTED, ...SOLID_SCRIPT_SYSTEM_GLOBALS].map((value) => [value.name.toLowerCase(), value]),
);

/**
 * Tells whether a Set may write members through a system value path, such as
 * [$Selected.Faces] or [$Input.Objects(0)]. The path starts at a system value
 * whose definition says it holds elements; members after it lead to elements.
 *
 * @param owner Owner of the written member, as written.
 * @returns True when the system value holds elements.
 */
export function solidScriptSystemOwnerHoldsElements(owner: string): boolean {
  const parts = owner.trim().replace(/^\$/, '').split('.');
  const head = `${parts[0] ?? ''}.${(parts[1] ?? '').replace(/\s*\(.*\)$/s, '')}`.toLowerCase();
  if (SOLID_SCRIPT_SYSTEM_BY_NAME.get(head)?.holdsElements === true) return true;
  // The element a line is testing, such as $Vertex in a condition, takes the
  // writes its kind's members declare.
  const fill = solidScriptSystemFill(parts[0] ?? '');
  return fill !== undefined && solidScriptKindHasWritableMembers(fill.type);
}

/**
 * Returns the [$Selected.*] list a Set replaces itself, from the system value
 * definitions (those marked setValue).
 *
 * @param name System value name, with or without the $, maybe with an item
 *   number.
 * @returns The list kind, such as faces, or undefined.
 */
export function solidScriptSystemSettableList(name: string): SolidScriptSelectedKind | undefined {
  const key = name
    .trim()
    .replace(/^\$/, '')
    .replace(/\s*\(.*\)$/s, '')
    .toLowerCase();
  const value = SOLID_SCRIPT_SYSTEM_BY_NAME.get(key);
  if (!value?.setValue) return undefined;
  const member = key.split('.')[1] ?? '';
  return member === '' ? undefined : (member as SolidScriptSelectedKind);
}

/** One member declaration, as far as a Set cares. */
interface SolidScriptMemberSetDecl {
  plural: string;
  type: string;
  write?: SolidScriptMemberWriteKind;
  readOnly?: string;
}

const SOLID_SCRIPT_MEMBER_SET_DECLS = SOLID_SCRIPT_MEMBER_DECLS as unknown as Readonly<
  Record<string, Readonly<Record<string, SolidScriptMemberSetDecl>>>
>;

/**
 * Finds the declaration of a member on a kind by either of its names, in any
 * case, with the kind aliases Mesh, Solid and Texture.
 *
 * @param kind Kind, such as Face or Face List.
 * @param member Member name as written.
 * @returns The declaration, or undefined when the kind has no such member.
 */
function solidScriptMemberSetDecl(kind: string, member: string): SolidScriptMemberSetDecl | undefined {
  const item = kind.replace(/ List$/, '');
  if (item === 'Mesh') {
    if (/^modes?$/i.test(member.trim())) return undefined;
    return solidScriptMemberSetDecl('Object', member);
  }
  if (item === 'Solid') return solidScriptMemberSetDecl('Object', member);
  if (item === 'Texture') return solidScriptMemberSetDecl('Text', member);
  const members = SOLID_SCRIPT_MEMBER_SET_DECLS[item];
  if (!members) return undefined;
  const key = member
    .trim()
    .replace(/\s*\(.*\)$/s, '')
    .toLowerCase();
  let plural: SolidScriptMemberSetDecl | undefined;
  for (const [singular, decl] of Object.entries(members)) {
    if (singular.toLowerCase() === key) return decl;
    if (decl.plural.toLowerCase() === key) plural = decl;
  }
  if (plural) return plural;
  if (item !== 'List') return solidScriptMemberSetDecl('List', member);
  return undefined;
}

/** Tells whether a kind's declarations let a Set write any of its members. */
function solidScriptKindHasWritableMembers(kind: string): boolean {
  const item = kind.replace(/ List$/, '');
  const members = SOLID_SCRIPT_MEMBER_SET_DECLS[item === 'Solid' || item === 'Mesh' ? 'Object' : item];
  return (
    members !== undefined &&
    Object.values(members).some((decl) => decl.write !== undefined && decl.write !== 'component')
  );
}

/** What the definitions say about a Set to one member of a kind. */
export type SolidScriptMemberSetState =
  { readonly settable: true } | { readonly settable: false; readonly reason: string } | { readonly settable: null };

/**
 * Reads from the member declarations whether a Set may write a member of a
 * kind: the member itself, a vector of a kind with writable parts, or a member
 * that leads on to elements whose members a Set may write.
 *
 * @param kind Kind the member is read from, such as Face or Object List.
 * @param member Member name as written.
 * @returns Settable, not settable with the reason, or unknown when the kind has
 *   no such member.
 */
export function solidScriptMemberSetState(kind: string, member: string): SolidScriptMemberSetState {
  const decl = solidScriptMemberSetDecl(kind, member);
  if (!decl) {
    // Members a kind gets without a declaration of its own, such as Solids and
    // Meshes of a list of objects: a Set target may continue through them when
    // what they give has writable members.
    const gives = solidScriptMemberType(kind, member);
    if (gives !== null && solidScriptKindHasWritableMembers(gives)) return { settable: true };
    return { settable: null };
  }
  if (decl.write !== undefined) return { settable: true };
  // A member that gives elements or a Dictionary leads on to their writable
  // members, so a Set target may continue through it.
  const leads = decl.type === 'Item' ? kind : decl.type;
  if (decl.type === 'Dictionary' || solidScriptKindHasWritableMembers(leads)) return { settable: true };
  return { settable: false, reason: decl.readOnly ?? 'a line cannot set it' };
}

/**
 * Tells whether a Set may write the last member of a path, judged by every kind
 * the value before it may hold. A Set target is left out only when every known
 * kind marks the member read-only.
 *
 * @param kinds Kinds the owner of the member may hold.
 * @param member Member name as written.
 * @returns True when a Set may write it on some kind, or the kind is unknown.
 */
export function solidScriptMemberSettableOnKinds(kinds: readonly string[], member: string): boolean {
  const states = kinds.map((kind) => solidScriptMemberSetState(kind, member).settable);
  if (states.length === 0 || states.every((state) => state === null)) return true;
  return states.some((state) => state === true);
}

/**
 * Lists the system values a Set may replace itself, such as the [$Selected.*]
 * lists, from their definitions (those marked setValue).
 *
 * @returns Names with the $, as listed.
 */
export function solidScriptSystemSettableValues(): string[] {
  return [...SOLID_SCRIPT_SYSTEM_SELECTED, ...SOLID_SCRIPT_SYSTEM_GLOBALS]
    .filter((value) => value.setValue)
    .map((value) => `$${value.name}`);
}

/** System values by their listed name, lower case with the $. */
const SOLID_SCRIPT_SYSTEM_KINDS = new Map(
  [...SOLID_SCRIPT_SYSTEM_SELECTED, ...SOLID_SCRIPT_SYSTEM_GLOBALS].map((value) => [
    `$${value.name}`.toLowerCase(),
    value.type,
  ]),
);

/**
 * Tells the kinds the owner of the last member of a path may hold, followed
 * through the member types of the definitions. A path that starts at a name of
 * the script whose kind is not known starts again at the next part that names a
 * kind of element, such as Faces in Item.Faces.Mode.
 *
 * @param owner Path before the last member, without brackets.
 * @returns Kinds, each once; empty when nothing tells.
 */
export function solidScriptMemberOwnerKinds(owner: string): string[] {
  const parts = owner
    .trim()
    .replace(/^\[(.*)\]$/s, '$1')
    .split('.')
    .map((part) => part.trim());
  if (parts[0]?.startsWith('$') && /^(local|persistent|resources)$/i.test(parts[0]))
    parts.splice(0, 2, `${parts[0]}.${parts[1] ?? ''}`);
  let kinds: string[] = [];
  let index = 0;
  const system = SOLID_SCRIPT_SYSTEM_KINDS.get(
    `${parts[0]}.${parts[1] ?? ''}`.replace(/\s*\(.*\)$/s, '').toLowerCase(),
  );
  if (system !== undefined) {
    kinds = [/\(.*\)$/s.test(parts[1] ?? '') ? system.replace(/ List$/, '') : system];
    index = 2;
  }
  for (const part of parts.slice(index)) {
    const next = new Set<string>();
    for (const kind of kinds) {
      const gives = solidScriptMemberType(kind, part);
      if (gives !== null) next.add(/\(.+\)$/s.test(part) ? gives.replace(/ List$/, '') : gives);
    }
    if (next.size === 0 && kinds.length === 0) {
      // The part may name a kind of element itself, such as Faces in
      // Item.Faces.Mode: a member that gives that kind of list.
      const word = part.replace(/\s*\(.*\)$/s, '').toLowerCase();
      for (const members of Object.values(SOLID_SCRIPT_MEMBER_SET_DECLS))
        for (const [singular, decl] of Object.entries(members))
          if (decl.type.endsWith(' List') && (decl.plural.toLowerCase() === word || singular.toLowerCase() === word))
            next.add(/\(.*\)$/s.test(part) ? decl.type.replace(/ List$/, '') : decl.type);
    }
    kinds = [...next];
  }
  return kinds;
}

/**
 * Tells from the definitions whether a Set to a member is refused on every kind
 * its owner may hold: each kind declares the member and marks it read-only. A
 * kind that does not declare it is left to the run, as a Set to Positions works
 * through a list of faces that own the corners.
 *
 * @param kinds Kinds the owner may hold.
 * @param member Member name as written.
 * @returns The reason, or an empty string when a Set may write it or nothing
 *   tells the kind.
 */
export function solidScriptMemberSetRefusal(kinds: readonly string[], member: string): string {
  if (kinds.length === 0) return '';
  const states = kinds.map((kind) => solidScriptMemberSetState(kind, member));
  const refusals = states.flatMap((state) => (state.settable === false ? [state.reason] : []));
  return refusals.length === states.length ? (refusals[0] ?? '') : '';
}

/** All system values a script can read. */
const SOLID_SCRIPT_SYSTEM_ALL = [...SOLID_SCRIPT_SYSTEM_SELECTED, ...SOLID_SCRIPT_SYSTEM_GLOBALS];

/**
 * Tells from their definitions whether a Set to a system value itself is
 * refused: the system value is not marked setValue, such as [$Box.Size].
 *
 * @param name Name as written, with the $.
 * @returns The reason, or an empty string when a Set may replace it or it is no
 *   listed system value.
 */
export function solidScriptSystemSetRefusal(name: string): string {
  const text = name
    .trim()
    .replace(/^\[(.*)\]$/s, '$1')
    .trim();
  let key = text.toLowerCase();
  let value = SOLID_SCRIPT_SYSTEM_ALL.find((entry) => `$${entry.name}`.toLowerCase() === key);
  if (!value && text.includes('.')) {
    // A member after a built-in value that holds no elements, such as
    // [$Box.Position] or [$Box.Mode].
    key = text.slice(0, text.lastIndexOf('.')).toLowerCase();
    value = SOLID_SCRIPT_SYSTEM_ALL.find((entry) => `$${entry.name}`.toLowerCase() === key);
    if (value?.holdsElements) return '';
  }
  if (!value || value.setValue) return '';
  const settable = SOLID_SCRIPT_SYSTEM_ALL.filter((entry) => entry.setValue).map((entry) => `[$${entry.name}]`);
  return `[$${value.name}] is a built-in value and can only be read${settable.length > 0 ? `; a Set replaces only ${settable.join(', ')}` : ''}`;
}
