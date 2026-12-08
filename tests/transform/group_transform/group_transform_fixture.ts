import * as THREE from 'three';

/** Local pose of one group in a parent chain. */
export interface GroupTransformPose {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
}

/** A named chain of nested group poses, outermost first. */
export interface GroupTransformChain {
  name: string;
  poses: GroupTransformPose[];
  /** True when every scale in the chain is uniform (rotation stays rigid). */
  uniformScale: boolean;
}

/**
 * Builds a pose record.
 *
 * @param position Local position.
 * @param rotation Local Euler XYZ rotation in radians.
 * @param scale Local scale.
 * @returns Pose record.
 */
function groupTransformPose(
  position: [number, number, number],
  rotation: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1],
): GroupTransformPose {
  return { position, rotation, scale };
}

/**
 * Returns the group chains every group-transform regression test runs through:
 * moved (like the loupy window group), uniformly scaled, non-uniformly scaled,
 * rotated plus non-uniformly scaled, and three levels of nesting.
 *
 * @returns Chains, outermost group first.
 */
export function groupTransformChains(): GroupTransformChain[] {
  return [
    { name: 'moved', poses: [groupTransformPose([-107, 0, 39])], uniformScale: true },
    { name: 'uniform scale', poses: [groupTransformPose([3, -2, 5], [0, 0, 0], [2, 2, 2])], uniformScale: true },
    { name: 'non-uniform scale', poses: [groupTransformPose([4, 1, -6], [0, 0, 0], [2, 0.5, 3])], uniformScale: false },
    {
      name: 'rotation plus scale',
      poses: [groupTransformPose([-5, 2, 7], [0.3, 0.7, -0.4], [1.5, 0.75, 2.5])],
      uniformScale: false,
    },
    {
      name: 'rotation plus uniform scale',
      poses: [groupTransformPose([6, -3, 2], [-0.6, 0.2, 1.1], [1.75, 1.75, 1.75])],
      uniformScale: true,
    },
    {
      name: 'three levels nested',
      poses: [
        groupTransformPose([10.75, 0, -6.5], [0, 0.9, 0]),
        groupTransformPose([-2, 3, 1], [0.4, 0, -0.25], [2, 2, 2]),
        groupTransformPose([1.5, -0.5, 4], [0, Math.PI / 2, 0], [1, 1.5, 0.5]),
      ],
      uniformScale: false,
    },
    {
      name: 'three levels nested uniform',
      poses: [
        groupTransformPose([10.75, 0, -6.5], [0, 0.9, 0]),
        groupTransformPose([-2, 3, 1], [0.4, 0, -0.25], [2, 2, 2]),
        groupTransformPose([1.5, -0.5, 4], [0.2, -0.7, 0.3], [0.5, 0.5, 0.5]),
      ],
      uniformScale: true,
    },
  ];
}

/**
 * Builds the nested groups of a chain under a fresh scene.
 *
 * @param chain Chain to build.
 * @returns Scene and innermost group.
 */
export function groupTransformBuildChain(chain: GroupTransformChain): {
  scene: THREE.Scene;
  innermost: THREE.Object3D;
} {
  const scene = new THREE.Scene();
  let parent: THREE.Object3D = scene;
  chain.poses.forEach((pose) => {
    const group = new THREE.Group();
    group.position.set(...pose.position);
    group.rotation.set(...pose.rotation);
    group.scale.set(...pose.scale);
    parent.add(group);
    parent = group;
  });
  return { scene, innermost: parent };
}

/**
 * Creates a box mesh whose geometry is off its origin (like a clipped brush)
 * with a brush-style size scale, placed inside a parent.
 *
 * @param parent Parent group.
 * @param localPosition Local position under the parent.
 * @returns The mesh.
 */
export function groupTransformCreateBrushMesh(parent: THREE.Object3D, localPosition: THREE.Vector3): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  geometry.translate(0.25, -0.125, 0.375);
  const mesh = new THREE.Mesh(geometry);
  mesh.scale.set(2, 3, 1.5);
  mesh.position.copy(localPosition);
  parent.add(mesh);
  mesh.updateWorldMatrix(true, false);
  return mesh;
}

/**
 * Returns a mesh's vertices in world space.
 *
 * @param mesh Mesh to read.
 * @returns World positions of every geometry vertex.
 */
export function groupTransformWorldVertices(mesh: THREE.Mesh): THREE.Vector3[] {
  mesh.updateWorldMatrix(true, false);
  const positions = mesh.geometry.getAttribute('position');
  const vertices: THREE.Vector3[] = [];
  for (let index = 0; index < positions.count; index++) {
    vertices.push(new THREE.Vector3().fromBufferAttribute(positions, index).applyMatrix4(mesh.matrixWorld));
  }
  return vertices;
}

/**
 * Returns the smallest and largest projection of points onto a direction.
 *
 * @param points World points.
 * @param direction Unit direction.
 * @returns Min and max projection.
 */
export function groupTransformProjectionRange(
  points: THREE.Vector3[],
  direction: THREE.Vector3,
): { min: number; max: number } {
  const projections = points.map((point) => point.dot(direction));
  return { min: Math.min(...projections), max: Math.max(...projections) };
}
