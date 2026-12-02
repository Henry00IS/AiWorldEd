import * as THREE from 'three';
import { VR_HAND_JOINT_NAMES } from '@/vr/hands/vr_hand_joints.js';
import { VrHandPose } from '@/vr/hands/vr_hand_pose.js';
import { VrHandPoseProcedural } from '@/vr/hands/vr_hand_pose_procedural.js';
import { VrHandSlot, type VrHandedness } from '@/vr/input/vr_hand_slot.js';
import { vrInputValuesIdle } from '@/vr/input/vr_input_hand.js';

/** A hand space as three.js fills it for finger tracking: one group per joint. */
export type VrTestHandSpace = THREE.Group & { joints: Partial<Record<XRHandJoint, THREE.Group>> };

/**
 * Builds a hand space whose joints sit on a resting hand (tracking space).
 *
 * @param handedness Hand.
 * @returns Hand space.
 */
export function vrTestHandSpace(handedness: VrHandedness): VrTestHandSpace {
  const builder = new VrHandPoseProcedural();
  const pose = new VrHandPose();
  const grip = new THREE.Matrix4().makeTranslation(handedness === 'left' ? -0.2 : 0.2, 1.1, -0.35);
  for (let frame = 0; frame < 30; frame++) builder.build(handedness, vrInputValuesIdle(), grip, 1 / 72, pose);
  const space = Object.assign(new THREE.Group(), { joints: {} }) as VrTestHandSpace;
  VR_HAND_JOINT_NAMES.forEach((name, index) => {
    const joint = new THREE.Group();
    joint.position.fromArray(pose.positions, index * 3);
    space.joints[name] = joint;
    space.add(joint);
  });
  return space;
}

/**
 * Builds a slot that can switch between a controller and finger tracking, the
 * way a headset hands them over.
 *
 * @param handedness Hand.
 * @returns Slot, its hand space and switches.
 */
export function vrTestTrackedSlot(handedness: VrHandedness): {
  slot: VrHandSlot;
  space: VrTestHandSpace;
  useHands: () => void;
  useController: () => void;
  lose: () => void;
} {
  const space = vrTestHandSpace(handedness);
  const spaces = { ray: new THREE.Group(), grip: new THREE.Group(), hand: space };
  const slot = new VrHandSlot(handedness, spaces);
  const hands = { hand: {}, handedness } as unknown as XRInputSource;
  const controller = { handedness, gamepad: { buttons: [], axes: [] } } as unknown as XRInputSource;
  return {
    slot,
    space,
    useHands: () => slot.bind(hands, spaces),
    useController: () => slot.bind(controller, spaces),
    lose: () => slot.bind(null, null),
  };
}
