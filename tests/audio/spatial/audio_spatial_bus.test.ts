import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { AudioSpatialBus } from '@/audio/spatial/audio_spatial_bus.js';
import { AUDIO_LISTENER_SMOOTHING } from '@/audio/spatial/audio_listener_camera_sync.js';

describe('AudioSpatialBus', () => {
  it('dims and muffles an occluded lasting source after its panner and clears it on a 2D view', () => {
    const context = createMockAudioContext(true);
    const bus = new AudioSpatialBus();
    const camera = new THREE.PerspectiveCamera();
    camera.updateMatrixWorld(true);
    const panner = bus.createSourcePanner(context as unknown as AudioContext);
    const filter = context.filters[0];
    const gain = context.gains.at(-1);
    expect(panner.connect).toHaveBeenCalledWith(filter);
    bus.placeSourcePanner(context as unknown as AudioContext, panner, {
      mode: 'spatial3d',
      camera,
      sourcePosition: new THREE.Vector3(4, 1, 0),
      occlusion: { gain: 0.2, cutoffHz: 800 },
    });
    expect(filter?.type).toBe('lowpass');
    expect(filter?.frequency.setValueAtTime).toHaveBeenLastCalledWith(800, 0);
    expect(gain?.gain.setValueAtTime).toHaveBeenLastCalledWith(0.2, 0);
    bus.placeSourcePanner(context as unknown as AudioContext, panner, {
      mode: 'mono',
      camera: null,
      sourcePosition: new THREE.Vector3(4, 1, 0),
      occlusion: { gain: 0.2, cutoffHz: 800 },
    });
    expect(filter?.frequency.setValueAtTime).toHaveBeenLastCalledWith(20000, 0);
    expect(gain?.gain.setValueAtTime).toHaveBeenLastCalledWith(1, 0);
  });

  it('builds dry and wet mix paths and reuses them for the same context', () => {
    const context = createMockAudioContext();
    const bus = new AudioSpatialBus();
    const dryA = bus.getDryMixInput(context as unknown as AudioContext);
    const dryB = bus.getDryMixInput(context as unknown as AudioContext);
    const wetA = bus.getWetMixInput(context as unknown as AudioContext);
    const wetB = bus.getWetMixInput(context as unknown as AudioContext);
    expect(dryA).toBe(dryB);
    expect(wetA).toBe(wetB);
    expect(dryA).not.toBe(wetA);
    expect(context.createPanner).toHaveBeenCalledTimes(1);
    expect(context.createGain).toHaveBeenCalled();
  });

  it('uses equalpower for both spatial3d and mono (no HRTF pitch warp)', () => {
    const context = createMockAudioContext();
    const bus = new AudioSpatialBus();
    bus.getDryMixInput(context as unknown as AudioContext);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 5, 10);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    bus.prepareForPlayback(context as unknown as AudioContext, {
      mode: 'spatial3d',
      camera,
      sourcePosition: new THREE.Vector3(3, 0, 0),
    });
    expect(context.lastPanner?.panningModel).toBe('equalpower');
    bus.prepareForPlayback(context as unknown as AudioContext, {
      mode: 'mono',
      camera: null,
      sourcePosition: new THREE.Vector3(0, 0, 0),
    });
    expect(context.lastPanner?.panningModel).toBe('equalpower');
  });

  it('snaps a one-shot source with setValueAtTime and glides a lasting source', () => {
    const context = createMockAudioContext();
    const bus = new AudioSpatialBus();
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 0, 0);
    camera.updateMatrixWorld(true);
    const panner = bus.createSourcePanner(context as unknown as AudioContext);
    bus.placeSourcePanner(context as unknown as AudioContext, panner, {
      mode: 'spatial3d',
      camera,
      sourcePosition: new THREE.Vector3(4, 1, 0),
    });
    expect(panner.positionX.setValueAtTime).toHaveBeenCalled();
    expect(panner.positionX.setTargetAtTime).not.toHaveBeenCalled();
    vi.mocked(panner.positionX.setValueAtTime).mockClear();
    vi.mocked(panner.positionX.cancelScheduledValues).mockClear();
    bus.placeSourcePanner(context as unknown as AudioContext, panner, {
      mode: 'spatial3d',
      camera,
      sourcePosition: new THREE.Vector3(5, 1, 0),
      smooth: true,
    });
    expect(panner.positionX.setTargetAtTime).toHaveBeenCalled();
    const glide = vi.mocked(panner.positionX.setTargetAtTime).mock.calls[0];
    expect(glide?.[0]).toBeCloseTo(5, 5);
    expect(glide?.[2]).toBe(AUDIO_LISTENER_SMOOTHING);
  });

  it('does not write a non-finite panner position', () => {
    const context = createMockAudioContext();
    const bus = new AudioSpatialBus();
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 0, 0);
    camera.updateMatrixWorld(true);
    const panner = bus.createSourcePanner(context as unknown as AudioContext);
    bus.placeSourcePanner(context as unknown as AudioContext, panner, {
      mode: 'spatial3d',
      camera,
      sourcePosition: new THREE.Vector3(Number.NaN, 1, 0),
    });
    expect(panner.positionX.setValueAtTime).not.toHaveBeenCalled();
    expect(panner.positionX.setTargetAtTime).not.toHaveBeenCalled();
    expect(panner.positionX.cancelScheduledValues).not.toHaveBeenCalled();
  });
});

/**
 * Builds a minimal AudioContext double for spatial bus tests.
 *
 * @param withFilter When true, the context can also create low-pass filters.
 * @returns Mock context with panner factories.
 */
function createMockAudioContext(withFilter = false) {
  const makeParam = (value = 0) => ({
    value,
    setTargetAtTime: vi.fn(),
    setValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  });
  const makeGain = () => {
    const gain = { gain: makeParam(1), connect: vi.fn() };
    context.gains.push(gain);
    return gain;
  };
  const makePanner = () => ({
    panningModel: 'equalpower',
    distanceModel: 'inverse',
    refDistance: 1,
    maxDistance: 10000,
    rolloffFactor: 1,
    coneInnerAngle: 360,
    coneOuterAngle: 360,
    coneOuterGain: 0,
    positionX: makeParam(0),
    positionY: makeParam(0),
    positionZ: makeParam(0),
    connect: vi.fn(),
  });
  const listener = {
    positionX: { value: 0 },
    positionY: { value: 0 },
    positionZ: { value: 0 },
    forwardX: { value: 0 },
    forwardY: { value: 0 },
    forwardZ: { value: -1 },
    upX: { value: 0 },
    upY: { value: 1 },
    upZ: { value: 0 },
  };
  const context = {
    currentTime: 0,
    destination: {},
    listener,
    lastPanner: null as ReturnType<typeof makePanner> | null,
    createGain: vi.fn(makeGain),
    filters: [] as { type: string; frequency: ReturnType<typeof makeParam>; connect: () => void }[],
    gains: [] as ReturnType<typeof makeGain>[],
    ...(withFilter
      ? {
          createBiquadFilter: vi.fn(() => {
            const filter = { type: 'allpass', frequency: makeParam(350), connect: vi.fn() };
            context.filters.push(filter);
            return filter;
          }),
        }
      : {}),
    createPanner: vi.fn(() => {
      const panner = makePanner();
      context.lastPanner = panner;
      return panner;
    }),
  };
  return context;
}
