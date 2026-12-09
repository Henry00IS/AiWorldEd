/**
 * Inline SVG icons of the path tools. Icons use currentColor so a button's text
 * colour paints them, like the editor's toolbar icons.
 */
export class PathToolIcons {
  /**
   * Add Point: a stretch running on from its last point to a new one.
   *
   * @returns SVG markup.
   */
  static add(): string {
    return this.wrap(
      `${this.line('M4 19 11 12')}${this.node(4, 19)}${this.node(11, 12)}${this.line('M17 4v8M13 8h8')}`,
    );
  }

  /**
   * Subdivide: a stretch with a new point halfway along.
   *
   * @returns SVG markup.
   */
  static subdivide(): string {
    const ring = '<circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/>';
    return this.wrap(`${this.line('M4 18 9.6 13.8M14.4 10.2 20 6')}${this.node(4, 18)}${this.node(20, 6)}${ring}`);
  }

  /**
   * Delete Points: a point struck out.
   *
   * @returns SVG markup.
   */
  static remove(): string {
    return this.wrap(`${this.line('M3 20 9 14')}${this.node(9, 14)}${this.line('M14 4l6 6M20 4l-6 6')}`);
  }

  /**
   * Straight: straight stretches meeting in sharp corners.
   *
   * @returns SVG markup.
   */
  static straight(): string {
    return this.wrap(`${this.line('M3 18 9 7 15 16 21 6')}${this.node(9, 7)}${this.node(15, 16)}`);
  }

  /**
   * Smooth: one curve running smoothly through its points.
   *
   * @returns SVG markup.
   */
  static smooth(): string {
    return this.wrap(`${this.line('M3 17C6 4 10 5 12 12s6 8 9-6')}${this.node(12, 12)}`);
  }

  /**
   * Bezier: a curve bent by two handles.
   *
   * @returns SVG markup.
   */
  static bezier(): string {
    const handles = `<path d="M4 19 7 6M20 19 17 6" stroke="currentColor" stroke-width="1" fill="none" opacity="0.7"/>`;
    const squares = '<rect x="5.5" y="4.5" width="3" height="3" fill="currentColor"/>';
    const squareRight = '<rect x="15.5" y="4.5" width="3" height="3" fill="currentColor"/>';
    return this.wrap(`${handles}${squares}${squareRight}${this.line('M4 19C7 6 17 6 20 19')}`);
  }

  /**
   * Quadratic: a curve bent by one handle.
   *
   * @returns SVG markup.
   */
  static quadratic(): string {
    const handle = '<path d="M12 5 12 12" stroke="currentColor" stroke-width="1" fill="none" opacity="0.7"/>';
    const square = '<rect x="10.5" y="3.5" width="3" height="3" fill="currentColor"/>';
    return this.wrap(`${handle}${square}${this.line('M4 19Q12 5 20 19')}${this.node(4, 19)}${this.node(20, 19)}`);
  }

  /**
   * Arc: a stretch bent round as part of a circle.
   *
   * @returns SVG markup.
   */
  static arc(): string {
    return this.wrap(`${this.line('M4 18A8 8 0 0 1 20 18')}${this.node(4, 18)}${this.node(20, 18)}`);
  }

  /**
   * Closed: a path that runs back to its first point.
   *
   * @returns SVG markup.
   */
  static closed(): string {
    return this.wrap(`${this.line('M6 7 18 5 20 17 7 19Z')}${this.node(6, 7)}${this.node(20, 17)}`);
  }

  /**
   * Reverse: arrows running both ways.
   *
   * @returns SVG markup.
   */
  static reverse(): string {
    return this.wrap(this.line('M4 8h15m-3-3 3 3-3 3M20 16H5m3-3-3 3 3 3'));
  }

  /**
   * Twist one way: an arrow turning round a line.
   *
   * @param forward True for the counterclockwise turn that adds twist.
   * @returns SVG markup.
   */
  static twist(forward: boolean): string {
    const turn = forward
      ? 'M17.5 8.5A7 7 0 1 0 19 13m-1.5-4.5V4m0 4.5H13'
      : 'M6.5 8.5A7 7 0 1 1 5 13m1.5-4.5V4m0 4.5H11';
    return this.wrap(`${this.line(turn)}<circle cx="12" cy="13" r="1.6" fill="currentColor"/>`);
  }

  /**
   * Returns a stroked line.
   *
   * @param d Path data.
   * @returns SVG markup.
   */
  private static line(d: string): string {
    return `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  /**
   * Returns a point as a filled dot.
   *
   * @param x Centre X.
   * @param y Centre Y.
   * @returns SVG markup.
   */
  private static node(x: number, y: number): string {
    return `<circle cx="${x}" cy="${y}" r="2.2" fill="currentColor"/>`;
  }

  /**
   * Wraps icon content in a 16 pixel SVG on a 24 unit grid.
   *
   * @param content Inner markup.
   * @returns SVG markup.
   */
  private static wrap(content: string): string {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">${content}</svg>`;
  }
}
