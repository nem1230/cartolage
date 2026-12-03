import type { GeoJSONSource, LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';
import { raiseSelectionLayers } from '../layers/selection';
import type { ScoredItem } from '../scoring/index';
import type { ShellTheme } from '../ui/store';
import { addOverlayTop } from './label-order';
import { isStyleNotReadyError } from './mount-scheduler';
import { createMapOrnamentRegistrar } from './raster';
import type { MapOrnamentRegistrar, OrnamentImageItem, RasterOptions } from './raster';

/**
 * Extra map content supplied by an app: GeoJSON sources, the layers that draw them, and the
 * images (inline SVG) those layers use. Mounted in the overlay tier: above every basemap layer and
 * every data layer, below the hover and selection layers.
 */
export interface MapOverlaySpec {
  /** Source id -> data. Each becomes a GeoJSON source; `setData` is used when the data changes. */
  sources: Readonly<Record<string, GeoJSON.FeatureCollection>>;
  /** MapLibre layer specs, bottom first. Mounted in the overlay tier, in this order. */
  layers: readonly LayerSpecification[];
  /** Images registered before the layers render. A failed image leaves the layer without it. */
  images?: readonly OrnamentImageItem[];
}

/** What an app's `mapOverlay` callback receives. */
export interface MapOverlayContext<F> {
  theme: ShellTheme;
  items: ScoredItem<F>[];
}

/**
 * Builds the overlay from the ranked items and Theme. A builder may also read state that lives
 * outside the shell (its own store); it then offers `subscribe` so the overlay is built again when
 * that state changes.
 */
export interface MapOverlayBuilder<F> {
  (context: MapOverlayContext<F>): MapOverlaySpec;
  /** Calls `listener` whenever state the builder reads has changed. Returns the unsubscribe function. */
  subscribe?: (listener: () => void) => () => void;
}

export const EMPTY_MAP_OVERLAY: MapOverlaySpec = Object.freeze({ sources: {}, layers: [] });

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPositive(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0;
}

/** Keeps the well-formed parts of `raw`. A malformed spec becomes an empty one; never throws. */
export function sanitizeMapOverlay(raw: unknown): MapOverlaySpec {
  if (!isRecord(raw)) return EMPTY_MAP_OVERLAY;

  const sources: Record<string, GeoJSON.FeatureCollection> = {};
  if (isRecord(raw['sources'])) {
    for (const [id, data] of Object.entries(raw['sources'])) {
      if (isRecord(data) && data['type'] === 'FeatureCollection' && Array.isArray(data['features'])) {
        sources[id] = data as unknown as GeoJSON.FeatureCollection;
      }
    }
  }

  const layers: LayerSpecification[] = [];
  const seen = new Set<string>();
  if (Array.isArray(raw['layers'])) {
    for (const layer of raw['layers'] as unknown[]) {
      if (!isRecord(layer) || typeof layer['id'] !== 'string' || typeof layer['type'] !== 'string') continue;
      if (seen.has(layer['id'])) continue;
      seen.add(layer['id']);
      layers.push(layer as unknown as LayerSpecification);
    }
  }

  const images: OrnamentImageItem[] = [];
  if (Array.isArray(raw['images'])) {
    const imageIds = new Set<string>();
    for (const image of raw['images'] as unknown[]) {
      if (!isRecord(image) || typeof image['id'] !== 'string' || typeof image['svg'] !== 'string') continue;
      const size = image['size'];
      if (!isRecord(size) || !isPositive(size['width']) || !isPositive(size['height'])) continue;
      if (imageIds.has(image['id'])) continue;
      imageIds.add(image['id']);
      images.push({ id: image['id'], svg: image['svg'], size: { width: size['width'], height: size['height'] } });
    }
  }

  return { sources, layers, images };
}

/** Runs the app callback. A missing callback, a throw, or a malformed result gives an empty spec. */
export function resolveMapOverlay<F>(
  builder: MapOverlayBuilder<F> | undefined,
  context: MapOverlayContext<F>,
): MapOverlaySpec {
  if (typeof builder !== 'function') return EMPTY_MAP_OVERLAY;
  try {
    return sanitizeMapOverlay(builder(context));
  } catch {
    return EMPTY_MAP_OVERLAY;
  }
}

export interface MapOverlayMounter {
  /**
   * Makes the map show `spec` and nothing left over from an earlier spec. Safe to call again with
   * the same or a new spec, and after a style swap. Returns false only when the style was not ready
   * (retry later); every other problem is swallowed and leaves the affected item out.
   */
  mount(map: MapLibreMap, spec: MapOverlaySpec, options?: RasterOptions): boolean;
  /** Removes everything this mounter added to `map`. */
  clear(map: MapLibreMap): void;
}

interface OverlayState {
  /** Source id -> the data object last given to the map. */
  sources: Map<string, unknown>;
  /** Layer id -> serialized spec last added. */
  layers: Map<string, string>;
  /** Image id -> serialized item. */
  images: Map<string, string>;
  /** Image ids being rasterized. */
  pending: Set<string>;
}

function attempt<T>(fn: () => T): T | undefined {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

function serialize(value: unknown): string | undefined {
  try {
    return JSON.stringify(value);
  } catch {
    return undefined;
  }
}

export function createMapOverlayMounter(
  registrar: MapOrnamentRegistrar = createMapOrnamentRegistrar(),
): MapOverlayMounter {
  const states = new WeakMap<object, OverlayState>();
  const stateFor = (map: object): OverlayState => {
    let state = states.get(map);
    if (state === undefined) {
      state = { sources: new Map(), layers: new Map(), images: new Map(), pending: new Set() };
      states.set(map, state);
    }
    return state;
  };

  function removeLayerSafely(map: MapLibreMap, state: OverlayState, id: string): void {
    attempt(() => {
      if (map.getLayer(id) !== undefined) map.removeLayer(id);
    });
    state.layers.delete(id);
  }

  function mountImages(
    map: MapLibreMap,
    state: OverlayState,
    images: readonly OrnamentImageItem[],
    options: RasterOptions,
  ): void {
    const wanted = new Map(images.map((image) => [image.id, serialize([image.svg, image.size]) ?? image.svg]));
    for (const [id, signature] of [...state.images]) {
      const gone = !wanted.has(id);
      const changed = !gone && wanted.get(id) !== signature;
      const lost = !(attempt(() => map.hasImage(id)) ?? false) && !state.pending.has(id);
      if (gone || changed) attempt(() => (map.hasImage(id) ? map.removeImage(id) : undefined));
      if (gone || changed || lost) state.images.delete(id);
    }
    const fresh = images.filter((image) => !state.images.has(image.id));
    if (fresh.length === 0) return;
    for (const image of fresh) {
      state.images.set(image.id, wanted.get(image.id) ?? image.svg);
      state.pending.add(image.id);
    }
    const settle = (): void => {
      for (const image of fresh) {
        state.pending.delete(image.id);
        // A failed image is forgotten so a later mount tries it again; the layer stays plain.
        if (!(attempt(() => map.hasImage(image.id)) ?? false)) state.images.delete(image.id);
      }
    };
    attempt(() => registrar.ensure(map, fresh, options).then(settle, settle));
  }

  return {
    mount(map, spec, options = {}) {
      const state = stateFor(map);
      const clean = sanitizeMapOverlay(spec);

      // A style swap drops sources and layers; forget what the map no longer has.
      for (const id of [...state.layers.keys()]) {
        if (attempt(() => map.getLayer(id)) === undefined) state.layers.delete(id);
      }
      for (const id of [...state.sources.keys()]) {
        if (attempt(() => map.getSource(id)) === undefined) state.sources.delete(id);
      }

      // Remove what the new spec no longer has: layers first, then the sources they used.
      const wantedLayers = new Set(clean.layers.map((layer) => layer.id));
      for (const id of [...state.layers.keys()]) {
        if (!wantedLayers.has(id)) removeLayerSafely(map, state, id);
      }
      for (const id of [...state.sources.keys()]) {
        if (id in clean.sources) continue;
        for (const layerId of [...state.layers.keys()]) {
          const layer = attempt(() => map.getLayer(layerId)) as { source?: string } | undefined;
          if (layer?.source === id) removeLayerSafely(map, state, layerId);
        }
        attempt(() => map.removeSource(id));
        state.sources.delete(id);
      }

      for (const [id, data] of Object.entries(clean.sources)) {
        try {
          if (state.sources.has(id)) {
            if (state.sources.get(id) === data) continue;
            const source = map.getSource(id);
            if (source !== undefined && 'setData' in source) (source as GeoJSONSource).setData(data);
            state.sources.set(id, data);
          } else if (map.getSource(id) === undefined) {
            map.addSource(id, { type: 'geojson', data });
            state.sources.set(id, data);
          }
          // Otherwise the id belongs to someone else: leave it alone.
        } catch (error) {
          if (isStyleNotReadyError(error)) return false;
        }
      }

      // Later layers must stay above earlier ones, so once one is (re)added the rest follow it.
      let added = false;
      for (const layer of clean.layers) {
        const signature = serialize(layer);
        if (signature === undefined) continue;
        const known = state.layers.get(layer.id);
        if (known === signature && !added) continue;
        if (known === undefined && attempt(() => map.getLayer(layer.id)) !== undefined) continue;
        if (known !== undefined) removeLayerSafely(map, state, layer.id);
        try {
          addOverlayTop(map, layer);
          state.layers.set(layer.id, signature);
          added = true;
        } catch (error) {
          if (isStyleNotReadyError(error)) return false;
        }
      }
      // The hover and selection layers stay above every other layer, including these.
      if (added) raiseSelectionLayers(map);

      mountImages(map, state, clean.images ?? [], options);
      return true;
    },

    clear(map) {
      const state = states.get(map);
      attempt(() => registrar.release(map));
      if (state === undefined) return;
      for (const id of [...state.layers.keys()]) removeLayerSafely(map, state, id);
      for (const id of [...state.sources.keys()]) attempt(() => map.removeSource(id));
      for (const id of [...state.images.keys()]) {
        attempt(() => (map.hasImage(id) ? map.removeImage(id) : undefined));
      }
      states.delete(map);
      // With the overlay gone, hover and selection layers return to the placement the rest of the map needs.
      raiseSelectionLayers(map);
    },
  };
}
