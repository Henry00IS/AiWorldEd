import { debugMenuNote, debugMenuRow, debugMenuTable, type DebugMenuTab } from '@/ui/debug_menu/debug_menu_tab.js';
import { DebugMenuScroll } from '@/ui/debug_menu/debug_menu_scroll.js';
import { styleFloatingPanelChromeButton } from '@/ui/floating_panel/panel_floating_title_bar.js';
import { ThemeCss } from '@/ui/theme/theme_ui_css_variables.js';
import type { VrFrameStatsSnapshot } from '@/vr/frame/vr_frame_stats.js';
import { vrComfortSettings, type VrComfortSettings } from '@/vr/comfort/vr_comfort_settings.js';
import { vrHandArmDebug } from '@/vr/hands/vr_hand_arm_debug.js';
import {
  VR_RENDER_FOVEATION_STEPS,
  VR_RENDER_QUEST,
  VR_RENDER_REFRESH_STEPS,
  VR_RENDER_SCALE_STEPS,
  vrRenderSettings,
  vrRenderStepNext,
  type VrRenderChoice,
  type VrRenderSettings,
} from '@/vr/session/vr_render_settings.js';
import { vrBreadcrumbs, type VrBreadcrumbs } from '@/vr/session/vr_breadcrumbs.js';
import { vrRawInputLog } from '@/vr/input/vr_raw_input_log.js';
import type { VrSafeStartMode } from '@/vr/session/vr_safe_start.js';
import { webglXrReadyIsOn, webglXrReadySet } from '@/viewports/webgl/webgl_xr_ready.js';
import type { VrSystem } from '@/vr/vr_system.js';
import { vrInputSettings, type VrInputSettings } from '@/vr/input/vr_input_settings.js';
import { VR_CONTROLS_HELP, VR_SIM_CONTROLS_HELP, type VrControlsHelpLine } from './vr_controls_help.js';
import { VR_INPUT_TEST_MILLISECONDS, vrInputTestLines } from './vr_input_test.js';

/** Raw input lines shown in the menu (Copy takes them all). */
const VR_DEBUG_MENU_RAW_LINES = 40;

/** Numeric column of the figure tables. */
const VR_TAB_NUMERIC = new Set([1]);

/**
 * Builds a Debug Menu button.
 *
 * @param text Label.
 * @param title Tooltip.
 * @param onClick Click handler.
 * @returns Button.
 */
function vrDebugMenuButton(text: string, title: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  button.title = title;
  styleFloatingPanelChromeButton(button);
  button.style.padding = '3px 10px';
  button.style.fontSize = '12px';
  button.addEventListener('click', onClick);
  return button;
}

/**
 * Builds a section title.
 *
 * @param text Title.
 * @returns Element.
 */
function vrDebugMenuTitle(text: string): HTMLElement {
  const title = document.createElement('div');
  title.textContent = text;
  title.style.margin = '10px 0 4px';
  title.style.fontSize = '11px';
  title.style.fontWeight = '600';
  title.style.color = ThemeCss.textColor;
  return title;
}

/**
 * Builds a controls table.
 *
 * @param lines Lines.
 * @returns Table.
 */
function vrDebugMenuHelpTable(lines: readonly VrControlsHelpLine[]): HTMLTableElement {
  const { table, body } = debugMenuTable(['Input', 'Action']);
  lines.forEach((line) =>
    debugMenuRow(body, [line.input, line.action]).cells[1]?.style.setProperty('white-space', 'normal'),
  );
  return table;
}

/**
 * Labels the headset render choices for the Debug Menu buttons.
 *
 * @param choice Choices.
 * @returns Foveation, resolution and refresh labels.
 */
export function vrDebugMenuRenderLabels(choice: Readonly<VrRenderChoice>): [string, string, string] {
  const names = ['Off', 'Low', 'Medium', 'High'];
  const step = VR_RENDER_FOVEATION_STEPS.indexOf(choice.foveation);
  const foveation = names[step] ?? `${Math.round(choice.foveation * 100)}%`;
  const refresh = choice.refreshRate === null ? 'Headset Default' : `${choice.refreshRate} Hz`;
  return [
    `Foveation: ${foveation}`,
    `Resolution: ${Math.round(choice.framebufferScale * 100)}%`,
    `Refresh: ${refresh}`,
  ];
}

