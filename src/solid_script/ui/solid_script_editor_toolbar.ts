import { SOLID_SCRIPT_EDITOR_CLASSES } from './solid_script_editor_css.js';
import { solidScriptEditorIcon, solidScriptEditorToolButton } from './solid_script_editor_icons.js';
import type { SolidScriptDebuggerState } from './solid_script_editor_debugger.js';

/** What the toolbar buttons do. */
export interface SolidScriptEditorToolbarActions {
  /** Builds the whole script at once. */
  start: () => void;
  /** Builds or pauses the script one solid at a time. */
  debug: () => void;
  /** Builds the next solid. */
  step: () => void;
  /** Stops debugging and shows the whole script. */
  stop: () => void;
  /** Turns tracing of passed lines on or off. */
  trace: (on: boolean) => void;
  /** Turns the selected lines off or on. */
  toggle: () => void;
  /** Starts a new script. */
  create: () => void;
  /** Opens a built-in example as a new script. */
  examples: () => void;
  /** Saves the script. */
  save: () => void;
  /** Replaces the script with a saved one. */
  load: () => void;
}

/** Name of one toolbar button, as its action is named. */
type SolidScriptEditorToolbarButton = keyof SolidScriptEditorToolbarActions;

/** Label, icon and hint of every toolbar button. */
const SOLID_SCRIPT_EDITOR_TOOLBAR_BUTTONS: Readonly<
  Record<SolidScriptEditorToolbarButton, readonly [label: string, icon: string, hint: string]>
> = {
  start: ['Start', 'play', 'Build the whole script now (Ctrl+F5)'],
  debug: ['Debug', 'debug', 'Build the script one solid at a time (F5)'],
  step: ['Step', 'step', 'Build the next solid (F10). Ctrl+F10 builds up to the line at the cursor'],
  stop: ['Stop', 'stop', 'Stop debugging and show the whole script (Shift+F5)'],
  trace: [
    'Trace',
    'trace',
    'Mark every line the run passed, up to the debugger step or breakpoint; lines left unmarked did not run',
  ],
  toggle: ['Off / On', 'off', 'Turn the selected lines off or on again: they stay but do not run (F4 or Ctrl+/)'],
  create: ['New', 'new', 'Start a new script (Undo brings this one back)'],
  examples: ['Examples…', 'examples', 'Open a built-in example as a new script'],
  save: ['Save…', 'save', 'Save the script as an .aiscript file'],
  load: ['Load…', 'load', 'Replace the script with a saved one'],
};

/** Toolbar buttons in their groups, in order: running, lines, then files. */
const SOLID_SCRIPT_EDITOR_TOOLBAR_GROUPS: readonly (readonly SolidScriptEditorToolbarButton[])[] = [
  ['start', 'debug', 'step', 'stop'],
  ['trace', 'toggle'],
  ['create', 'examples', 'save', 'load'],
];

/**
 * Builds every toolbar button.
 *
 * @param actions Button actions.
 * @param trace Runs when Trace is pressed.
 * @returns Buttons by name.
 */
function solidScriptEditorToolbarButtons(
  actions: SolidScriptEditorToolbarActions,
  trace: () => void,
): Record<SolidScriptEditorToolbarButton, HTMLButtonElement> {
  const button = (key: SolidScriptEditorToolbarButton, onClick: () => void): HTMLButtonElement =>
    solidScriptEditorToolButton(...SOLID_SCRIPT_EDITOR_TOOLBAR_BUTTONS[key], onClick);
  return {
    start: button('start', actions.start),
    debug: button('debug', actions.debug),
    step: button('step', actions.step),
    stop: button('stop', actions.stop),
    trace: button('trace', trace),
    toggle: button('toggle', actions.toggle),
    create: button('create', actions.create),
    examples: button('examples', actions.examples),
    save: button('save', actions.save),
    load: button('load', actions.load),
  };
}

/**
 * Toolbar of the script editor: Start (the whole script at once), Debug (one
 * solid at a time), Step and Stop, then tracing and files.
 */
export class SolidScriptEditorToolbar {
  /** Toolbar element. */
  readonly element = document.createElement('div');
  private readonly debug: HTMLButtonElement;
  private readonly stop: HTMLButtonElement;
  private readonly trace: HTMLButtonElement;
  private tracing = false;

  /**
   * Builds the toolbar.
   *
   * @param actions Button actions.
   */
  constructor(actions: SolidScriptEditorToolbarActions) {
    this.element.className = SOLID_SCRIPT_EDITOR_CLASSES.toolbar;
    this.element.setAttribute('role', 'toolbar');
    const buttons = solidScriptEditorToolbarButtons(actions, () => this.traceFlip(actions.trace));
    this.debug = buttons.debug;
    this.stop = buttons.stop;
    this.trace = buttons.trace;
    this.trace.setAttribute('aria-pressed', 'false');
    SOLID_SCRIPT_EDITOR_TOOLBAR_GROUPS.forEach((group, at) => {
      if (at > 0) this.element.append(this.separator());
      this.element.append(...group.map((key) => buttons[key]));
    });
  }

  /**
   * Turns tracing on or off and shows it on the Trace button.
   *
   * @param trace Runs with the new tracing.
   */
  private traceFlip(trace: (on: boolean) => void): void {
    this.tracing = !this.tracing;
    this.trace.setAttribute('aria-pressed', String(this.tracing));
    trace(this.tracing);
  }

  /**
   * Shows the debugger state on the buttons.
   *
   * @param state Debugger state.
   * @param atBreak True while paused at a breakpoint: Debug continues.
   */
  stateShow(state: SolidScriptDebuggerState, atBreak: boolean): void {
    const playing = state === 'playing';
    const label = playing ? 'Pause' : atBreak ? 'Continue' : 'Debug';
    this.debug.replaceChildren(solidScriptEditorIcon(playing ? 'pause' : 'debug'), label);
    this.debug.setAttribute('aria-pressed', String(playing));
    this.stop.disabled = state === 'stopped';
  }

  /**
   * Builds a separator.
   *
   * @returns Separator element.
   */
  private separator(): HTMLElement {
    const separator = document.createElement('div');
    separator.className = SOLID_SCRIPT_EDITOR_CLASSES.toolSeparator;
    return separator;
  }
}
