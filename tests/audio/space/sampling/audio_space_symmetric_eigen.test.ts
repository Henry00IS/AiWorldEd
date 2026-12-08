import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { writeSymmetricEigenvalues } from '@/audio/space/sampling/audio_space_symmetric_eigen.js';

describe('writeSymmetricEigenvalues', () => {
  it('returns diagonal entries in ascending order', () => {
    const target = [0, 0, 0];
    writeSymmetricEigenvalues(9, 1, 4, 0, 0, 0, target);
    expect(target).toEqual([1, 4, 9]);
  });

  it('recovers the eigenvalues of a rotated matrix', () => {
    const rotation = new THREE.Matrix3().setFromMatrix4(
      new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.4, 1.1, -0.7)),
    );
    const diagonal = new THREE.Matrix3().set(2, 0, 0, 0, 5, 0, 0, 0, 11);
    const matrix = rotation.clone().multiply(diagonal).multiply(rotation.clone().transpose());
    const e = matrix.elements;
    const target = [0, 0, 0];
    writeSymmetricEigenvalues(e[0]!, e[4]!, e[8]!, e[3]!, e[6]!, e[7]!, target);
    expect(target[0]).toBeCloseTo(2, 6);
    expect(target[1]).toBeCloseTo(5, 6);
    expect(target[2]).toBeCloseTo(11, 6);
  });

  it('stays finite and non-negative for zero and repeated eigenvalues', () => {
    const target = [0, 0, 0];
    writeSymmetricEigenvalues(0, 0, 0, 0, 0, 0, target);
    expect(target).toEqual([0, 0, 0]);
    writeSymmetricEigenvalues(3, 3, 3, 0, 0, 0, target);
    target.forEach((value) => expect(value).toBeCloseTo(3, 9));
  });
});