/**
 * Formats the headset frame figures as table rows.
 *
 * @param stats Figures.
 * @param queued Editor frame callbacks waiting for the next deferred batch.
 * @param held Headset frames that held editor work back after heavy work.
 * @returns Label, value and note rows.
 */
export function vrDebugMenuStatsRows(
  stats: VrFrameStatsSnapshot,
  queued: number,
  held = 0,
): [string, string, string][] {
  return [
    ['Headset Frames', `${stats.framesPerSecond.toFixed(1)} fps`, 'Frames the headset asked for in the last second'],
    ['Frame Work', `${stats.frameWorkAverageMilliseconds.toFixed(2)} ms avg`, 'Body, hands, tools and the draw call'],
    ['Frame Work Max', `${stats.frameWorkMaxMilliseconds.toFixed(2)} ms`, 'Longest frame in the last second'],
    ['Over Budget', String(stats.slowFrames), 'Frames longer than the headset frame time'],
    [
      'Deferred Work Max',
      `${stats.deferredWorkMaxMilliseconds.toFixed(2)} ms`,
      'CSG rebuilds, toys, resizes between frames',
    ],
    ['Deferred Queue', String(queued), 'Editor frame callbacks waiting'],
    ['Held Back', String(held), 'Frames that held editor work back after a heavy job (spreads CSG rebuilds)'],
  ];
}

/**
 * The Debug Menu's VR tab: starts and stops VR, says whether a headset can be
 * used, shows headset frame timing while VR runs and lists the controls.
 */
export class VrDebugMenuTab implements DebugMenuTab {
  readonly label = 'VR';
  readonly element = document.createElement('div');
  private readonly body = document.createElement('div');
  private readonly scroll = new DebugMenuScroll(this.body, 10);
  private readonly toggleButton: HTMLButtonElement;
  private readonly simulateButton: HTMLButtonElement;
  private readonly vignetteButton: HTMLButtonElement;
  private readonly moveButton: HTMLButtonElement;
  private readonly armButton: HTMLButtonElement;
  private readonly renderButtons: HTMLButtonElement[];
  private readonly xrReadyButton = vrDebugMenuButton(
    '',
    'Create the editor view ready for a headset at page load (applies after a reload). Helps PC VR (SteamVR) show the first frame; may wake the VR runtime when the editor opens.',
    () => this.xrReadyClick(),
  );
  private readonly safeButtons: Record<VrSafeStartMode, HTMLButtonElement> = {
    three: vrDebugMenuButton(
      '',
      'Minimal headset session to find a headset problem: three.js draws the scene, nothing else runs (no workbench, warm-up, hand tracking or layers; 75% eye buffer)',
      () => this.safeClick('three'),
    ),
    raw: vrDebugMenuButton(
      '',
      'Plainest headset session: clears the view to a pulsing blue with plain WebGL, without three.js. If even this stays black, the problem lies in the browser or the VR runtime',
      () => this.safeClick('raw'),
    ),
  };
  private unsubscribe: (() => void) | null = null;
  private readonly inputTest = document.createElement('pre');
  private inputTestTimer: ReturnType<typeof setInterval> | null = null;
  private readonly dominantButton = vrDebugMenuButton(
    'Dominant Hand: Right',
    'The hand with the laser, toolgun, teleport and turn; the other hand walks, jumps and grapples',
    () => this.input.dominantSet(this.input.getDominant() === 'right' ? 'left' : 'right'),
  );
  private readonly gesturesButton = vrDebugMenuButton(
    'Finger Gestures On Controllers: Off',
    'Let pinch and fist act on finger-tracking controllers (Index Knuckles) too; off: only buttons act, fingers just move the hand',
    () => this.input.controllerGesturesSet(!this.input.isControllerGesturesOn()),
  );
  private readonly rawLog = document.createElement('pre');
  private readonly rawLogButton = vrDebugMenuButton(
    'Raw Input Log: Off',
    'Record every change of every controller button, touch and axis, and where the editor sent it (a new recording clears the old one)',
    () => vrRawInputLog.recordingSet(!vrRawInputLog.isRecording()),
  );
  private readonly rawCopyButton = vrDebugMenuButton(
    'Copy Raw Input Log',
    'Copy the whole raw input log and the VR steps to the clipboard',
    () => void this.rawCopy(),
  );
  private readonly toolgunGripButton = vrDebugMenuButton(
    'Toolgun Grip: Toggle',
    'Toggle: a squeeze takes the toolgun, it stays in the hand, the next squeeze puts it back; hold: it stays only while the grip is held',
    () => this.input.toolgunGripSet(this.input.getToolgunGrip() === 'toggle' ? 'hold' : 'toggle'),
  );

