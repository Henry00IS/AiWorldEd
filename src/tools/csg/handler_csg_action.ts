import { modifierVolumeIs } from '@/modifier/volume/modifier_volume_is.js';
import * as THREE from 'three';
import { CommandStack } from '@/commands/command_stack.js';
import { CommandMeshCsgBoolean } from '@/tools/csg/commands/command_mesh_csg_boolean.js';
import { BuilderCsgMesh } from '@/csg/builder_csg_mesh.js';
import { CsgBooleanOps } from '@/csg/csg_boolean_ops.js';
import { CsgOperation } from '@/csg/csg_operation.js';
import type { CsgBooleanWireReply } from '@/csg/worker/csg_boolean_wire.js';
import { CsgBooleanWorkerClient } from '@/csg/worker/csg_boolean_worker_client.js';
import { csgMeshBooleanEdgesSeed } from '@/tools/csg/csg_mesh_boolean_edges.js';
import {
  csgMeshBooleanJobIsCurrent,
  csgMeshBooleanOperandStamp,
  type CsgMeshBooleanJob,
} from '@/tools/csg/csg_mesh_boolean_job.js';
import { SolidBrushVisual } from '@/solid/model/solid_brush_visual.js';
import { SolidModel } from '@/solid/model/solid_model.js';
import { ManagerSelection } from '@/selection/object/manager_selection.js';
import { hierarchyNameAllocator } from '@/utils/utils_hierarchy_name_allocator.js';

/**
 * Coordinates mesh CSG boolean actions from the toolbar menu. Only regular
 * content meshes are eligible — solid brushes and solid model results use the
 * solid-model CSG pipeline instead. The boolean runs in a worker when one is
 * available and the result is committed when it returns; otherwise it runs on
 * the main thread at once.
 */
export class HandlerCsgAction {
  private worldObject: THREE.Group;
  private commandStack: CommandStack;
  private selectionManager: ManagerSelection;
  private booleanOps: CsgBooleanOps;
  private meshBuilder: BuilderCsgMesh;
  private workerClient: CsgBooleanWorkerClient;
  private runningJob: CsgMeshBooleanJob | null;
  private syncViewports: (() => void) | null;
  private refreshOutliner: (() => void) | null;
  private showStatus: ((message: string) => void) | null;

  /**
   * Creates a CSG action handler.
   *
   * @param worldObject The scene world root.
   * @param commandStack The undo stack.
   * @param selectionManager The selection manager.
   * @param workerClient Runs booleans off the main thread when it can.
   */
  constructor(
    worldObject: THREE.Group,
    commandStack: CommandStack,
    selectionManager: ManagerSelection,
    workerClient: CsgBooleanWorkerClient = new CsgBooleanWorkerClient(),
  ) {
    this.worldObject = worldObject;
    this.commandStack = commandStack;
    this.selectionManager = selectionManager;
    this.booleanOps = new CsgBooleanOps();
    this.meshBuilder = new BuilderCsgMesh();
    this.workerClient = workerClient;
    this.runningJob = null;
    this.syncViewports = null;
    this.refreshOutliner = null;
    this.showStatus = null;
  }

  /**
   * Sets the viewport sync callback.
   *
   * @param callback The callback to invoke after CSG changes.
   */
  setSyncViewports(callback: () => void): void {
    this.syncViewports = callback;
  }

  /**
   * Sets the outliner refresh callback.
   *
   * @param callback The callback to invoke after CSG changes.
   */
  setRefreshOutliner(callback: () => void): void {
    this.refreshOutliner = callback;
  }

  /**
   * Sets the status message callback.
   *
   * @param callback The status callback.
   */
  setShowStatus(callback: (message: string) => void): void {
    this.showStatus = callback;
  }

  /**
   * Returns whether mesh CSG can run on the current selection. Requires at
   * least two regular content meshes and no solid brushes or solid model result
   * meshes in the selection.
   *
   * @returns True when Union/Subtract/Intersect may run.
   */
  canRunMeshBoolean(): boolean {
    const selected = this.selectionManager.getAllSelectedObjectsAsArray();
    if (selected.length < 2) return false;
    return selected.every((mesh) => this.isRegularMeshBooleanTarget(mesh));
  }

  /**
   * Whether a boolean is running off the main thread.
   *
   * @returns True until its result is committed or dropped.
   */
  isBooleanWorking(): boolean {
    return this.runningJob !== null;
  }

