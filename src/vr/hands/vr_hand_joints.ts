/** The 25 WebXR hand joints, in the order of the WebXR Hand Input spec. */
export const VR_HAND_JOINT_NAMES: readonly XRHandJoint[] = [
  'wrist',
  'thumb-metacarpal',
  'thumb-phalanx-proximal',
  'thumb-phalanx-distal',
  'thumb-tip',
  'index-finger-metacarpal',
  'index-finger-phalanx-proximal',
  'index-finger-phalanx-intermediate',
  'index-finger-phalanx-distal',
  'index-finger-tip',
  'middle-finger-metacarpal',
  'middle-finger-phalanx-proximal',
  'middle-finger-phalanx-intermediate',
  'middle-finger-phalanx-distal',
  'middle-finger-tip',
  'ring-finger-metacarpal',
  'ring-finger-phalanx-proximal',
  'ring-finger-phalanx-intermediate',
  'ring-finger-phalanx-distal',
  'ring-finger-tip',
  'pinky-finger-metacarpal',
  'pinky-finger-phalanx-proximal',
  'pinky-finger-phalanx-intermediate',
  'pinky-finger-phalanx-distal',
  'pinky-finger-tip',
];

/** Number of hand joints. */
export const VR_HAND_JOINT_COUNT = VR_HAND_JOINT_NAMES.length;

/** Index of the wrist joint. */
export const VR_HAND_WRIST = 0;

/** Index of the thumb tip. */
export const VR_HAND_THUMB_TIP = 4;

/** Index of the index finger tip. */
export const VR_HAND_INDEX_TIP = 9;

/** Index of the middle finger's knuckle (the palm's far end). */
export const VR_HAND_MIDDLE_PROXIMAL = 11;

/** The five fingertips, thumb first. */
export const VR_HAND_TIPS: readonly number[] = [4, 9, 14, 19, 24];

/** The four fingers' tips (no thumb), used to tell a fist. */
export const VR_HAND_FINGER_TIPS: readonly number[] = [9, 14, 19, 24];

/**
 * Parent of each joint along its finger (the wrist is its own parent; the
 * metacarpals hang off the wrist). Bones are drawn from parent to joint.
 */
export const VR_HAND_JOINT_PARENTS: readonly number[] = [
  0, 0, 1, 2, 3, 0, 5, 6, 7, 8, 0, 10, 11, 12, 13, 0, 15, 16, 17, 18, 0, 20, 21, 22, 23,
];

/** Joints that start a bone (every joint but the wrist). */
export const VR_HAND_BONE_COUNT = VR_HAND_JOINT_COUNT - 1;