  /**
   * Creates the tab.
   *
   * @param system VR system.
   * @param comfort Comfort settings.
   * @param render Headset render choices.
   * @param crumbs Start-up trail of the last VR start.
   * @param input Controller choices (dominant hand, gestures).
   */
  constructor(
    private readonly system: VrSystem,
    private readonly comfort: VrComfortSettings = vrComfortSettings,
    private readonly render: VrRenderSettings = vrRenderSettings,
    private readonly crumbs: VrBreadcrumbs = vrBreadcrumbs,
    private readonly input: VrInputSettings = vrInputSettings,
  ) {
    this.element.style.cssText = 'flex:1;min-height:0;min-width:0;display:flex;flex-direction:column';
    this.body.style.padding = '6px 10px 10px';
    this.element.appendChild(this.scroll.host);
    this.toggleButton = vrDebugMenuButton('Start VR', 'Enter or leave VR with a connected headset', () =>
      this.toggleClick(),
    );
    this.simulateButton = vrDebugMenuButton(
      'Start Simulator',
      'Try VR without a headset: the perspective viewport becomes the headset view, keyboard and mouse the controllers',
      () => this.simulateClick(),
    );
    this.vignetteButton = vrDebugMenuButton(
      'Comfort Vignette: Off',
      'Narrow the view while the stick or the grapple moves you (helps against motion sickness)',
      () => this.comfort.vignetteSet(!this.comfort.isVignetteOn()),
    );
    this.moveButton = vrDebugMenuButton(
      'Stick Walks: Where You Look',
      'What the left stick walks toward: where your head looks, or where the left controller points',
      () => this.comfort.moveDirectionSet(this.comfort.getMoveDirection() === 'hand' ? 'head' : 'hand'),
    );
    this.armButton = vrDebugMenuButton(
      'Full Arms: Off',
      'Debug: draw a guessed full arm to an estimated shoulder instead of the short sleeve',
      () => this.armClick(),
    );
    this.renderButtons = this.renderButtonsBuild();
  }

  /**
   * Builds the headset render buttons: the Quest preset, then foveation,
   * resolution and refresh rate, each cycling through its steps.
   *
   * @returns Buttons.
   */
  private renderButtonsBuild(): HTMLButtonElement[] {
    const render = this.render;
    const choice = (): Readonly<VrRenderChoice> => render.get();
    return [
      vrDebugMenuButton(
        'Quest Preset',
        'High foveation, 100% resolution, 72 Hz: the most frame time on a standalone headset',
        () => render.set(VR_RENDER_QUEST),
      ),
      vrDebugMenuButton('', 'Fixed foveation: lower resolution at the lens edges (cheapest GPU saving)', () =>
        render.set({ foveation: vrRenderStepNext(VR_RENDER_FOVEATION_STEPS, choice().foveation) }),
      ),
      vrDebugMenuButton('', 'Eye buffer resolution (applies when VR next starts)', () =>
        render.set({ framebufferScale: vrRenderStepNext(VR_RENDER_SCALE_STEPS, choice().framebufferScale) }),
      ),
      vrDebugMenuButton('', 'Display refresh rate to ask the headset for (the nearest it offers)', () =>
        render.set({ refreshRate: vrRenderStepNext(VR_RENDER_REFRESH_STEPS, choice().refreshRate) }),
      ),
    ];
  }

