import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BuilderCsgMesh } from '@/csg/builder_csg_mesh.js';
import { CsgOperation } from '@/csg/csg_operation.js';
import { CsgBooleanWorkerClient } from '@/csg/worker/csg_boolean_worker_client.js';
import { CsgBooleanWorkerFake } from './csg_boolean_worker_fake.js';

/**
 * Takes the polygons of a box placed in the world.
 *
 * @param size Edge length.
 * @param x World x position.
 * @returns Box polygons.
 */
function boxPolygons(size: number, x: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size));
  mesh.position.x = x;
  mesh.updateMatrixWorld(true);
  return new BuilderCsgMesh().meshToPolygons(mesh);
}

describe('CsgBooleanWorkerClient', () => {
  it('answers with the worker result', async () => {
    const fake = new CsgBooleanWorkerFake();
    const client = new CsgBooleanWorkerClient(() => fake.asWorker());
    expect(client.isAvailable()).toBe(true);
    const reply = await client.operate(boxPolygons(2, 0), boxPolygons(1, 1), CsgOperation.UNION);
    expect(reply?.positions?.length).toBeGreaterThan(0);
    expect(fake.requests).toBe(1);
  });

  it('is unavailable where a worker cannot start', () => {
    const client = new CsgBooleanWorkerClient(() => {
      throw new Error('no workers here');
    });
    expect(client.isAvailable()).toBe(false);
  });

  it('answers null and drops a worker that errors', async () => {
    const fake = new CsgBooleanWorkerFake('error');
    const client = new CsgBooleanWorkerClient(() => fake.asWorker());
    const reply = await client.operate(boxPolygons(2, 0), boxPolygons(1, 1), CsgOperation.SUBTRACT);
    expect(reply).toBeNull();
    expect(fake.terminated).toBe(true);
    expect(client.isAvailable()).toBe(false);
  });

  it('answers null and drops a worker that stays silent', async () => {
    const fake = new CsgBooleanWorkerFake('silent');
    const client = new CsgBooleanWorkerClient(() => fake.asWorker(), 5);
    const reply = await client.operate(boxPolygons(2, 0), boxPolygons(1, 1), CsgOperation.INTERSECT);
    expect(reply).toBeNull();
    expect(client.isAvailable()).toBe(false);
  });
});
