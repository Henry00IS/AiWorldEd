import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { VrComfortFeature } from '@/vr/comfort/vr_comfort_feature.js';
import { VrComfortSettings } from '@/vr/comfort/vr_comfort_settings.js';
import {
  VR_COMFORT_VIGNETTE_FULL_SPEED,
  VR_COMFORT_VIGNETTE_START_SPEED,
  vrComfortVignetteTarget,
} from '@/vr/comfort/vr_comfort_vignette.js';
import type { VrLocomotion } from '@/vr/locomotion/vr_locomotion.js';
import type { PlayerHelperLayer } from '@/player/player_helper_layer.js';
import type { VrFrameContext } from '@/vr/vr_feature.js';

/**
 * Builds the comfort feature on a body moving at a set velocity.
 *
 * @param settings Comfort settings.
 * @returns Feature, body velocity, helpers and camera.
 */
function comfortBuild(settings: VrComfortSettings) {
  const velocity = new THREE.Vector3();
  const locomotion = {
    body: { getBodyMotion: () => ({ velocity }) },
    moveDirectionSet: vi.fn(),
  } as unknown as VrLocomotion;
  const helpers = new THREE.Group();
  const layer: PlayerHelperLayer = { helperAdd: (o) => helpers.add(o), helperRemove: (o) => helpers.remove(o) };
  const camera = new THREE.PerspectiveCamera();
  const feature = new VrComfortFeature(locomotion, layer, settings, camera);
  const run = (frames: number) => {
    for (let frame = 0; frame < frames; frame++) feature.update({ deltaSeconds: 1 / 90 } as VrFrameContext);
  };
  return { feature, velocity, helpers, camera, run };
}

describe('VrComfortFeature', () => {
  it('maps artificial speed to vignette closing between the start and full speeds', () => {
    expect(vrComfortVignetteTarget(0)).toBe(0);
    expect(vrComfortVignetteTarget(VR_COMFORT_VIGNETTE_START_SPEED)).toBe(0);
    expect(vrComfortVignetteTarget(VR_COMFORT_VIGNETTE_FULL_SPEED)).toBe(1);
    expect(vrComfortVignetteTarget(50)).toBe(1);
  });

  it('stays open while off, closes in quickly with stick speed when on and opens again after stopping', () => {
    const settings = new VrComfortSettings(null);
    const { feature, velocity, helpers, camera, run } = comfortBuild(settings);
    const mesh = helpers.getObjectByName('VR Comfort Vignette');
    expect(camera.layers.isEnabled(1) && camera.layers.isEnabled(2)).toBe(true);
    expect(mesh?.layers.isEnabled(0)).toBe(false);
    velocity.set(4, 0, 0);
    run(30);
    expect(feature.getVignetteStrength()).toBe(0);
    expect(mesh?.visible).toBe(false);
    settings.vignetteSet(true);
    run(30);
    expect(feature.getVignetteStrength()).toBeGreaterThan(0.9);
    expect(mesh?.visible).toBe(true);
    velocity.set(0, 0, 0);
    run(9);
    expect(feature.getVignetteStrength()).toBeGreaterThan(0.6);
    run(200);
    expect(feature.getVignetteStrength()).toBe(0);
    expect(mesh?.visible).toBe(false);
    feature.dispose();
    expect(helpers.children).toHaveLength(0);
    expect(camera.layers.isEnabled(1)).toBe(false);
  });

  it('counts falls and grapple pulls at half weight', () => {
    const settings = new VrComfortSettings(null);
    settings.vignetteSet(true);
    const { feature, velocity, run } = comfortBuild(settings);
    velocity.set(0, -2 * VR_COMFORT_VIGNETTE_START_SPEED, 0);
    run(60);
    expect(feature.getVignetteStrength()).toBe(0);
    feature.dispose();
  });
});

describe('VrComfortFeature move direction', () => {
  it('hands the stick direction choice to the locomotion', () => {
    const settings = new VrComfortSettings(null);
    const { feature, run } = comfortBuild(settings);
    settings.moveDirectionSet('hand');
    run(1);
    const locomotion = (feature as unknown as { locomotion: { moveDirectionSet: ReturnType<typeof vi.fn> } })
      .locomotion;
    expect(locomotion.moveDirectionSet).toHaveBeenLastCalledWith('hand');
    feature.dispose();
  });
});
