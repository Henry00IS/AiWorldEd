import { vi } from 'vitest';

/** Worklet nodes created since the last stub. */
export const createdWorklets: { port: { postMessage: ReturnType<typeof vi.fn> } }[] = [];

/** Yields so Freeverb worklet install promises can settle. */
export async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

/** Stubs global AudioWorkletNode for graph construction tests. */
export function stubAudioWorkletNode(): void {
  createdWorklets.length = 0;
  vi.stubGlobal(
    'AudioWorkletNode',
    class {
      port = { postMessage: vi.fn() };
      connect = vi.fn();
      constructor() {
        createdWorklets.push(this);
      }
    },
  );
}

/**
 * Builds a minimal AudioContext double for Freeverb construction.
 *
 * @returns Mock context with Web Audio factories.
 */
export function createMockAudioContext() {
  const makeParam = (value = 0) => ({
    value,
    setTargetAtTime: vi.fn(),
    setValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  });
  const makeGain = () => ({
    gain: makeParam(1),
    connect: vi.fn(),
    disconnect: vi.fn(),
  });
  const panner = {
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
  };
  const context = {
    sampleRate: 48000,
    currentTime: 0,
    destination: {},
    listener: {
      positionX: { value: 0 },
      positionY: { value: 0 },
      positionZ: { value: 0 },
      forwardX: { value: 0 },
      forwardY: { value: 0 },
      forwardZ: { value: -1 },
      upX: { value: 0 },
      upY: { value: 1 },
      upZ: { value: 0 },
    },
    audioWorklet: {
      addModule: vi.fn(async () => undefined),
    },
    createGain: vi.fn(makeGain),
    createBiquadFilter: vi.fn(),
    createDelay: vi.fn(),
    createConvolver: vi.fn(),
    createBuffer: vi.fn(),
    createPanner: vi.fn(() => panner),
  };
  return context;
}