  /**
   * Runs a boolean operation on the first two selected regular meshes. No-ops
   * when the selection includes solid brushes or solid results, or while a
   * boolean is still working. The result keeps the primary mesh name (first
   * selection; the base for subtract).
   *
   * @param operation The CSG operation to run.
   */
  runBoolean(operation: CsgOperation): void {
    if (this.runningJob !== null) {
      this.emitStatus('CSG Is Still Working');
      return;
    }
    const selected = this.selectionManager.getAllSelectedObjectsAsArray();
    if (!this.validateMeshBooleanSelection(selected)) return;
    const meshA = selected[0]!;
    const meshB = selected[1]!;
    if (this.workerClient.isAvailable()) {
      this.runBooleanInWorker(meshA, meshB, operation);
      return;
    }
    this.runBooleanOnMainThread(meshA, meshB, operation);
  }

  /**
   * Runs a boolean on the main thread and commits it.
   *
   * @param meshA Primary mesh.
   * @param meshB Secondary mesh.
   * @param operation The CSG operation.
   */
  private runBooleanOnMainThread(meshA: THREE.Mesh, meshB: THREE.Mesh, operation: CsgOperation): void {
    const resultName = resolveMeshCsgResultName(meshA);
    const result = this.booleanOps.operate(meshA, meshB, operation, resultName);
    if (!result) {
      this.emitStatus('CSG produced empty geometry');
      return;
    }
    this.commitBooleanResult(meshA, meshB, result, resultName, operation);
  }

  /**
   * Takes both meshes' polygons and hands the boolean to the worker.
   *
   * @param meshA Primary mesh.
   * @param meshB Secondary mesh.
   * @param operation The CSG operation.
   */
  private runBooleanInWorker(meshA: THREE.Mesh, meshB: THREE.Mesh, operation: CsgOperation): void {
    meshA.updateMatrixWorld(true);
    meshB.updateMatrixWorld(true);
    const polygonsA = this.meshBuilder.meshToPolygons(meshA);
    const polygonsB = this.meshBuilder.meshToPolygons(meshB);
    if (polygonsA.length === 0 || polygonsB.length === 0) {
      this.emitStatus('CSG produced empty geometry');
      return;
    }
    const job = this.jobCreate(meshA, meshB, operation, [...polygonsA, ...polygonsB]);
    this.runningJob = job;
    this.emitStatus(`CSG ${operation} Working`);
    void this.workerClient.operate(polygonsA, polygonsB, operation).then((reply) => this.jobFinish(job, reply));
  }

  /**
   * Describes a boolean about to run in the worker.
   *
   * @param meshA Primary mesh.
   * @param meshB Secondary mesh.
   * @param operation The CSG operation.
   * @param sources Polygons of A then B.
   * @returns Running job.
   */
  private jobCreate(
    meshA: THREE.Mesh,
    meshB: THREE.Mesh,
    operation: CsgOperation,
    sources: CsgMeshBooleanJob['sources'],
  ): CsgMeshBooleanJob {
    return {
      operation,
      resultName: resolveMeshCsgResultName(meshA),
      color: this.booleanOps.extractMeshColor(meshA),
      sources,
      operandA: csgMeshBooleanOperandStamp(meshA),
      operandB: csgMeshBooleanOperandStamp(meshB),
    };
  }

  /**
   * Builds the result of a finished worker job when both meshes are unchanged,
   * then commits it on a later task so a frame can be drawn in between; a
   * failed worker runs the boolean on the main thread instead.
   *
   * @param job Finished job.
   * @param reply Worker result, or null when the worker failed.
   */
  private jobFinish(job: CsgMeshBooleanJob, reply: CsgBooleanWireReply | null): void {
    if (!this.jobIsStillCurrent(job)) return;
    if (reply === null || reply.triangleSourceSlots === null) {
      this.runningJob = null;
      this.runBooleanOnMainThread(job.operandA.mesh, job.operandB.mesh, job.operation);
      return;
    }
    const result = this.jobResultBuild(job, reply);
    if (result === null) return;
    setTimeout(() => this.jobResultCommit(job, result), 0);
  }

  /**
   * Ends a job whose meshes were moved, edited or deleted while it ran.
   *
   * @param job Running job.
   * @returns True when the job may go on.
   */
  private jobIsStillCurrent(job: CsgMeshBooleanJob): boolean {
    if (csgMeshBooleanJobIsCurrent(job, this.worldObject)) return true;
    this.runningJob = null;
    this.emitStatus('CSG Canceled: The Meshes Changed While It Was Working');
    return false;
  }

