import type { ModifierStackPath } from '@/modifier/stack/widgets/modifier_stack_path_record.js';
import type { PathEditOutcome, PathEditPicked } from '@/path/edit/path_edit_actions.js';
import { pathEditSelect } from '@/path/edit/path_edit_selection.js';
import type { GeneratorEditHost } from './generator_edit_host.js';
import { generatorPathPicked } from './generator_path_draw.js';

/** The path the path tools act on, and what is picked on it. */
export interface GeneratorPathTargeted {
  /** Path. */
  path: ModifierStackPath;
  /** Picked points and stretches; none acts on the whole path. */
  picked: PathEditPicked;
}

/**
 * Returns the path the path tools act on: the path with picked points or
 * stretches, else the path of a Path object being edited.
 *
 * @param host Edit host.
 * @returns Path, or null when no path is selected.
 */
export function generatorPathTargeted(host: GeneratorEditHost): GeneratorPathTargeted | null {
  const picked = generatorPathPicked(host);
  if (picked) return { path: picked.path, picked: picked.selection };
  const only = host.pathOnly() ? host.paths()[0] : undefined;
  return only ? { path: only, picked: { points: [], segments: [] } } : null;
}

/**
 * Returns whether a viewport click should keep editing a script's path: the
 * click is on another object while a path of a Solid Script is selected.
 *
 * @param host Edit host.
 * @param clientX Pointer client X.
 * @param clientY Pointer client Y.
 * @returns True when the path tools and the selection stay.
 */
export function generatorPathClickStays(host: GeneratorEditHost, clientX: number, clientY: number): boolean {
  return !host.pathOnly() && !!generatorPathPicked(host) && host.hitsOther(clientX, clientY);
}

/**
 * Keeps a path tool's change as one undo step and picks what it says.
 *
 * @param host Edit host.
 * @param path Path changed.
 * @param outcome Change, or null for none.
 * @returns True when there was a change.
 */
export function generatorPathOutcomeApply(
  host: GeneratorEditHost,
  path: ModifierStackPath,
  outcome: PathEditOutcome | null,
): boolean {
  if (!outcome) return false;
  host.pathWrite(path, outcome.path);
  host.changeEnd();
  pathEditSelect({ stepId: path.stepId, name: path.name, points: outcome.points, segments: outcome.segments });
  return true;
}

/**
 * Selects every point of the targeted path, or nothing on it.
 *
 * @param target Targeted path.
 * @param all True to select every point, false to select none.
 */
export function generatorPathSelectAll(target: GeneratorPathTargeted, all: boolean): void {
  const points = all ? target.path.path.points.map((_, index) => index) : [];
  pathEditSelect({ stepId: target.path.stepId, name: target.path.name, points, segments: [] });
}
