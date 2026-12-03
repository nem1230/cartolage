import type { Page } from '@playwright/test';
import { expect } from './fixtures';

/** [lng, lat], GeoJSON order. */
export type LngLat = [number, number];

/** Mirrors the skeleton's test-only `E2EMapHook`, which exists only in the `VITE_E2E=1` build. */
interface MapHook {
  project(lngLat: LngLat): { x: number; y: number };
  featureState(source: string, id: string | number): Record<string, unknown>;
  sourceData(source: string): unknown;
  loaded(): boolean;
  renderedFeatureIds(source: string): (string | number)[];
}

type HookWindow = Window & { __cartolageE2E?: MapHook };

export interface Candidate {
  id: string;
  lngLat: LngLat;
  /** [west, south, east, north]. When given, the feature must span at least `minSizePx` on screen. */
  bbox?: [number, number, number, number];
}

export interface ScreenPoint {
  id: string;
  /** Viewport pixels, ready for `page.mouse`. */
  x: number;
  y: number;
  /** Distance in px to the closest other candidate. */
  nearestPx: number;
}

export interface PickOptions {
  /** Keep only candidates at least this far (px) from every other candidate. Default 0. */
  minNeighborPx?: number;
  /** Keep only candidates whose bbox is at least this wide and tall (px). Default 0. */
  minSizePx?: number;
}

/** Waits for the map to exist and for `source` to have features drawn in the view. */
export async function waitForRenderedFeatures(page: Page, source: string): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate((s) => {
          const hook = (window as HookWindow).__cartolageE2E;
          if (hook === undefined) return -1;
          return hook.renderedFeatureIds(s).length;
        }, source),
      {
        message:
          `no features of "${source}" drawn. -1 means the E2E map hook is missing: ` +
          'the server must serve a build made with VITE_E2E=1',
      },
    )
    .toBeGreaterThan(0);
}

/** Ids of the features of `source` drawn in the current view. */
export function renderedFeatureIds(page: Page, source: string): Promise<string[]> {
  return page.evaluate(
    (s) => ((window as HookWindow).__cartolageE2E?.renderedFeatureIds(s) ?? []).map(String),
    source,
  );
}

/** Feature-state flag (`selected`, `hovered`) of one feature. */
export function featureStateFlag(
  page: Page,
  source: string,
  id: string | number,
  flag: 'selected' | 'hovered',
): Promise<boolean> {
  return page.evaluate(
    ([s, i, f]) => (window as HookWindow).__cartolageE2E?.featureState(s, i)[f] === true,
    [source, id, flag] as const,
  );
}

/** The GeoJSON last given to a GeoJSON source. */
export function sourceData(page: Page, source: string): Promise<unknown> {
  return page.evaluate((s) => (window as HookWindow).__cartolageE2E?.sourceData(s) ?? null, source);
}

/**
 * The candidates that a mouse click can reach right now: inside the visible canvas and not covered
 * by a card, the legend, or a map control. Best first (most isolated).
 */
export async function clickablePoints(
  page: Page,
  candidates: readonly Candidate[],
  options: PickOptions = {},
): Promise<ScreenPoint[]> {
  const { minNeighborPx = 0, minSizePx = 0 } = options;
  return page.evaluate(
    ({ candidates: list, minNeighborPx: neighbor, minSizePx: size }) => {
      const hook = (window as HookWindow).__cartolageE2E;
      const canvas = document.querySelector('canvas.maplibregl-canvas');
      if (hook === undefined || canvas === null) return [];
      const rect = canvas.getBoundingClientRect();
      const margin = 12;
      const projected = list.map((c) => ({ c, p: hook.project(c.lngLat) }));
      const out: { id: string; x: number; y: number; nearestPx: number }[] = [];
      for (const { c, p } of projected) {
        if (
          p.x < rect.left + margin ||
          p.x > rect.right - margin ||
          p.y < rect.top + margin ||
          p.y > rect.bottom - margin
        ) {
          continue;
        }
        if (c.bbox !== undefined) {
          const sw = hook.project([c.bbox[0], c.bbox[1]]);
          const ne = hook.project([c.bbox[2], c.bbox[3]]);
          if (Math.abs(ne.x - sw.x) < size || Math.abs(ne.y - sw.y) < size) continue;
        }
        if (document.elementFromPoint(p.x, p.y) !== canvas) continue;
        let nearestPx = Infinity;
        for (const other of projected) {
          if (other.c === c) continue;
          nearestPx = Math.min(nearestPx, Math.hypot(other.p.x - p.x, other.p.y - p.y));
        }
        if (nearestPx < neighbor) continue;
        out.push({ id: c.id, x: p.x, y: p.y, nearestPx });
      }
      return out.sort((a, b) => b.nearestPx - a.nearestPx);
    },
    { candidates, minNeighborPx, minSizePx },
  );
}

/**
 * Same as `clickablePoints`, but fails with a clear message when nothing can be clicked.
 * `accept` narrows the answer after isolation was measured against every candidate, so a pin that
 * the test cannot name still counts as a neighbor.
 */
export async function firstClickable(
  page: Page,
  candidates: readonly Candidate[],
  options: PickOptions & { accept?: (id: string) => boolean } = {},
): Promise<ScreenPoint> {
  const { accept = () => true, ...pick } = options;
  let found: ScreenPoint | undefined;
  await expect
    .poll(
      async () => {
        found = (await clickablePoints(page, candidates, pick)).find((p) => accept(p.id));
        return found !== undefined;
      },
      { message: 'no candidate feature is on screen and uncovered' },
    )
    .toBe(true);
  return found!;
}

/** A real mouse click at a viewport pixel. */
export async function clickAt(page: Page, point: { x: number; y: number }): Promise<void> {
  await page.mouse.move(point.x, point.y);
  await page.mouse.click(point.x, point.y);
}

/**
 * Clicks a feature the way a person does: the pointer arrives and hovers it, then clicks.
 * The click waits for two things. The hover must have registered, which proves the map can hit-test
 * that pixel (a pointer that arrives while the map is busy gets its hover when the map goes idle).
 * And the map must be settled: MapLibre reloads a source's tiles whenever a layer is added or an
 * icon image arrives, and a click inside that window finds nothing.
 */
export async function clickFeature(
  page: Page,
  source: string,
  featureId: string | number,
  point: { x: number; y: number },
): Promise<void> {
  await page.mouse.move(point.x, point.y);
  await expect
    .poll(() => featureStateFlag(page, source, featureId, 'hovered'), {
      message: 'pointer is not hovering the feature',
    })
    .toBe(true);
  await expect
    .poll(() => page.evaluate(() => (window as HookWindow).__cartolageE2E?.loaded() ?? false), {
      message: 'map did not settle after the hover',
    })
    .toBe(true);
  await page.mouse.click(point.x, point.y);
}

/** Viewport pixel of a [lng, lat] position. */
export function project(page: Page, lngLat: LngLat): Promise<{ x: number; y: number }> {
  return page.evaluate((ll) => {
    const hook = (window as HookWindow).__cartolageE2E;
    if (hook === undefined) throw new Error('E2E map hook missing: build with VITE_E2E=1');
    return hook.project(ll);
  }, lngLat);
}
