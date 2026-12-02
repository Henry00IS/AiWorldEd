import {
  WidgetScreenBar,
  type WidgetScreenBarButton,
  type WidgetScreenBarFrame,
} from '@/editor/widgets/screen_bar/widget_screen_bar.js';
import {
  pathEditAdd,
  pathEditClosedToggle,
  pathEditDelete,
  pathEditKind,
  pathEditKindShared,
  pathEditPointsOf,
  pathEditReverse,
  pathEditSubdivide,
  pathEditTwist,
  pathEditTwistReset,
  type PathEditOutcome,
  type PathEditPicked,
} from '@/path/edit/path_edit_actions.js';
import { pathAssetTilt, type PathAsset, type PathAssetSegmentKind } from '@/path/model/path_asset.js';
import { pathEditShortcutAction, pathEditShortcutText } from '@/path/edit/path_edit_shortcut.js';
import { PathToolIcons } from '@/path/ui/path_tool_icons.js';
import type { GeneratorEditHost } from './generator_edit_host.js';
import { generatorPathOutcomeApply, generatorPathSelectAll, generatorPathTargeted } from './generator_path_target.js';

/** Angle in degrees one click of a twist button turns. */
export const GENERATOR_PATH_BAR_TWIST_STEP = 45;

/** Angle in degrees one fine twist step turns. */
export const GENERATOR_PATH_BAR_TWIST_FINE_STEP = 15;

/** Kinds of stretch the bar offers, in order. */
const GENERATOR_PATH_BAR_KINDS: readonly { kind: PathAssetSegmentKind; text: string; icon: () => string }[] = [
  {
    kind: 'Straight',
    text: 'Straight stretches with sharp corners at their points.',
    icon: () => PathToolIcons.straight(),
  },
  { kind: 'Smooth', text: 'Stretches that curve smoothly through their points.', icon: () => PathToolIcons.smooth() },
  { kind: 'Bezier', text: 'Curved stretches, each bent by two handles.', icon: () => PathToolIcons.bezier() },
  { kind: 'Arc', text: 'Stretches that bend round as part of a circle.', icon: () => PathToolIcons.arc() },
  { kind: 'Quadratic', text: 'Stretches that bend toward one handle.', icon: () => PathToolIcons.quadratic() },
];

/** Note on what a button acts on, added to the hover text of most buttons. */
const GENERATOR_PATH_BAR_SCOPE = 'Acts on the selected points and stretches, or on the whole path.';

/** Width in pixels of the twist readout, so the bar keeps still as it changes. */
const GENERATOR_PATH_BAR_TWIST_WIDTH = 86;

/** What each button does to a path. */
const GENERATOR_PATH_BAR_ACTIONS: Readonly<
  Record<string, (path: PathAsset, picked: PathEditPicked) => PathEditOutcome | null>
> = {
  add: pathEditAdd,
  subdivide: pathEditSubdivide,
  delete: pathEditDelete,
  closed: pathEditClosedToggle,
  reverse: pathEditReverse,
  'twist:more': (path, picked) => pathEditTwist(path, picked, GENERATOR_PATH_BAR_TWIST_STEP),
  'twist:less': (path, picked) => pathEditTwist(path, picked, -GENERATOR_PATH_BAR_TWIST_STEP),
  'twist:more-fine': (path, picked) => pathEditTwist(path, picked, GENERATOR_PATH_BAR_TWIST_FINE_STEP),
  'twist:less-fine': (path, picked) => pathEditTwist(path, picked, -GENERATOR_PATH_BAR_TWIST_FINE_STEP),
  'twist:reset': pathEditTwistReset,
  ...Object.fromEntries(
    GENERATOR_PATH_BAR_KINDS.map(({ kind }) => [
      `kind:${kind}`,
      (path: PathAsset, picked: PathEditPicked) => pathEditKind(path, picked, kind),
    ]),
  ),
};

/**
 * The path tools, a bar at the bottom of the pane under the pointer while a
 * path is selected: add, subdivide and delete points, choose how stretches
 * bend, close or reverse the path, and twist it. Each click is one undo step.
 */
export class GeneratorPathBar extends WidgetScreenBar {
  /**
   * Creates the bar.
   *
   * @param dragging Returns whether a drag runs in the scene, during which the
   *   bar steps aside for the pointer.
   */
  constructor(private readonly dragging: () => boolean = () => false) {
    super();
  }

  /**
   * Returns the buttons for the selected path, or none.
   *
   * @returns Panes and buttons.
   */
  protected override frameRead(): WidgetScreenBarFrame {
    const host = this.host();
    const target = host ? generatorPathTargeted(host) : null;
    if (!host || !target) return { panes: [], buttons: [] };
    const buttons = generatorPathBarButtons(target.path.path, target.picked);
    return { panes: host.panes(), buttons, yielding: this.dragging() };
  }

