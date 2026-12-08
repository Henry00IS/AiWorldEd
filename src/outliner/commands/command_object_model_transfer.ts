import type * as THREE from 'three';
import type { UndoCommand } from '@/commands/command_undo.js';
import { SolidModel } from '@/solid/model/solid_model.js';
import { SolidHierarchyModelTransfer } from '@/solid/model/hierarchy/solid_hierarchy_model_transfer.js';
import { SolidHierarchyTransferFidelity } from '@/solid/model/hierarchy/solid_hierarchy_transfer_fidelity.js';
import { CommandObjectReparent } from './command_object_reparent.js';
import type { ReparentMove } from './command_object_objects_reparent.js';

/** One move of a transfer batch with the solids it leaves and enters. */
interface CommandObjectModelTransferStep {
  /** World-transform-preserving reparent of the subtree root. */
  reparent: CommandObjectReparent;
  /** Moved subtree root. */
  object: THREE.Object3D;
  /** Solid that owned the subtree before the move, or null outside solids. */
  source: SolidModel | null;
  /** Solid whose tree receives the subtree, or null outside solids. */
  target: SolidModel | null;
  /** Exact poses, compensated geometry and texture frames of both sides. */
  fidelity: SolidHierarchyTransferFidelity;
}

/**
 * Undoable batch reparent of solid subtrees (brushes, CSG groups, generators
 * and modifier volumes) where at least one move enters another solid model.
 * Moves of modifier volumes into or out of solid trees may share the batch.
 * Each subtree keeps its world placement and its objects, so selection and
 * names survive; its brushes change owner with their ids, operations and
 * surfaces, and every face keeps the texture coordinates it rendered with.
 * Execute and undo each recompile only the solids involved, so one Ctrl+Z
 * restores the whole batch exactly.
 */
export class CommandObjectModelTransfer implements UndoCommand {
  private readonly steps: CommandObjectModelTransferStep[];
  private executed = false;
  private settled = false;

  /**
   * Creates a transfer from ordered moves whose objects and parents all sit in
   * solid model trees.
   *
   * @param moves Objects and destinations in the order they should apply.
   */
  constructor(moves: readonly ReparentMove[]) {
    this.steps = moves.map((move) => CommandObjectModelTransfer.stepCreate(move));
  }

  /**
   * Returns whether a move leaves its solid model for another one.
   *
   * @param move Candidate move.
   * @returns True when the object and the destination belong to different
   *   solids.
   */
  static crossesModels(move: ReparentMove): boolean {
    const source = SolidModel.fromObject(move.object);
    const target = SolidModel.fromObject(move.newParent);
    return source !== null && target !== null && source !== target;
  }

  /**
   * Builds the step of one move.
   *
   * @param move Move to wrap.
   * @returns The step.
   */
  private static stepCreate(move: ReparentMove): CommandObjectModelTransferStep {
    const source = SolidModel.fromObject(move.object);
    const target = SolidModel.fromObject(move.newParent);
    const reparent = new CommandObjectReparent(move.object, move.newParent, move.insertBefore);
    const fidelity = new SolidHierarchyTransferFidelity(move.object, source, target);
    return { reparent, object: move.object, source, target, fidelity };
  }

  /** Moves every subtree into its destination and recompiles the solids. */
  execute(): void {
    if (this.executed) return;
    const transfer = new SolidHierarchyModelTransfer();
    for (const step of this.steps) {
      this.stepExecute(step);
      transfer.ownershipMove(step.object, step.source, step.target);
    }
    transfer.refresh();
    this.executed = true;
    this.settled = true;
  }

  /**
   * Reparents one subtree: the first time it settles the compensation that
   * keeps the subtree looking the same, later times it restores that exact
   * result.
   *
   * @param step Step to apply.
   */
  private stepExecute(step: CommandObjectModelTransferStep): void {
    if (this.settled) {
      step.reparent.execute();
      step.fidelity.applyAfter();
      return;
    }
    step.fidelity.capture();
    step.reparent.execute();
    step.fidelity.settle();
  }

  /** Moves every subtree back in reverse order and recompiles the solids. */
  undo(): void {
    if (!this.executed) return;
    const transfer = new SolidHierarchyModelTransfer();
    for (let index = this.steps.length - 1; index >= 0; index--) {
      const step = this.steps[index];
      if (!step) continue;
      step.reparent.undo();
      step.fidelity.applyBefore();
      transfer.ownershipMove(step.object, step.target, step.source);
    }
    transfer.refresh();
    this.executed = false;
  }

  /**
   * Returns how many objects this command moves.
   *
   * @returns Number of moves.
   */
  getMoveCount(): number {
    return this.steps.length;
  }
}
