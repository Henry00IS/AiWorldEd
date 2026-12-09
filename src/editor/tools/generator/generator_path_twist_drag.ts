import * as THREE from 'three';
import { widgetScreenProject } from '@/editor/widgets/screen_button/widget_screen_elements.js';
import type { EditorViewportPickContext } from '@/editor/window/editor_viewport_pick_context.js';
import type { ModifierStackPath } from '@/modifier/stack/widgets/modifier_stack_path_record.js';
import { pathEditTwist } from '@/path/edit/path_edit_actions.js';
import type { PathAsset } from '@/path/model/path_asset.js';
import type { GeneratorPathTwistLine } from './generator_path_twist.js';

/**
 * Smallest share of the way the path runs that faces the camera for the twist
 * to follow the pointer round the point; below it the pointer pushes the tip
 * along instead.
 */
const GENERATOR_PATH_TWIST_FACING = 0.25;

/** On-screen move in pixels below which the tip is taken to move edge on. */
const GENERATOR_PATH_TWIST_EDGE_PX = 2;

/** Shortest on-screen up line, in pixels, a push along is measured against. */
const GENERATOR_PATH_TWIST_MIN_PX = 20;

/**
 * A drag of the tip of a point's up line that twists the selected points: the
 * pointer going round the point turns them as far, through as many full turns
 * as it goes round.
 */
export class GeneratorPathTwistDrag {
  /** Degrees turned so far, counter-clockwise about the way the path runs. */
  private turned = 0;
  /** Screen angle of the pointer round the point at the last move, in radians. */
  private last: number;

  /**
   * Starts a twist drag.
   *
   * @param path Path input as it was at the press.
   * @param points Points the drag twists.
   * @param line Up line grabbed.
   * @param pane Pane of the press.
   * @param press Client point of the press.
   */
  constructor(
    readonly path: ModifierStackPath,
    private readonly points: readonly number[],
    private readonly line: GeneratorPathTwistLine,
    private readonly pane: EditorViewportPickContext,
    private readonly press: THREE.Vector2,
  ) {
    this.last = this.angleOf(press);
  }

  /**
   * Follows the pointer and returns the path twisted as far as it went.
   *
   * @param pointer Client point of the pointer.
   * @param snap Snaps an angle in degrees.
   * @returns Twisted path.
   */
  follow(pointer: THREE.Vector2, snap: (degrees: number) => number): PathAsset {
    this.turned = this.facing() === 0 ? this.pushed(pointer) : this.turned + this.turnSince(pointer);
    const twisted = pathEditTwist(this.path.path, { points: this.points, segments: [] }, snap(this.turned));
    return twisted?.path ?? this.path.path;
  }

  /**
   * Returns how far the pointer went round the point since the last move, in
   * degrees about the way the path runs.
   *
   * @param pointer Client point.
   * @returns Degrees.
   */
  private turnSince(pointer: THREE.Vector2): number {
    const angle = this.angleOf(pointer);
    const step = THREE.MathUtils.euclideanModulo(angle - this.last + Math.PI, 2 * Math.PI) - Math.PI;
    this.last = angle;
    return -THREE.MathUtils.radToDeg(step) * this.facing();
  }

  /**
   * Returns how far a push across the up line turns it, when the path runs
   * nearly across the view: the tip moves with the pointer along its circle.
   *
   * @param pointer Client point.
   * @returns Degrees from the start.
   */
  private pushed(pointer: THREE.Vector2): number {
    const { from, to } = this.line;
    const [tip, base] = [to, from].map((point) => this.screen(point));
    const radius = Math.max(GENERATOR_PATH_TWIST_MIN_PX, tip!.distanceTo(base!));
    const along = pointer.clone().sub(this.press).dot(this.pushWay(tip!));
    return THREE.MathUtils.radToDeg(along / radius);
  }

  /**
   * Returns the screen direction the tip moves in as the twist grows: along its
   * circle, or square to the path on screen where the circle faces the camera
   * edge on.
   *
   * @param tip Screen point of the tip.
   * @returns Unit screen direction.
   */
  private pushWay(tip: THREE.Vector2): THREE.Vector2 {
    const { from, to, axis } = this.line;
    const ahead = this.screen(axis.clone().cross(to.clone().sub(from)).add(to)).sub(tip);
    if (ahead.length() >= GENERATOR_PATH_TWIST_EDGE_PX) return ahead.normalize();
    const along = this.screen(axis.clone().add(from)).sub(this.screen(from));
    return along.lengthSq() > 0 ? new THREE.Vector2(along.y, -along.x).normalize() : new THREE.Vector2(0, -1);
  }

  /**
   * Returns which way the path runs relative to the camera at the point: 1
   * toward it, -1 away, 0 nearly across the view.
   *
   * @returns Facing.
   */
  private facing(): number {
    const toward = this.pane.camera.getWorldDirection(new THREE.Vector3()).negate().dot(this.line.axis);
    return Math.abs(toward) < GENERATOR_PATH_TWIST_FACING ? 0 : Math.sign(toward);
  }

  /**
   * Returns the screen angle of a client point round the point, in radians.
   *
   * @param pointer Client point.
   * @returns Angle.
   */
  private angleOf(pointer: THREE.Vector2): number {
    const centre = this.screen(this.line.from);
    return Math.atan2(pointer.y - centre.y, pointer.x - centre.x);
  }

  /**
   * Projects a world point into the pane.
   *
   * @param world World point.
   * @returns Client point.
   */
  private screen(world: THREE.Vector3): THREE.Vector2 {
    const projected = widgetScreenProject(world, this.pane);
    return new THREE.Vector2(projected.x, projected.y);
  }
}