  /**
   * Runs a button's tool on the selected path.
   *
   * @param key Key of the button.
   */
  protected override clicked(key: string): void {
    const host = this.host();
    if (host) generatorPathBarRun(host, key);
  }

  /**
   * Runs the path tool of a key press while a path is selected. A key whose
   * button is disabled is still taken, so it never reaches other tools.
   *
   * @param keyCode KeyboardEvent.code.
   * @param event Keyboard event, or undefined when none is known.
   * @returns True when the key belongs to the path tools.
   */
  keyed(keyCode: string, event?: KeyboardEvent): boolean {
    const action = pathEditShortcutAction(keyCode, event);
    const host = action ? this.host() : null;
    const target = host ? generatorPathTargeted(host) : null;
    if (!action || !target) return false;
    if (action === 'select:all' || action === 'select:none') {
      generatorPathSelectAll(target, action === 'select:all');
      return true;
    }
    const button = generatorPathBarButtons(target.path.path, target.picked).find((each) => each.key === action);
    if (!button?.disabled) this.clicked(action);
    return true;
  }

  /**
   * Returns the edit host.
   *
   * @returns Host, or null outside the layout.
   */
  private host(): GeneratorEditHost | null {
    return this.editor?.getServices()?.getGeneratorEditHost?.() ?? null;
  }
}

/**
 * Runs a path tool on the targeted path as one undo step.
 *
 * @param host Edit host.
 * @param key Key of the tool's button.
 * @returns True when the path changed.
 */
export function generatorPathBarRun(host: GeneratorEditHost, key: string): boolean {
  const target = generatorPathTargeted(host);
  const action = GENERATOR_PATH_BAR_ACTIONS[key];
  return !!target && !!action && generatorPathOutcomeApply(host, target.path, action(target.path.path, target.picked));
}

/**
 * Returns the keys of every path tool that changes a path.
 *
 * @returns Keys.
 */
export function generatorPathBarActionKeys(): string[] {
  return Object.keys(GENERATOR_PATH_BAR_ACTIONS);
}

/**
 * Returns the buttons of the bar for a path and what is picked on it.
 *
 * @param path Path.
 * @param picked Picked points and stretches.
 * @returns Buttons, in order.
 */
export function generatorPathBarButtons(path: PathAsset, picked: PathEditPicked): WidgetScreenBarButton[] {
  return [
    ...generatorPathBarPointButtons(path, picked),
    ...generatorPathBarShapeButtons(path, picked),
    ...generatorPathBarTwistButtons(path, picked),
  ];
}

/** Fixed look of a bar button: everything but its state. */
type GeneratorPathBarLook = Omit<WidgetScreenBarButton, 'key' | 'icon' | 'pressed' | 'disabled' | 'group'> & {
  /** Draws the icon, if the button has one. */
  icon?: () => string;
};

/** Twist note shared by the twist buttons. */
const GENERATOR_PATH_BAR_TWIST_NOTE = 'Turns what follows the path, such as a sweep, about the path';

/** Fine step note shared by the twist buttons. */
const GENERATOR_PATH_BAR_FINE_NOTE = `Hold Shift for ${GENERATOR_PATH_BAR_TWIST_FINE_STEP}° steps. ${GENERATOR_PATH_BAR_SCOPE}`;

