import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import electrobunConfig from '../../electrobun.config.js';
import {
  DESKTOP_VIEW_WORKERS,
  desktopViewWorkerEntries,
  desktopViewWorkerUrl,
  type DesktopViewWorkerName,
} from '@/desktop/desktop_view_workers.js';

/** Where each worker is started from. */
const DESKTOP_VIEW_WORKER_SITES: Record<DesktopViewWorkerName, string> = {
  project_history_thumbnail_worker: 'src/project/history/thumbnail/project_history_thumbnail_encoder.ts',
  offscreen_capture_thumbnail_worker: 'src/viewports/capture/offscreen_capture_thumbnail_encoder.ts',
  image_manager_thumbnail_worker: 'src/texture/image_manager/image_manager_thumbnail_maker.ts',
  csg_boolean_worker: 'src/csg/worker/csg_boolean_worker_client.ts',
};

/** Vite's own pattern for workers it bundles (vite:worker-import-meta-url). */
const VITE_WORKER_PATTERN =
  /\bnew\s+(?:Worker|SharedWorker)\s*\(\s*(new\s+URL\s*\(\s*('[^']+'|"[^"]+"|`[^`]+`)\s*,\s*import\.meta\.url\s*(?:,\s*)?\))/g;

const names = Object.keys(DESKTOP_VIEW_WORKERS) as DesktopViewWorkerName[];

describe('desktop view workers', () => {
  it('serves each worker next to the editor bundle in the desktop app', () => {
    for (const name of names) {
      expect(desktopViewWorkerUrl(name, 'views://main_ui/index.js')?.href).toBe(`views://main_ui/${name}/index.js`);
    }
  });

  it('leaves the browser build to Vite', () => {
    expect(desktopViewWorkerUrl('project_history_thumbnail_worker', 'http://localhost:5173/src/x.ts')).toBeNull();
    expect(desktopViewWorkerUrl('project_history_thumbnail_worker', 'https://example.com/assets/index.js')).toBeNull();
    expect(desktopViewWorkerUrl('project_history_thumbnail_worker', 'file:///tmp/x.ts')).toBeNull();
    expect(desktopViewWorkerUrl('project_history_thumbnail_worker', 'not a url')).toBeNull();
    expect(desktopViewWorkerUrl('project_history_thumbnail_worker')).toBeNull();
  });

  it('builds every worker as a view inside main_ui', () => {
    const views = (electrobunConfig as unknown as { build: { views: Record<string, { entrypoint: string }> } }).build
      .views;
    expect(views['main_ui']?.entrypoint).toBe('src/desktop/main_ui/index.ts');
    for (const [view, entry] of Object.entries(desktopViewWorkerEntries())) {
      expect(views[view]).toEqual(entry);
    }
    for (const name of names) {
      expect(views[`main_ui/${name}`]?.entrypoint).toBe(DESKTOP_VIEW_WORKERS[name]);
      expect(existsSync(resolve(process.cwd(), DESKTOP_VIEW_WORKERS[name]))).toBe(true);
    }
  });

  it('starts each worker from its desktop URL and keeps the form Vite bundles', () => {
    for (const name of names) {
      const source = readFileSync(resolve(process.cwd(), DESKTOP_VIEW_WORKER_SITES[name]), 'utf8');
      expect(source).toContain(`desktopViewWorkerUrl('${name}')`);
      const vite = [...source.matchAll(VITE_WORKER_PATTERN)].map((match) => match[2]);
      expect(vite).toEqual([`'./${name}.ts'`]);
      expect(existsSync(resolve(process.cwd(), DESKTOP_VIEW_WORKER_SITES[name], '..', `${name}.ts`))).toBe(true);
    }
  });

  it("ships every worker the editor starts with Vite's pattern", () => {
    const started = new Set<string>();
    const walk = (folder: string): void => {
      for (const entry of readdirSync(folder, { withFileTypes: true })) {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (entry.name.endsWith('.ts'))
          for (const match of readFileSync(path, 'utf8').matchAll(VITE_WORKER_PATTERN))
            started.add(match[2]!.slice(1, -1).replace(/^.*\//, '').replace(/\.ts$/, ''));
      }
    };
    walk(resolve(process.cwd(), 'src'));
    expect([...started].sort()).toEqual([...names].sort());
  });
});
