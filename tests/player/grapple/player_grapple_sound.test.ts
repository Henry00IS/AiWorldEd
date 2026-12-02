import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { audioEffectSoftReverb } from '@/audio/effect/audio_effect_soft_reverb.js';
import { audioSpatialBus } from '@/audio/spatial/audio_spatial_bus.js';
import { PLAYER_GRAPPLE_VOLUME } from '@/player/grapple/player_grapple_constants.js';
import { PlayerGrappleSound } from '@/player/grapple/player_grapple_sound.js';

describe('PlayerGrappleSound', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps the own beam at 60% of the first version, without pan compensation', () => {
    expect(PLAYER_GRAPPLE_VOLUME.own).toBe(0.27);
    expect(PLAYER_GRAPPLE_VOLUME.others).toBeCloseTo(0.162 * Math.SQRT2, 10);
  });

  it('routes the own beam into the speakers and the reverb without a panner', () => {
    const audio = fakeAudio();
    const sound = new PlayerGrappleSound(() => audio.context);
    sound.hook();
    expect(audio.createdPanners).toHaveLength(0);
    expect(audio.spatial).not.toHaveBeenCalled();
    const output = audio.nodes.find((node) => node.kind === 'gain' && node.connectedTo.includes(audio.destination));
    expect(output).toBeDefined();
    expect(output?.connectedTo).toContain(audio.wet);
    expect(output?.gainValue).toBe(0.27);
    sound.dispose();
  });

  it('builds its output silently when warmed, so the first hook only plays', () => {
    const audio = fakeAudio();
    const sound = new PlayerGrappleSound(() => audio.context);
    sound.warm();
    const output = audio.nodes.find((node) => node.kind === 'gain' && node.connectedTo.includes(audio.destination));
    expect(output).toBeDefined();
    expect(audio.nodes.some((node) => node.kind === 'oscillator')).toBe(false);
    const nodesBefore = audio.nodes.length;
    sound.hook();
    expect(
      audio.nodes.filter((node) => node.kind === 'gain' && node.connectedTo.includes(audio.destination)),
    ).toHaveLength(1);
    expect(audio.nodes.length).toBeGreaterThan(nodesBefore);
    sound.dispose();
  });

  it('places a remote beam smoothly in the world and ignores a non-finite hand', () => {
    const audio = fakeAudio();
    const sound = new PlayerGrappleSound(() => audio.context, PLAYER_GRAPPLE_VOLUME.others, true);
    sound.place(new THREE.Vector3(3, 1, 2));
    sound.hook();
    expect(audio.createdPanners).toHaveLength(1);
    expect(audio.spatial).toHaveBeenCalled();
    const last = audio.spatial.mock.calls.at(-1)?.[2] as { smooth?: boolean; sourcePosition: THREE.Vector3 };
    expect(last.smooth).toBe(true);
    expect(last.sourcePosition.x).toBe(3);
    audio.spatial.mockClear();
    sound.place(new THREE.Vector3(Number.NaN, 1, 2));
    expect(audio.spatial).not.toHaveBeenCalled();
    sound.dispose();
  });
});

/** A wiring double for one Web Audio node. */
interface FakeNode {
  kind: string;
  context: AudioContext;
  connectedTo: unknown[];
  gainValue: number;
  connect: (next: unknown) => unknown;
  disconnect: () => void;
  start: () => void;
  stop: () => void;
  frequency: { setTargetAtTime: ReturnType<typeof vi.fn>; exponentialRampToValueAtTime: ReturnType<typeof vi.fn> };
  gain: {
    setTargetAtTime: ReturnType<typeof vi.fn>;
    setValueAtTime: ReturnType<typeof vi.fn>;
    linearRampToValueAtTime: ReturnType<typeof vi.fn>;
    exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
    cancelScheduledValues: ReturnType<typeof vi.fn>;
  };
  onended: (() => void) | null;
}

/**
 * Builds a context and constructor stubs that record wiring.
 *
 * @returns Fake audio graph.
 */
function fakeAudio(): {
  context: AudioContext;
  nodes: FakeNode[];
  destination: FakeNode;
  wet: FakeNode;
  createdPanners: unknown[];
  spatial: ReturnType<typeof vi.spyOn>;
} {
  const nodes: FakeNode[] = [];
  const context = { currentTime: 0, destination: null as unknown } as unknown as AudioContext;
  const make = (kind: string, options?: { gain?: number }): FakeNode => {
    const node: FakeNode = {
      kind,
      context,
      connectedTo: [],
      gainValue: options?.gain ?? 1,
      connect: (next: unknown) => {
        node.connectedTo.push(next);
        return next;
      },
      disconnect: () => undefined,
      start: () => undefined,
      stop: () => undefined,
      frequency: { setTargetAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
      gain: {
        setTargetAtTime: vi.fn(),
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
        cancelScheduledValues: vi.fn(),
      },
      onended: null,
    };
    nodes.push(node);
    return node;
  };
  const destination = make('destination');
  Object.assign(context, { destination });
  const wet = make('wet');
  vi.spyOn(audioEffectSoftReverb, 'getWetSendInput').mockReturnValue(wet as unknown as AudioNode);
  const createdPanners: unknown[] = [];
  vi.spyOn(audioSpatialBus, 'createSourcePanner').mockImplementation(() => {
    const panner = make('panner');
    createdPanners.push(panner);
    return panner as unknown as PannerNode;
  });
  const spatial = vi.spyOn(audioSpatialBus, 'placeSourcePanner').mockImplementation(() => undefined);
  vi.stubGlobal(
    'GainNode',
    class {
      constructor(_context: AudioContext, options?: { gain?: number }) {
        return make('gain', options);
      }
    },
  );
  vi.stubGlobal(
    'OscillatorNode',
    class {
      constructor(_context: AudioContext) {
        return make('oscillator');
      }
    },
  );
  vi.stubGlobal(
    'BiquadFilterNode',
    class {
      constructor(_context: AudioContext) {
        return make('filter');
      }
    },
  );
  return { context, nodes, destination, wet, createdPanners, spatial };
}