  /** Labels and enables the safe start buttons for the current state. */
  private safeButtonsRefresh(): void {
    const running = this.system.safe.getMode();
    const labels: Record<VrSafeStartMode, string> = { three: 'Safe VR Start', raw: 'Raw WebXR Test' };
    (['three', 'raw'] as const).forEach((mode) => {
      const button = this.safeButtons[mode];
      button.textContent = running === mode ? `Stop ${labels[mode]}` : labels[mode];
      button.disabled = this.system.getState() !== 'idle' || (running !== null && running !== mode);
    });
  }

  /**
   * Starts or stops a safe session (inside the click, as browsers require).
   *
   * @param mode Safe start mode.
   */
  private safeClick(mode: VrSafeStartMode): void {
    if (this.system.safe.getMode() === mode) this.system.safe.stop();
    else void this.system.safe.start(mode);
  }

  /** Switches the "VR-ready view" choice (applies after a reload). */
  private xrReadyClick(): void {
    webglXrReadySet(!webglXrReadyIsOn());
    this.refresh();
  }

  /** Switches the guessed full arms (debug). */
  private armClick(): void {
    vrHandArmDebug.isFullArm = !vrHandArmDebug.isFullArm;
    this.refresh();
  }

  /** Starts listening and builds the contents. */
  show(): void {
    if (!this.unsubscribe) {
      const stopSystem = this.system.subscribe(() => this.refresh());
      const stopComfort = this.comfort.subscribe(() => this.refresh());
      const stopRender = this.render.subscribe(() => this.refresh());
      const stopInput = this.input.subscribe(() => this.refresh());
      const stopRaw = vrRawInputLog.subscribe(() => this.refresh());
      this.unsubscribe = () => (stopSystem(), stopComfort(), stopRender(), stopInput(), stopRaw());
    }
    this.inputTestStart();
    this.scroll.bind();
    if (this.system.getSupport() === null) void this.system.supportCheck();
    this.refresh();
  }

  /** Stops listening and drops the contents. */
  hide(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (this.inputTestTimer !== null) clearInterval(this.inputTestTimer);
    this.inputTestTimer = null;
    this.body.replaceChildren();
    this.scroll.unbind();
  }

  /** Labels the input choice buttons. */
  private inputButtonsRefresh(): void {
    this.dominantButton.textContent = `Dominant Hand: ${this.input.getDominant() === 'left' ? 'Left' : 'Right'}`;
    this.gesturesButton.textContent = `Finger Gestures On Controllers: ${this.input.isControllerGesturesOn() ? 'On' : 'Off'}`;
    this.toolgunGripButton.textContent = `Toolgun Grip: ${this.input.getToolgunGrip() === 'hold' ? 'Hold' : 'Toggle'}`;
    this.rawLogButton.textContent = `Raw Input Log: ${vrRawInputLog.isRecording() ? 'Recording' : 'Off'}`;
  }

