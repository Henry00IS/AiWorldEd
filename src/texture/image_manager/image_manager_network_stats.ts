/**
 * What was fetched over the network for images (room textures fetched from the
 * room owner on demand), for the Debug Menu. The collaboration code registers
 * its provider when a room session starts, so the editor never imports it.
 */
export interface ImageManagerNetworkStats {
  thumbnails: number;
  thumbnailBytes: number;
  fulls: number;
  fullBytes: number;
  cancels: number;
  failures: number;
  queued: number;
  inFlight: number;
}

let imageManagerNetworkStatsProvider: (() => ImageManagerNetworkStats) | null = null;

/**
 * Registers where the network figures come from (the latest room session).
 *
 * @param provider Returns the figures, or null to forget the provider.
 */
export function imageManagerNetworkStatsSet(provider: (() => ImageManagerNetworkStats) | null): void {
  imageManagerNetworkStatsProvider = provider;
}

/**
 * Returns the network figures.
 *
 * @returns Figures, or null before any room was joined.
 */
export function imageManagerNetworkStats(): ImageManagerNetworkStats | null {
  return imageManagerNetworkStatsProvider?.() ?? null;
}
