import { vrBreadcrumbs, type VrBreadcrumbs } from './vr_breadcrumbs.js';

/** Browser brand list entry from User-Agent Client Hints. */
interface VrBrowserBrand {
  /** Brand name, e.g. "Google Chrome". */
  readonly brand: string;
  /** Version, e.g. "156.0.7600.40". */
  readonly version: string;
}

/** High-entropy User-Agent Client Hints the breadcrumbs read. */
interface VrBrowserHints {
  /** Full browser versions. */
  readonly fullVersionList?: readonly VrBrowserBrand[];
  /** Operating system name. */
  readonly platform?: string;
  /** Operating system version. */
  readonly platformVersion?: string;
}

/** The parts of `navigator` the breadcrumbs read. */
export interface VrBrowserNavigator {
  /** User agent string. */
  readonly userAgent: string;
  /** User-Agent Client Hints (Chromium only). */
  readonly userAgentData?: { getHighEntropyValues(hints: string[]): Promise<VrBrowserHints> };
}

/**
 * Writes the browser and its version to the breadcrumbs: the user agent at
 * once, then the full Chrome or Edge version once the browser reports it. WebXR
 * does not expose which OpenXR runtime serves the session.
 *
 * @param crumbs Start-up trail.
 * @param nav Navigator (defaults to the page's).
 * @returns Resolves after the full version was written or proved unavailable.
 */
export async function vrBrowserCrumbs(
  crumbs: VrBreadcrumbs = vrBreadcrumbs,
  nav: VrBrowserNavigator | undefined = typeof navigator === 'undefined' ? undefined : navigator,
): Promise<void> {
  if (!nav) return;
  crumbs.add(`browser: ${nav.userAgent}`);
  try {
    const hints = await nav.userAgentData?.getHighEntropyValues(['fullVersionList', 'platformVersion']);
    if (hints) crumbs.add(`browser versions: ${vrBrowserHintsDescribe(hints)}`);
  } catch {
    crumbs.add('browser versions: not reported');
  }
}

/**
 * Describes client hints for the breadcrumbs.
 *
 * @param hints Client hints.
 * @returns E.g. "Google Chrome 156.0.7600.40, Chromium 156.0.7600.40 on Windows
 *   19.0.0".
 */
export function vrBrowserHintsDescribe(hints: VrBrowserHints): string {
  const brands = (hints.fullVersionList ?? []).filter((entry) => !/not.?a.?brand/i.test(entry.brand));
  const list = brands.map((entry) => `${entry.brand} ${entry.version}`).join(', ') || 'unknown';
  return `${list} on ${hints.platform ?? 'unknown'} ${hints.platformVersion ?? ''}`.trim();
}
