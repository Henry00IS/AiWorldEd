/**
 * Writes the three eigenvalues of a symmetric 3×3 matrix in ascending order,
 * using the closed-form trigonometric solution. Results are clamped to zero or
 * above and never NaN.
 *
 * @param xx Entry (0,0).
 * @param yy Entry (1,1).
 * @param zz Entry (2,2).
 * @param xy Entry (0,1) = (1,0).
 * @param xz Entry (0,2) = (2,0).
 * @param yz Entry (1,2) = (2,1).
 * @param target Receives ascending eigenvalues.
 * @returns The target array.
 */
export function writeSymmetricEigenvalues(
  xx: number,
  yy: number,
  zz: number,
  xy: number,
  xz: number,
  yz: number,
  target: number[],
): number[] {
  const offDiagonal = xy * xy + xz * xz + yz * yz;
  if (offDiagonal <= 1e-18) {
    return writeAscending(xx, yy, zz, target);
  }
  const mean = (xx + yy + zz) / 3;
  const deviation = Math.sqrt(((xx - mean) ** 2 + (yy - mean) ** 2 + (zz - mean) ** 2 + 2 * offDiagonal) / 6);
  if (deviation <= 1e-12) {
    return writeAscending(mean, mean, mean, target);
  }
  const halfDeterminant = scaledDeterminant(xx - mean, yy - mean, zz - mean, xy, xz, yz, deviation) / 2;
  const angle = Math.acos(Math.min(1, Math.max(-1, halfDeterminant))) / 3;
  const largest = mean + 2 * deviation * Math.cos(angle);
  const smallest = mean + 2 * deviation * Math.cos(angle + (2 * Math.PI) / 3);
  return writeAscending(largest, smallest, 3 * mean - largest - smallest, target);
}

/**
 * Determinant of the shifted matrix divided by the cube of the deviation.
 *
 * @param a Shifted entry (0,0).
 * @param b Shifted entry (1,1).
 * @param c Shifted entry (2,2).
 * @param xy Entry (0,1).
 * @param xz Entry (0,2).
 * @param yz Entry (1,2).
 * @param deviation Matrix deviation scale.
 * @returns Scaled determinant.
 */
function scaledDeterminant(
  a: number,
  b: number,
  c: number,
  xy: number,
  xz: number,
  yz: number,
  deviation: number,
): number {
  const inverse = 1 / deviation;
  const pa = a * inverse;
  const pb = b * inverse;
  const pc = c * inverse;
  const pxy = xy * inverse;
  const pxz = xz * inverse;
  const pyz = yz * inverse;
  return pa * (pb * pc - pyz * pyz) - pxy * (pxy * pc - pyz * pxz) + pxz * (pxy * pyz - pb * pxz);
}

/**
 * Writes three values sorted ascending and clamped at zero.
 *
 * @param first First value.
 * @param second Second value.
 * @param third Third value.
 * @param target Receives the sorted values.
 * @returns The target array.
 */
function writeAscending(first: number, second: number, third: number, target: number[]): number[] {
  const low = Math.min(first, second, third);
  const high = Math.max(first, second, third);
  const middle = first + second + third - low - high;
  target[0] = Math.max(0, low);
  target[1] = Math.max(0, middle);
  target[2] = Math.max(0, high);
  return target;
}
