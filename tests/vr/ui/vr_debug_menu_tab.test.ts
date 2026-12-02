import { describe, expect, it, vi } from 'vitest';
import { VrDebugMenuTab, vrDebugMenuRenderLabels, vrDebugMenuStatsRows } from '@/vr/ui/vr_debug_menu_tab.js';
import { VR_RENDER_QUEST, VrRenderSettings } from '@/vr/session/vr_render_settings.js';
import { VrSystem } from '@/vr/vr_system.js';
import type { VrSystemHost } from '@/vr/vr_system_host.js';
import { VR_SUPPORT_MESSAGES } from '@/vr/session/vr_session_support.js';
import { vrHandArmDebug } from '@/vr/hands/vr_hand_arm_debug.js';
import { VrComfortSettings } from '@/vr/comfort/vr_comfort_settings.js';

/**
 * Builds a VR system whose window has no WebXR.
 *
 * @returns System.
 */
function systemWithoutXr(): VrSystem {
  const host = {
    targetWindow: { navigator: {}, isSecureContext: true } as unknown as Window,
    playerSystem: () => ({ getIsPlaying: () => false }),
    perspectiveViewport: () => ({}),
    showStatusMessage: vi.fn(),
  } as unknown as VrSystemHost;
  return new VrSystem(host);
}

describe('VrDebugMenuTab', () => {
  it('shows the button, the availability and the controls', async () => {
    const system = systemWithoutXr();
    const tab = new VrDebugMenuTab(system);
    tab.show();
    await Promise.resolve();
    await Promise.resolve();
    const text = tab.element.textContent ?? '';
    expect(text).toContain('Start VR');
    expect(text).toContain(VR_SUPPORT_MESSAGES.no_webxr);
    expect(text).toContain('Snap turn 45°');
    expect(tab.status()).toBe(VR_SUPPORT_MESSAGES.no_webxr);
    tab.dispose();
  });

  it('reports a refused start under the buttons', async () => {
    const system = systemWithoutXr();
    const tab = new VrDebugMenuTab(system);
    tab.show();
    const button = [...tab.element.querySelectorAll('button')].find((item) => item.textContent === 'Start VR');
    button?.click();
    await Promise.resolve();
    expect(tab.element.textContent).toContain(VR_SUPPORT_MESSAGES.no_webxr);
    expect(system.getLastError()).toBe(VR_SUPPORT_MESSAGES.no_webxr);
    tab.hide();
  });
});

describe('VrDebugMenuTab comfort', () => {
  it('switches the comfort vignette, off by default, and shows its state', () => {
    const comfort = new VrComfortSettings(null);
    const tab = new VrDebugMenuTab(systemWithoutXr(), comfort);
    tab.show();
    const button = () =>
      [...tab.element.querySelectorAll('button')].find((item) => item.textContent?.startsWith('Comfort'));
    expect(button()?.textContent).toBe('Comfort Vignette: Off');
    button()?.click();
    expect(comfort.isVignetteOn()).toBe(true);
    expect(button()?.textContent).toBe('Comfort Vignette: On');
    tab.dispose();
  });
});

describe('VrDebugMenuTab full arms', () => {
  it('switches the guessed full arms for debugging, off by default', () => {
    const tab = new VrDebugMenuTab(systemWithoutXr(), new VrComfortSettings(null));
    tab.show();
    const button = () =>
      [...tab.element.querySelectorAll('button')].find((item) => item.textContent?.startsWith('Full Arms'));
    expect(button()?.textContent).toBe('Full Arms: Off');
    button()?.click();
    expect(vrHandArmDebug.isFullArm).toBe(true);
    expect(button()?.textContent).toBe('Full Arms: On');
    button()?.click();
    expect(vrHandArmDebug.isFullArm).toBe(false);
    tab.dispose();
  });
});

describe('vrDebugMenuStatsRows', () => {
  it('formats the frame figures', () => {
    const rows = vrDebugMenuStatsRows(
      {
        framesPerSecond: 89.6,
        frameWorkMaxMilliseconds: 9.25,
        frameWorkAverageMilliseconds: 4,
        deferredWorkMaxMilliseconds: 31,
        slowFrames: 2,
      },
      3,
    );
    expect(rows[0]?.[1]).toBe('89.6 fps');
    expect(rows.find((row) => row[0] === 'Over Budget')?.[1]).toBe('2');
    expect(rows.find((row) => row[0] === 'Deferred Queue')?.[1]).toBe('3');
  });

  it('labels and cycles the headset render choices, and the Quest preset restores them', () => {
    expect(vrDebugMenuRenderLabels(VR_RENDER_QUEST)).toEqual(['Foveation: High', 'Resolution: 100%', 'Refresh: 72 Hz']);
    const render = new VrRenderSettings(null);
    const tab = new VrDebugMenuTab(systemWithoutXr(), new VrComfortSettings(null), render);
    tab.show();
    const button = (text: string): HTMLButtonElement | undefined =>
      [...tab.element.querySelectorAll('button')].find((each) => each.textContent?.startsWith(text));
    button('Foveation')?.click();
    button('Resolution')?.click();
    button('Refresh')?.click();
    expect(render.get()).toEqual({ foveation: 0, framebufferScale: 1.2, refreshRate: 90 });
    expect(button('Refresh')?.textContent).toBe('Refresh: 90 Hz');
    button('Quest Preset')?.click();
    expect(render.get()).toEqual(VR_RENDER_QUEST);
    tab.dispose();
  });
});