  /** Copies the raw input log and the VR steps to the clipboard. */
  private async rawCopy(): Promise<void> {
    const text = [...vrRawInputLog.read(), '', ...this.crumbs.read()].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      this.rawCopyButton.textContent = 'Copied';
    } catch {
      this.rawCopyButton.textContent = 'Copy Failed: Select The Text Instead';
    }
  }

  /**
   * Builds the Raw Input Log section.
   *
   * @returns Title, buttons and the newest lines.
   */
  private rawLogBuild(): HTMLElement[] {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:2px 0 4px';
    this.rawCopyButton.textContent = 'Copy Raw Input Log';
    row.append(this.rawLogButton, this.rawCopyButton);
    this.rawLogUpdate();
    return [vrDebugMenuTitle('Raw Input Log (Every Button Change And Where It Went)'), row, this.rawLog];
  }

  /** Writes the newest raw input lines into the readout. */
  private rawLogUpdate(): void {
    const lines = vrRawInputLog.read();
    const hint = vrRawInputLog.isRecording() ? 'Recording: press buttons in the headset.' : 'Off.';
    this.rawLog.textContent = lines.length === 0 ? hint : lines.slice(-VR_DEBUG_MENU_RAW_LINES).join('\n');
  }

  /** Rebuilds the contents. */
  refresh(): void {
    this.toggleButton.textContent = this.toggleLabel();
    this.toggleButton.disabled = this.system.getState() === 'starting';
    this.simulateButton.textContent = this.isSimulating() ? 'Stop Simulator' : 'Start Simulator';
    this.simulateButton.disabled = this.system.getState() !== 'idle' && !this.isSimulating();
    this.vignetteButton.textContent = `Comfort Vignette: ${this.comfort.isVignetteOn() ? 'On' : 'Off'}`;
    this.moveButton.textContent = `Stick Walks: ${this.comfort.getMoveDirection() === 'hand' ? 'Where The Left Hand Points' : 'Where You Look'}`;
    this.armButton.textContent = `Full Arms: ${vrHandArmDebug.isFullArm ? 'On' : 'Off'}`;
    this.inputButtonsRefresh();
    this.safeButtonsRefresh();
    this.xrReadyButton.textContent = `VR-Ready View: ${webglXrReadyIsOn() ? 'On' : 'Off'} (after reload)`;
    vrDebugMenuRenderLabels(this.render.get()).forEach((label, index) => {
      const button = this.renderButtons[index + 1];
      if (button) button.textContent = label;
    });
    this.body.replaceChildren(...this.sectionsBuild());
    this.scroll.sync();
  }

  /**
   * Status bar line.
   *
   * @returns Text.
   */
  status(): string {
    if (this.system.getState() !== 'running') return this.system.getSupport()?.message ?? 'Checking for a headset…';
    const stats = this.system.getRuntime()?.stats.snapshot();
    return stats ? `VR running · ${stats.framesPerSecond.toFixed(0)} fps` : 'VR running';
  }

  /** Stops listening. */
  dispose(): void {
    this.hide();
  }

  /**
   * Returns the toggle button's label for the state.
   *
   * @returns Label.
   */
  private toggleLabel(): string {
    const state = this.system.getState();
    if (state === 'running') return 'Stop VR';
    return state === 'starting' ? 'Starting VR…' : 'Start VR';
  }

  /**
   * Tells whether the desktop simulator runs.
   *
   * @returns True while simulating.
   */
  private isSimulating(): boolean {
    return this.system.getState() === 'running' && this.system.getRuntime()?.backend.kind === 'simulator';
  }

  /** Starts or stops the desktop simulator. */
  private simulateClick(): void {
    if (this.isSimulating()) this.system.stop();
    else void this.system.simulate();
  }

  /** Starts or stops VR (inside the click, as browsers require). */
  private toggleClick(): void {
    void this.system.toggle();
  }

  /**
   * Builds every section.
   *
   * @returns Nodes.
   */
  private sectionsBuild(): HTMLElement[] {
    const nodes: HTMLElement[] = [
      this.actionsBuild(),
      this.availabilityBuild(),
      vrDebugMenuTitle('Find A Headset Problem'),
      this.safeRowBuild(),
      this.comfortBuild(),
      vrDebugMenuTitle('Headset Render'),
      this.renderRowBuild(),
    ];
    const error = this.system.getLastError();
    if (error) nodes.push(debugMenuNote(error));
    nodes.push(
      ...this.statsBuild(),
      ...this.inputTestBuild(),
      ...this.rawLogBuild(),
      ...this.crumbsBuild(),
      ...this.controlsBuild(),
    );
    return nodes;
  }

  /**
   * Builds the steps the last VR start reached (kept across reloads), the first
   * thing to read when a headset hangs.
   *
   * @returns Title and step list, or nothing before the first start.
   */
  private crumbsBuild(): HTMLElement[] {
    const steps = this.crumbs.read();
    if (steps.length === 0) return [];
    const list = document.createElement('pre');
    list.textContent = steps.join('\n');
    list.style.cssText = 'margin:0;padding:4px 6px;font-size:11px;white-space:pre-wrap;user-select:text';
    list.style.color = ThemeCss.textColor;
    return [vrDebugMenuTitle('Last VR Start (Steps Reached, Newest Last)'), list];
  }

  /**
   * Builds the button row.
   *
   * @returns Row.
   */
  private actionsBuild(): HTMLElement {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;align-items:center;padding:2px 0 6px';
    const recheck = vrDebugMenuButton('Check Again', 'Ask the browser again whether a headset is available', () => {
      void this.system.supportCheck();
    });
    row.append(this.toggleButton, this.simulateButton, recheck);
    return row;
  }

  /**
   * Builds the safe start row.
   *
   * @returns Row.
   */
  private safeRowBuild(): HTMLElement {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:2px 0 4px';
    row.append(this.safeButtons.three, this.safeButtons.raw);
    return row;
  }

  /**
   * Builds the comfort options row.
   *
   * @returns Row.
   */
  private comfortBuild(): HTMLElement {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:4px 0';
    row.append(
      this.vignetteButton,
      this.moveButton,
      this.armButton,
      this.dominantButton,
      this.gesturesButton,
      this.toolgunGripButton,
    );
    return row;
  }

  /** Starts the live Input Test readout. */
  private inputTestStart(): void {
    if (this.inputTestTimer !== null) return;
    this.inputTest.style.cssText = 'margin:0;padding:4px 6px;font-size:11px;white-space:pre-wrap;user-select:text';
    this.inputTest.style.color = ThemeCss.textColor;
    this.rawLog.style.cssText = this.inputTest.style.cssText;
    this.inputTestTimer = setInterval(() => this.inputTestUpdate(), VR_INPUT_TEST_MILLISECONDS);
  }

  /** Writes both hands' live input into the readout. */
  private inputTestUpdate(): void {
    const runtime = this.system.getRuntime();
    const slots = runtime?.slots;
    if (!slots) return void (this.inputTest.textContent = 'Start VR, then press buttons to see them here.');
    const lines = slots.both().flatMap((slot) => vrInputTestLines(slot, runtime.hands?.get(slot.handedness) ?? null));
    this.inputTest.textContent = lines.join('\n');
    this.rawLogUpdate();
  }

  /**
   * Builds the Input Test section: what each hand's buttons, sticks and grip
   * read right now.
   *
   * @returns Title and readout.
   */
  private inputTestBuild(): HTMLElement[] {
    this.inputTestUpdate();
    return [vrDebugMenuTitle('Input Test (Live, Per Hand)'), this.inputTest];
  }

  /**
   * Builds the headset render row.
   *
   * @returns Row.
   */
  private renderRowBuild(): HTMLElement {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:2px 0 4px';
    row.append(...this.renderButtons, this.xrReadyButton);
    return row;
  }

  /**
   * Builds the availability line.
   *
   * @returns Line.
   */
  private availabilityBuild(): HTMLElement {
    return debugMenuNote(this.system.getSupport()?.message ?? 'Checking for a headset…');
  }

  /**
   * Builds the frame timing table while VR runs.
   *
   * @returns Title and table, or nothing.
   */
  private statsBuild(): HTMLElement[] {
    const runtime = this.system.getRuntime();
    if (!runtime || this.system.getState() !== 'running') return [];
    const { table, body } = debugMenuTable(['', 'Value', ''], VR_TAB_NUMERIC);
    table.tHead?.remove();
    vrDebugMenuStatsRows(
      runtime.stats.snapshot(),
      runtime.pump.getQueuedCount(),
      runtime.pump.getHeldFrameCount(),
    ).forEach((row) => debugMenuRow(body, row, VR_TAB_NUMERIC));
    return [vrDebugMenuTitle('Headset Frames'), table];
  }

  /**
   * Builds the controls list.
   *
   * @returns Title and table.
   */
  private controlsBuild(): HTMLElement[] {
    return [
      vrDebugMenuTitle('Controls'),
      vrDebugMenuHelpTable(VR_CONTROLS_HELP),
      vrDebugMenuTitle('Simulator Keys'),
      vrDebugMenuHelpTable(VR_SIM_CONTROLS_HELP),
    ];
  }
}
