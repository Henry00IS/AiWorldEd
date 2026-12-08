import { ThemeCss } from '@/ui/theme/theme_ui_css_variables.js';
import { styleFloatingPanelChromeButton } from '@/ui/floating_panel/panel_floating_title_bar.js';
import { debugMenuPresenceTrace, type DebugMenuPresenceTrace } from '@/ui/debug_menu/debug_menu_presence_trace.js';
import { debugMenuNote, type DebugMenuTab } from './debug_menu_tab.js';

/**
 * Debug Menu tab that records remote players' characters (each received packet
 * and each drawn frame, with jumps of the drawn body marked) and copies the
 * log, to send along when a remote player still snaps.
 */
export class DebugMenuPresence implements DebugMenuTab {
  readonly label = 'Remote players';
  readonly element = document.createElement('div');
  private readonly record = document.createElement('input');
  private readonly copied = document.createElement('span');
  private unsubscribe: (() => void) | null = null;

  /**
   * Creates the tab.
   *
   * @param trace Trace to switch and copy.
   */
  constructor(private readonly trace: DebugMenuPresenceTrace = debugMenuPresenceTrace) {
    this.element.style.display = 'flex';
    this.element.style.flexDirection = 'column';
    this.element.style.gap = '8px';
    this.element.style.padding = '8px 10px';
    this.element.append(this.toolbarBuild(), debugMenuPresenceNote());
  }

  /** Follows the trace while shown. */
  show(): void {
    this.unsubscribe ??= this.trace.subscribe(() => this.sync());
    this.sync();
  }

  /** Stops following the trace. */
  hide(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  /** Re-reads the trace. */
  refresh(): void {
    this.sync();
  }

  /**
   * Returns the status bar text.
   *
   * @returns Recording state and line count.
   */
  status(): string {
    return `${this.trace.isEnabled() ? 'Recording' : 'Off'} · ${this.trace.count()} lines`;
  }

  /** Stops following the trace. */
  dispose(): void {
    this.hide();
  }

  /**
   * Copies the log to the clipboard.
   *
   * @returns Promise settled once copied (or refused).
   */
  async copy(): Promise<void> {
    const text = this.trace.text();
    try {
      await navigator.clipboard.writeText(text);
      this.copied.textContent = `Copied ${this.trace.count()} lines`;
    } catch {
      this.copied.textContent = 'Copy refused by the browser';
    }
  }

  /** Shows the recording state. */
  private sync(): void {
    this.record.checked = this.trace.isEnabled();
  }

  /**
   * Builds the record switch and the copy and clear buttons.
   *
   * @returns Toolbar.
   */
  private toolbarBuild(): HTMLElement {
    const bar = document.createElement('div');
    bar.style.display = 'flex';
    bar.style.alignItems = 'center';
    bar.style.gap = '8px';
    const label = document.createElement('label');
    label.style.color = ThemeCss.textColor;
    label.style.fontSize = '12px';
    this.record.type = 'checkbox';
    this.record.addEventListener('change', () => this.trace.setEnabled(this.record.checked));
    label.append(this.record, ' Record remote players');
    Object.assign(this.copied.style, { color: ThemeCss.mutedTextColor, fontSize: '11px' });
    bar.append(
      label,
      debugMenuPresenceButton('Copy log', () => void this.copy()),
    );
    bar.append(
      debugMenuPresenceButton('Clear', () => this.trace.clear()),
      this.copied,
    );
    return bar;
  }
}

/**
 * Builds a toolbar button.
 *
 * @param text Caption.
 * @param onClick Click handler.
 * @returns Button.
 */
function debugMenuPresenceButton(text: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  styleFloatingPanelChromeButton(button);
  button.addEventListener('click', onClick);
  return button;
}

/**
 * Explains how to capture a log.
 *
 * @returns Note.
 */
function debugMenuPresenceNote(): HTMLElement {
  return debugMenuNote(
    'Tick Record, let the other player climb, hang or shimmy where they snap for a few seconds, ' +
      'untick, then Copy log and paste it into the chat. "rx" lines are received packets, "fr" lines drawn ' +
      'frames; JUMP marks a frame where the drawn body moved over 10 cm.',
  );
}
