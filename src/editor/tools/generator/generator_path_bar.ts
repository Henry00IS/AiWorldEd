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
import type { GeneratorEditHost } from './generator_edit_host.js';
import { generatorPathOutcomeApply, generatorPathTargeted } from './generator_path_target.js';

/** Angle in degrees one click of a twist button turns. */
export const GENERATOR_PATH_BAR_TWIST_STEP = 45;

/** Kinds of stretch the bar offers, in order. */
const GENERATOR_PATH_BAR_KINDS: readonly { kind: PathAssetSegmentKind; title: string }[] = [
  { kind: 'Straight', title: 'Straight: straight stretches with sharp corners at their points' },
  { kind: 'Smooth', title: 'Smooth: stretches that curve smoothly through their points' },
  { kind: 'Bezier', title: 'Bezier: curved stretches, each bent by two handles' },
  { kind: 'Arc', title: 'Arc: stretches that bend round as part of a circle' },
];

/** Note on what a button acts on, added to the hover text of most buttons. */
const GENERATOR_PATH_BAR_SCOPE = 'Acts on the selected points and stretches, or on the whole path.';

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
   * Returns the buttons for the selected path, or none.
   *
   * @returns Panes and buttons.
   */
  protected override frameRead(): WidgetScreenBarFrame {
    const host = this.host();
    const target = host ? generatorPathTargeted(host) : null;
    if (!host || !target) return { panes: [], buttons: [] };
    return { panes: host.panes(), buttons: generatorPathBarButtons(target.path.path, target.picked) };
  }

  /**
   * Runs a button's tool on the selected path.
   *
   * @param key Key of the button.
   */
  protected override clicked(key: string): void {
    const host = this.host();
    const target = host ? generatorPathTargeted(host) : null;
    const action = GENERATOR_PATH_BAR_ACTIONS[key];
    if (host && target && action) generatorPathOutcomeApply(host, target.path, action(target.path.path, target.picked));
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

/**
 * Returns the buttons that add and remove points.
 *
 * @param path Path.
 * @param picked Picked points and stretches.
 * @returns Buttons.
 */
function generatorPathBarPointButtons(path: PathAsset, picked: PathEditPicked): WidgetScreenBarButton[] {
  return [
    { key: 'add', label: 'Add', title: 'Add Point: adds a point after the selected point, or at the end of the path' },
    {
      key: 'subdivide',
      label: 'Subdivide',
      title: `Subdivide: adds a point halfway along stretches, keeping the shape. ${GENERATOR_PATH_BAR_SCOPE}`,
    },
    {
      key: 'delete',
      label: 'Delete',
      title: 'Delete Points (Del): removes the selected points',
      disabled: picked.points.length === 0 || path.points.length - picked.points.length < 2,
    },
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
  const kinds = GENERATOR_PATH_BAR_KINDS.map(({ kind, title }, index) => ({
    key: `kind:${kind}`,
    label: kind,
    title: `${title}. ${GENERATOR_PATH_BAR_SCOPE}`,
    pressed: shared === kind,
    group: index === 0,
  }));
  return [
    ...kinds,
    {
      key: 'closed',
      label: 'Closed',
      title: 'Closed: joins the last point back to the first',
      pressed: path.closed,
      disabled: !path.closed && path.points.length < 3,
      group: true,
    },
    { key: 'reverse', label: 'Reverse', title: 'Reverse: runs the path the other way' },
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
  const step = GENERATOR_PATH_BAR_TWIST_STEP;
  const turn = 'Twist: turns what follows the path, such as a sweep, about the path';
  return [
    {
      key: 'twist:less',
      label: `−${step}°`,
      title: `${turn}, by ${step}° clockwise. ${GENERATOR_PATH_BAR_SCOPE}`,
      group: true,
    },
    {
      key: 'twist:reset',
      label: `Twist ${generatorPathBarTwistText(path, picked)}`,
      title: `${turn}; this is how far it is turned. Click to take the twist off. ${GENERATOR_PATH_BAR_SCOPE}`,
    },
    {
      key: 'twist:more',
      label: `+${step}°`,
      title: `${turn}, by ${step}° counterclockwise. ${GENERATOR_PATH_BAR_SCOPE}`,
    },
  ];
}

/**
 * Returns the twist of the points the twist buttons act on, or Mixed when they
 * differ.
 *
 * @param path Path.
 * @param picked Picked points and stretches.
 * @returns Text such as 90° or Mixed.
 */
export function generatorPathBarTwistText(path: PathAsset, picked: PathEditPicked): string {
  const tilts = new Set(pathEditPointsOf(path, picked).map((index) => pathAssetTilt(path, index)));
  return tilts.size === 1 ? `${[...tilts][0]}°` : 'Mixed';
}
