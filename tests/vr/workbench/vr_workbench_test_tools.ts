import { vi, type Mock } from 'vitest';
import * as THREE from 'three';
import { VR_HAND_INDEX_TIP, VR_HAND_JOINT_COUNT } from '@/vr/hands/vr_hand_joints.js';
import type { VrHand } from '@/vr/hands/vr_hand.js';
import type { VrPointerClickListener } from '@/vr/pointer/vr_pointer_feature.js';
import type { VrToolgunLaser } from '@/vr/workbench/vr_toolgun_feature.js';
import type { VrWorkbenchTool, VrWorkbenchToolKind } from '@/vr/workbench/vr_workbench_tool.js';

/**
 * Puts every joint of a hand at one point (a tracked hand curled into it).
 *
 * @param hand Hand.
 * @param point World point.
 */
export function vrHandAt(hand: VrHand, point: THREE.Vector3): void {
  for (let joint = 0; joint < VR_HAND_JOINT_COUNT; joint++) hand.pose.jointSet(joint, point, 0.008);
  hand.pose.source = 'tracked';
}

/**
 * Moves a hand far away except its index tip.
 *
 * @param hand Hand.
 * @param tip Index tip.
 */
export function vrIndexAt(hand: VrHand, tip: THREE.Vector3): void {
  vrHandAt(hand, new THREE.Vector3(0, 5, 0));
  hand.pose.jointSet(VR_HAND_INDEX_TIP, tip, 0.008);
}

/**
 * Builds a test tool with a spied run.
 *
 * @param category Category.
 * @param label Label.
 * @param kind Kind.
 * @returns Tool.
 */
export function vrTestTool(category: string, label: string, kind: VrWorkbenchToolKind = 'action'): VrWorkbenchTool {
  return { id: `${category}/${label}`, category, label, kind, run: vi.fn(), isEnabled: () => true };
}

/**
 * Builds a stand-in editing laser for the toolgun; an aimed click lands at a
 * given distance.
 *
 * @param hit Where aimed clicks land (meters), or null for a miss.
 * @returns Laser with a spied click request.
 */
export function vrTestLaser(hit: number | null = null): VrToolgunLaser & { aimClickRequest: Mock } {
  return {
    emitter: null,
    carrier: null,
    suppressClicks: false,
    clickListener: null,
    aimClickRequest: vi.fn((listener: VrPointerClickListener) => listener(hit, false)),
  };
}
