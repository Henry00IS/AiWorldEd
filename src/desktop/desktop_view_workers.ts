/**
 * Workers the desktop app ships as views of their own. The desktop build
 * bundles the editor with Bun, which leaves `new Worker(new
 * URL('./x_worker.ts', import.meta.url))` as it is and emits no worker file
 * (Vite does both for the browser). So electrobun.config.ts builds each worker
 * below as a view named "main_ui/<name>", which lands as
 * views/main_ui/<name>/index.js next to the editor's own bundle, on the same
 * views://main_ui origin, served as JavaScript.
 */
export const DESKTOP_VIEW_WORKERS = {
  project_history_thumbnail_worker: 'src/project/history/thumbnail/project_history_thumbnail_worker.ts',
  offscreen_capture_thumbnail_worker: 'src/viewports/capture/offscreen_capture_thumbnail_worker.ts',
  image_manager_thumbnail_worker: 'src/texture/image_manager/image_manager_thumbnail_worker.ts',
  csg_boolean_worker: 'src/csg/worker/csg_boolean_worker.ts',
} as const;

/** Name of a worker the desktop app ships. */
export type DesktopViewWorkerName = keyof typeof DESKTOP_VIEW_WORKERS;

/** View that holds the editor; the workers are built inside its folder. */
export const DESKTOP_VIEW_WORKERS_PARENT = 'main_ui';

/** Scheme the desktop app serves its views from. */
const DESKTOP_VIEW_PROTOCOL = 'views:';

/**
 * Returns the Electrobun view entries that build the workers.
 *
 * @returns View entries keyed "main_ui/<name>".
 */
export function desktopViewWorkerEntries(): Record<string, { entrypoint: string }> {
  return Object.fromEntries(
    Object.entries(DESKTOP_VIEW_WORKERS).map(([name, entrypoint]) => [
      `${DESKTOP_VIEW_WORKERS_PARENT}/${name}`,
      { entrypoint },
    ]),
  );
}

/**
 * Returns where the desktop app serves a worker, or null outside the desktop
 * app (the browser build, where Vite's own worker URL is used instead).
 *
 * @param name Worker.
 * @param base URL of the running bundle (views://main_ui/index.js in the app).
 * @returns Worker script URL, or null.
 */
export function desktopViewWorkerUrl(name: DesktopViewWorkerName, base: string = import.meta.url): URL | null {
  let bundle: URL;
  try {
    bundle = new URL(base);
  } catch {
    return null;
  }
  if (bundle.protocol !== DESKTOP_VIEW_PROTOCOL) return null;
  return new URL(`${name}/index.js`, bundle);
}