/** Look of each button with a fixed look, by key. */
const GENERATOR_PATH_BAR_LOOKS: Readonly<Record<string, GeneratorPathBarLook>> = {
  add: {
    label: 'Add',
    title: 'Add Point',
    description: 'Adds a point after the selected point, or at the end of the path.',
    icon: () => PathToolIcons.add(),
  },
  subdivide: {
    label: 'Subdivide',
    title: 'Subdivide',
    description: `Adds a point halfway along stretches, keeping the shape. ${GENERATOR_PATH_BAR_SCOPE}`,
    icon: () => PathToolIcons.subdivide(),
  },
  delete: {
    label: 'Delete',
    title: 'Delete Points',
    description: 'Removes the selected points. A path keeps at least two.',
    icon: () => PathToolIcons.remove(),
  },
  closed: {
    label: 'Closed',
    title: 'Closed',
    description: 'Joins the last point back to the first, or opens the path again. Needs three points.',
    icon: () => PathToolIcons.closed(),
  },
  reverse: {
    label: 'Reverse',
    title: 'Reverse',
    description: 'Runs the path the other way.',
    icon: () => PathToolIcons.reverse(),
  },
  'twist:less': {
    label: `−${GENERATOR_PATH_BAR_TWIST_STEP}°`,
    title: `Twist −${GENERATOR_PATH_BAR_TWIST_STEP}°`,
    description: `${GENERATOR_PATH_BAR_TWIST_NOTE}, clockwise. ${GENERATOR_PATH_BAR_FINE_NOTE}`,
    icon: () => PathToolIcons.twist(false),
  },
  'twist:more': {
    label: `+${GENERATOR_PATH_BAR_TWIST_STEP}°`,
    title: `Twist +${GENERATOR_PATH_BAR_TWIST_STEP}°`,
    description: `${GENERATOR_PATH_BAR_TWIST_NOTE}, counterclockwise. ${GENERATOR_PATH_BAR_FINE_NOTE}`,
    icon: () => PathToolIcons.twist(true),
  },
  ...Object.fromEntries(
    GENERATOR_PATH_BAR_KINDS.map(({ kind, text, icon }) => [
      `kind:${kind}`,
      { label: kind, title: kind, description: `${text} ${GENERATOR_PATH_BAR_SCOPE}`, icon },
    ]),
  ),
};

/**
 * Returns a bar button: its look, its keys from the path tools shortcuts, and
 * its state now.
 *
 * @param key Button key.
 * @param state Pressed, disabled and group state.
 * @param look Look, by default the fixed look of the key.
 * @returns Button.
 */
function generatorPathBarButton(
  key: string,
  state: Pick<WidgetScreenBarButton, 'pressed' | 'disabled' | 'group'> = {},
  look: GeneratorPathBarLook = GENERATOR_PATH_BAR_LOOKS[key] ?? { label: key, title: key },
): WidgetScreenBarButton {
  const { icon, ...rest } = look;
  const shortcut = pathEditShortcutText(key);
  return { key, ...rest, ...(icon ? { icon: icon() } : {}), ...(shortcut ? { shortcut } : {}), ...state };
}

/**
 * Returns the buttons that add and remove points.
 *
 * @param path Path.
 * @param picked Picked points and stretches.
 * @returns Buttons.
 */
function generatorPathBarPointButtons(path: PathAsset, picked: PathEditPicked): WidgetScreenBarButton[] {
  const deletable = picked.points.length > 0 && path.points.length - picked.points.length >= 2;
  return [
    generatorPathBarButton('add'),
    generatorPathBarButton('subdivide'),
    generatorPathBarButton('delete', { disabled: !deletable }),
  ];
}

/**
 * Returns the buttons that choose how stretches bend, and close or reverse the
 * path.
 *
 * @param path Path.
 * @param picked Picked points and stretches.
 * @returns Buttons.
 */
function generatorPathBarShapeButtons(path: PathAsset, picked: PathEditPicked): WidgetScreenBarButton[] {
  const shared = pathEditKindShared(path, picked);
  return [
    ...GENERATOR_PATH_BAR_KINDS.map(({ kind }, index) =>
      generatorPathBarButton(`kind:${kind}`, { pressed: shared === kind, group: index === 0 }),
    ),
    generatorPathBarButton('closed', {
      pressed: path.closed,
      disabled: !path.closed && path.points.length < 3,
      group: true,
    }),
    generatorPathBarButton('reverse'),
  ];
}

/**
 * Returns the buttons that twist the path, with the twist between them.
 *
 * @param path Path.
 * @param picked Picked points and stretches.
 * @returns Buttons.
 */
function generatorPathBarTwistButtons(path: PathAsset, picked: PathEditPicked): WidgetScreenBarButton[] {
  const readout = {
    label: `Twist ${generatorPathBarTwistText(path, picked)}`,
    title: 'Twist',
    description: `How far the path is turned about itself here. Click to take the twist off. ${GENERATOR_PATH_BAR_SCOPE}`,
    minWidth: GENERATOR_PATH_BAR_TWIST_WIDTH,
  };
  return [
    generatorPathBarButton('twist:less', { group: true }),
    generatorPathBarButton('twist:reset', {}, readout),
    generatorPathBarButton('twist:more'),
  ];
}

/**
 * Returns the twist of the points the twist buttons act on, or a dash when they
 * differ, as the inspector shows it.
 *
 * @param path Path.
 * @param picked Picked points and stretches.
 * @returns Text such as 90° or —.
 */
export function generatorPathBarTwistText(path: PathAsset, picked: PathEditPicked): string {
  const tilts = new Set(pathEditPointsOf(path, picked).map((index) => pathAssetTilt(path, index)));
  return tilts.size === 1 ? `${[...tilts][0]}°` : '—';
}
