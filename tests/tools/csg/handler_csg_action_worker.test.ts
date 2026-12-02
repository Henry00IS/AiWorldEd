import { beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CommandStack } from '@/commands/command_stack.js';
import { CsgOperation } from '@/csg/csg_operation.js';
import { CsgBooleanWorkerClient } from '@/csg/worker/csg_boolean_worker_client.js';
import { ManagerSelection } from '@/selection/object/manager_selection.js';
import { HandlerCsgAction } from '@/tools/csg/handler_csg_action.js';
import { utilsEdgesPositionsBuild, utilsEdgesPositionsCached } from '@/utils/utils_edges_positions_cache.js';
import { CsgBooleanWorkerFake, type CsgBooleanWorkerFakeMode } from '../../csg/worker/csg_boolean_worker_fake.js';

/**
 * Waits until the handler has committed or dropped its job.
 *
 * @param handler Handler.
 * @returns Promise resolved once the handler is idle.
 */
async function workerAnswerWait(handler: HandlerCsgAction): Promise<void> {
  for (let attempt = 0; attempt < 200 && handler.isBooleanWorking(); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

/**
 * Creates a regular content mesh.
 *
 * @param name Mesh name.
 * @param size Edge length.
 * @returns Mesh.
 */
function regularMesh(name: string, size: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshStandardMaterial());
  mesh.name = name;
  return mesh;
}

describe('HandlerCsgAction with a boolean worker', () => {
  let world: THREE.Group;
  let selection: ManagerSelection;
  let commandStack: CommandStack;
  let meshA: THREE.Mesh;
  let meshB: THREE.Mesh;
  let statuses: string[];

  /**
   * Creates a handler whose worker is a fake.
   *
   * @param mode Fake worker behaviour.
   * @returns Handler.
   */
  function handlerCreate(mode: CsgBooleanWorkerFakeMode): HandlerCsgAction {
    const fake = new CsgBooleanWorkerFake(mode);
    const handler = new HandlerCsgAction(
      world,
      commandStack,
      selection,
      new CsgBooleanWorkerClient(() => fake.asWorker(), 20),
    );
    handler.setShowStatus((message) => statuses.push(message));
    return handler;
  }

  beforeEach(() => {
    world = new THREE.Group();
    selection = new ManagerSelection();
    commandStack = new CommandStack(16);
    meshA = regularMesh('House', 2);
    meshB = regularMesh('Door', 1);
    meshB.position.set(1, 0.25, 0);
    world.add(meshA, meshB);
    selection.setSelection([meshA, meshB]);
    statuses = [];
  });

  it('keeps the frame free and commits the result when the worker answers', async () => {
    const handler = handlerCreate('answer');
    handler.runBoolean(CsgOperation.SUBTRACT);
    expect(handler.isBooleanWorking()).toBe(true);
    expect(commandStack.getUndoCount()).toBe(0);
    handler.runBoolean(CsgOperation.UNION);
    expect(statuses).toContain('CSG Is Still Working');
    await workerAnswerWait(handler);
    expect(handler.isBooleanWorking()).toBe(false);
    expect(commandStack.getUndoCount()).toBe(1);
    const result = selection.getAllSelectedObjectsAsArray()[0];
    expect(result?.name).toBe('House');
    expect(result?.parent).toBe(world);
    expect(meshA.parent).toBeNull();
    const size = new THREE.Box3().setFromObject(result ?? new THREE.Object3D()).getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(2, 4);
    const geometry = result instanceof THREE.Mesh ? result.geometry : new THREE.BufferGeometry();
    const seeded = Array.from(utilsEdgesPositionsCached(geometry, 1));
    const rebuilt = Array.from(utilsEdgesPositionsBuild(geometry, 1));
    expect(seeded.length).toBe(rebuilt.length);
    seeded.forEach((value, index) => expect(value).toBeCloseTo(rebuilt[index] ?? Infinity, 4));
  });

  it('drops the result when a mesh moved while the worker was busy', async () => {
    const handler = handlerCreate('answer');
    handler.runBoolean(CsgOperation.UNION);
    meshB.position.y += 0.5;
    await workerAnswerWait(handler);
    expect(commandStack.getUndoCount()).toBe(0);
    expect(meshA.parent).toBe(world);
    expect(statuses.at(-1)).toContain('Canceled');
  });

  it('runs on the main thread when the worker fails', async () => {
    const handler = handlerCreate('error');
    handler.runBoolean(CsgOperation.INTERSECT);
    await workerAnswerWait(handler);
    expect(handler.isBooleanWorking()).toBe(false);
    expect(commandStack.getUndoCount()).toBe(1);
  });
});
