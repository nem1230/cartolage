import type { Map as MapLibreMap } from 'maplibre-gl';
import type { LngLat } from '../area/index';
import { HOVER_LAYER_PREFIX, SELECTION_LAYER_PREFIX } from './label-order';

/**
 * Test-only handle on the map, for browser end-to-end tests. Clicking a WebGL canvas at a computed
 * pixel is the one thing a test cannot do from the DOM, so this exposes just enough to find that
 * pixel and to read back what the map did.
 *
 * It is installed only when `import.meta.env.VITE_E2E === '1'` (see `MapShell`). Vite replaces that
 * expression at build time, so a normal build drops this module.
 */
export interface E2EMapHook {
  /** Viewport pixel (what `page.mouse` takes) of a [lng, lat] position. */
  project(lngLat: LngLat): { x: number; y: number };
  /** Feature-state of one feature of a GeoJSON source (`selected`, `hovered`). `{}` when unknown. */
  featureState(source: string, id: string | number): Record<string, unknown>;
  /** The data last given to a GeoJSON source, or null when the source is missing. */
  sourceData(source: string): unknown;
  /** True when the style, sources and tiles have finished loading (MapLibre's `map.loaded()`). */
  loaded(): boolean;
  /**
   * Ids of the features of a source that its data layers draw in the current view (deduplicated).
   * The hover and selection highlight layers are not counted: they exist before the data layers.
   */
  renderedFeatureIds(source: string): (string | number)[];
}

declare global {
  interface Window {
    __cartolageE2E?: E2EMapHook;
  }
}

export function installE2EHook(map: MapLibreMap): () => void {
  const hook: E2EMapHook = {
    project(lngLat) {
      const p = map.project(lngLat);
      const rect = map.getCanvas().getBoundingClientRect();
      return { x: rect.left + p.x, y: rect.top + p.y };
    },
    featureState(source, id) {
      if (map.getSource(source) === undefined) return {};
      return { ...(map.getFeatureState({ source, id }) as Record<string, unknown>) };
    },
    sourceData(source) {
      const s = map.getSource(source) as { serialize?: () => { data?: unknown } } | undefined;
      return s?.serialize?.().data ?? null;
    },
    loaded() {
      return map.loaded();
    },
    renderedFeatureIds(source) {
      if (map.getSource(source) === undefined) return [];
      const ids = new Set<string | number>();
      for (const f of map.queryRenderedFeatures()) {
        if (f.source !== source || f.id === undefined) continue;
        const layerId = f.layer.id;
        if (layerId.startsWith(HOVER_LAYER_PREFIX) || layerId.startsWith(SELECTION_LAYER_PREFIX)) continue;
        ids.add(f.id);
      }
      return [...ids];
    },
  };
  window.__cartolageE2E = hook;
  return () => {
    if (window.__cartolageE2E === hook) delete window.__cartolageE2E;
  };
}