  /**
   * Builds the result mesh from worker triangles, normals and edges.
   *
   * @param job Finished job.
   * @param reply Worker result.
   * @returns Result mesh, or null when the result is empty.
   */
  private jobResultBuild(job: CsgMeshBooleanJob, reply: CsgBooleanWireReply): THREE.Mesh | null {
    const positions = reply.positions;
    if (positions === null || reply.triangleSourceSlots === null || positions.length === 0) {
      this.runningJob = null;
      this.emitStatus('CSG produced empty geometry');
      return null;
    }
    const mappings = this.meshBuilder.surfaceMappingsOfTriangles(job.sources, reply.triangleSourceSlots);
    const result = this.meshBuilder.trianglesToMesh(positions, mappings, job.color, job.resultName, reply.normals);
    csgMeshBooleanEdgesSeed(result, reply.edges);
    return result;
  }

  /**
   * Commits a built result when both meshes are still unchanged.
   *
   * @param job Finished job.
   * @param result Result mesh.
   */
  private jobResultCommit(job: CsgMeshBooleanJob, result: THREE.Mesh): void {
    if (!this.jobIsStillCurrent(job)) return;
    this.runningJob = null;
    this.commitBooleanResult(job.operandA.mesh, job.operandB.mesh, result, job.resultName, job.operation);
  }

  /**
   * Validates selection for mesh CSG and emits a status when invalid.
   *
   * @param selected Current selection.
   * @returns True when mesh CSG may proceed.
   */
  private validateMeshBooleanSelection(selected: THREE.Mesh[]): boolean {
    if (selected.length < 2) {
      this.emitStatus('CSG needs two regular meshes — Shift+click or Ctrl+click to multi-select');
      return false;
    }
    return this.rejectSolidSelectionIfPresent(selected);
  }

  /**
   * Rejects selections that include solid brushes or solid result meshes.
   *
   * @param selected Current selection.
   * @returns False when solid content blocks mesh CSG.
   */
  private rejectSolidSelectionIfPresent(selected: THREE.Mesh[]): boolean {
    if (selected.some((mesh) => SolidBrushVisual.isBrushObject(mesh))) {
      this.emitStatus('Mesh CSG is not available for solid brushes — use Solid Brush ops in Properties');
      return false;
    }
    if (selected.some((mesh) => SolidModel.isResultMesh(mesh))) {
      this.emitStatus('Mesh CSG is not available for solid model results — edit brushes instead');
      return false;
    }
    return true;
  }

  /**
   * Returns whether a mesh is a regular content object for mesh CSG.
   *
   * @param mesh Candidate mesh.
   * @returns True when the mesh is not a solid brush or solid result.
   */
  private isRegularMeshBooleanTarget(mesh: THREE.Mesh): boolean {
    if (SolidBrushVisual.isBrushObject(mesh)) return false;
    if (SolidModel.isResultMesh(mesh)) return false;
    if (modifierVolumeIs(mesh)) return false;
    return true;
  }

  /**
   * Pushes the boolean command and selects the result mesh.
   *
   * @param meshA First source mesh.
   * @param meshB Second source mesh.
   * @param result Result mesh.
   * @param resultName Result display name.
   * @param operation Operation used for status text.
   */
  private commitBooleanResult(
    meshA: THREE.Mesh,
    meshB: THREE.Mesh,
    result: THREE.Mesh,
    resultName: string,
    operation: CsgOperation,
  ): void {
    const command = new CommandMeshCsgBoolean(meshA, meshB, result, this.worldObject);
    this.commandStack.push(command);
    this.selectionManager.selectObject(result);
    this.syncViewports?.();
    this.refreshOutliner?.();
    this.emitStatus(`CSG ${operation} created ${resultName}`);
  }

  /**
   * Emits a status message when a callback is registered.
   *
   * @param message The message text.
   */
  private emitStatus(message: string): void {
    if (this.showStatus) {
      this.showStatus(message);
    }
  }
}

/**
 * Resolves the display name for a mesh CSG result from the primary operand.
 * Empty primary names fall back to a fresh hierarchy allocation.
 *
 * @param primaryMesh First selected mesh (base for subtract).
 * @returns Name for the result mesh.
 */
export function resolveMeshCsgResultName(primaryMesh: THREE.Mesh): string {
  const primaryName = primaryMesh.name.trim();
  if (primaryName.length > 0) {
    return primaryName;
  }
  return hierarchyNameAllocator.allocate('Object');
}
