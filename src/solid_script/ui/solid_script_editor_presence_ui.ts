import type { SolidScriptBlock } from '@/solid_script/document/solid_script_document.js';
import { SOLID_SCRIPT_EDITOR_CLASSES } from './solid_script_editor_css.js';
import type { SolidScriptPresencePeer } from './solid_script_presence_registry.js';

/** Most individual peer badges shown inside a row gutter before `+N`. */
const SOLID_SCRIPT_GUTTER_BADGES_MAX = 2;

/**
 * Picks dark or light ink for legible initials over a peer's hex colour.
 *
 * @param hex CSS hex colour (`#rrggbb`).
 * @returns `#111111` or `#ffffff`.
 */
export function solidScriptEditorContrastInk(hex: string): string {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return '#111111';
  const value = Number.parseInt(match[1]!, 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return r * 0.299 + g * 0.587 + b * 0.114 > 155 ? '#111111' : '#ffffff';
}

/**
 * Updates the remote collaborator badges inside a row's line-number gutter.
 *
 * @param row Script row element.
 * @param blockId Block id of the row.
 * @param peers Collaborators open in the same script.
 */
export function solidScriptEditorGutterPeersApply(
  row: HTMLElement,
  blockId: string,
  peers: readonly SolidScriptPresencePeer[],
): void {
  const gutter = row.querySelector<HTMLElement>(`.${SOLID_SCRIPT_EDITOR_CLASSES.gutter}`);
  if (!gutter) return;
  const caretPeers = peers.filter((peer) => peer.caret === blockId);
  const existing = gutter.querySelector<HTMLElement>(`.${SOLID_SCRIPT_EDITOR_CLASSES.gutterPeers}`);
  if (caretPeers.length === 0) {
    existing?.remove();
    return;
  }
  const container = existing ?? solidScriptGutterPeersEnsure(gutter);
  container.replaceChildren(...solidScriptGutterBadgesBuild(caretPeers, blockId));
}

/**
 * Creates or returns the badge container inside a row gutter.
 *
 * @param gutter Row gutter element.
 * @returns Container element.
 */
function solidScriptGutterPeersEnsure(gutter: HTMLElement): HTMLElement {
  const container = document.createElement('span');
  container.className = SOLID_SCRIPT_EDITOR_CLASSES.gutterPeers;
  container.addEventListener('click', (event) => event.stopPropagation());
  gutter.prepend(container);
  return container;
}

/**
 * Builds up to two peer pills plus an overflow `+N` pill for a single line.
 *
 * @param peers Collaborators whose caret is on this line.
 * @param blockId Line block id.
 * @returns Badge elements.
 */
function solidScriptGutterBadgesBuild(peers: readonly SolidScriptPresencePeer[], blockId: string): HTMLElement[] {
  const visible = peers.slice(0, SOLID_SCRIPT_GUTTER_BADGES_MAX);
  const badges = visible.map((peer) => solidScriptPeerBadgeBuild(peer, peer.editing === blockId));
  const extra = peers.length - visible.length;
  if (extra > 0) {
    const overflow = document.createElement('span');
    overflow.className = `${SOLID_SCRIPT_EDITOR_CLASSES.peerBadge} ${SOLID_SCRIPT_EDITOR_CLASSES.peerOverflow}`;
    overflow.textContent = `+${extra}`;
    overflow.title = peers
      .slice(SOLID_SCRIPT_GUTTER_BADGES_MAX)
      .map((peer) => peer.name)
      .join(', ');
    badges.push(overflow);
  }
  return badges;
}

/**
 * Builds one collaborator gutter badge, adding an editing ring when they have
 * the line's Configurator or Formula window open.
 *
 * @param peer Collaborator.
 * @param editing True when the collaborator has a modal open on this line.
 * @returns Badge element.
 */
function solidScriptPeerBadgeBuild(peer: SolidScriptPresencePeer, editing: boolean): HTMLElement {
  const badge = document.createElement('span');
  badge.className = SOLID_SCRIPT_EDITOR_CLASSES.peerBadge;
  badge.textContent = peer.initials;
  badge.style.background = peer.color;
  badge.style.color = solidScriptEditorContrastInk(peer.color);
  badge.title = editing ? `${peer.name} (editing line)` : peer.name;
  if (editing) {
    badge.classList.add(SOLID_SCRIPT_EDITOR_CLASSES.peerEditing);
    badge.dataset['editing'] = 'true';
  }
  return badge;
}

/**
 * Marks a row when a remote collaborator has that line selected.
 *
 * @param row Script row element.
 * @param blockId Line block id.
 * @param peers Collaborators open in the same script.
 */
export function solidScriptEditorRowPeerApply(
  row: HTMLElement,
  blockId: string,
  peers: readonly SolidScriptPresencePeer[],
): void {
  const selector = peers.find((peer) => peer.lines.includes(blockId));
  row.classList.toggle(SOLID_SCRIPT_EDITOR_CLASSES.peerSelected, selector !== undefined);
  if (selector) row.style.setProperty('--solid-script-peer-color', selector.color);
  else row.style.removeProperty('--solid-script-peer-color');
}

/**
 * Renders clickable collaborator pills in the script editor title bar; clicking
 * a pill jumps once to that person's active line.
 *
 * @param container Title bar peers container.
 * @param peers Collaborators in the same script.
 * @param blocks Script blocks for line-number tooltips.
 * @param onJump Called with a peer when their pill is clicked.
 */
export function solidScriptEditorHeaderPeersRender(
  container: HTMLElement,
  peers: readonly SolidScriptPresencePeer[],
  blocks: readonly SolidScriptBlock[],
  onJump: (peer: SolidScriptPresencePeer) => void,
): void {
  const pills = peers.map((peer) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = SOLID_SCRIPT_EDITOR_CLASSES.headerPeer;
    button.textContent = peer.initials;
    button.style.background = peer.color;
    button.style.color = solidScriptEditorContrastInk(peer.color);
    const lineIndex = blocks.findIndex((block) => block.id === (peer.editing ?? peer.caret));
    const lineLabel = lineIndex >= 0 ? ` (line ${lineIndex + 1})` : '';
    button.title = `Jump to ${peer.name}${lineLabel}${peer.editing ? ' — editing line' : ''}`;
    button.addEventListener('mousedown', (event) => event.stopPropagation());
    button.addEventListener('click', () => onJump(peer));
    return button;
  });
  container.replaceChildren(...pills);
}
