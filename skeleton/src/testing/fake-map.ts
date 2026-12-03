/**
 * In-memory stand-in for the parts of a MapLibre map that the skeleton's map code uses.
 * It runs in Node (no DOM, no WebGL). All ids and geometry in tests are invented.
 */

export interface FakePoint {
  x: number;
  y: number;
}

export type FakeListener = (event: never) => void;

export interface FakeLayerSpec {
  id: string;
  type: string;
  source?: string;
  layout?: Record<string, unknown>;
  paint?: Record<string, unknown>;
  filter?: unknown;
  [key: string]: unknown;
}

export interface FakeSourceSpec {
  type: string;
  data?: unknown;
  [key: string]: unknown;
}

/** One feature the fake rendering engine can return, tagged with the layer that draws it. */
export interface FakeRenderedFeature {
  layerId: string;
  id?: string | number;
  properties?: Record<string, unknown> | null;
  source?: string;
}

export interface FakeQueryCall {
  point: FakePoint;
  /** `undefined` when the caller passed no `layers` option. */
  layers: string[] | undefined;
}

export interface FakePaintCall {
  layerId: string;
  name: string;
  value: unknown;
}

export interface FakeImageSpec {
  /** Anything the caller passes as image data. The fake never inspects it. */
  data: unknown;
  options?: Record<string, unknown>;
}

export type FakeCameraMethod = 'easeTo' | 'flyTo' | 'fitBounds' | 'jumpTo';

export interface FakeCameraCall {
  method: FakeCameraMethod;
  /** The first argument: camera options for `easeTo`/`flyTo`/`jumpTo`, bounds for `fitBounds`. */
  target: unknown;
  /** The options object (for `fitBounds` the second argument; for the others the first). */
  options: Record<string, unknown>;
  /** `options.duration`; 0 for `jumpTo`; `undefined` when the caller gave none. */
  duration: number | undefined;
}

export interface FakeMap {
  // Events
  on(type: string, listener: FakeListener): this;
  off(type: string, listener: FakeListener): this;
  /** Calls every listener registered for `type`. Mouse-like events default to point (0, 0). */
  fire(type: string, event?: unknown): void;
  listenerCount(type: string): number;

  // Canvas
  getCanvas(): { style: { cursor: string } };

  // Layers
  /**
   * Adds `spec` on top of the stack, or just below `beforeId`. Like MapLibre, an unknown `beforeId`
   * fires an `error` event and adds nothing.
   */
  addLayer(spec: FakeLayerSpec, beforeId?: string): this;
  removeLayer(id: string): this;
  /** Moves an existing layer on top of the stack, or just below `beforeId`. */
  moveLayer(id: string, beforeId?: string): this;
  getLayer(id: string): FakeLayerSpec | undefined;
  setLayoutProperty(id: string, name: string, value: unknown): this;
  getLayoutProperty(id: string, name: string): unknown;
  /** Throws when the layer does not exist (stricter than MapLibre, which fires `error`). */
  setPaintProperty(id: string, name: string, value: unknown): this;
  getPaintProperty(id: string, name: string): unknown;
  /** Every `setPaintProperty` call, in order. */
  readonly paintCalls: FakePaintCall[];
  /** Layer ids in stack order, bottom first. */
  layerIds(): string[];

  // Images
  /** Throws when the id is already registered (MapLibre fires an `error` event instead). */
  addImage(id: string, data: unknown, options?: Record<string, unknown>): this;
  hasImage(id: string): boolean;
  /** Removing an id that is not registered is a no-op. */
  removeImage(id: string): this;
  /** Registered image ids in registration order. */
  imageIds(): string[];
  getImageSpec(id: string): FakeImageSpec | undefined;

  // Camera
  easeTo(options: Record<string, unknown>): this;
  flyTo(options: Record<string, unknown>): this;
  fitBounds(bounds: unknown, options?: Record<string, unknown>): this;
  jumpTo(options: Record<string, unknown>): this;
  /** Every camera call, in order. */
  readonly cameraCalls: FakeCameraCall[];

  // Style replay
  /**
   * Layers that belong to the basemap style. They replace the current basemap layers now,
   * go to the bottom of the stack, and are re-created on every `resetStyle()`.
   */
  setBaseLayers(specs: readonly FakeLayerSpec[]): void;
  /** Fires `style.load` without clearing anything, like a duplicate event from the engine. */
  replayStyleLoad(): void;
  /** Number of `style.load` events fired by `resetStyle()` and `replayStyleLoad()`. */
  readonly styleLoadCount: number;
  /** Error events fired by the fake (unknown `beforeId`). */
  readonly errors: Error[];

  // Sources
  addSource(id: string, spec: FakeSourceSpec): this;
  removeSource(id: string): this;
  getSource(id: string): FakeSourceSpec | undefined;

  // Feature state (merge semantics, like MapLibre)
  setFeatureState(target: { source: string; id: string | number }, state: Record<string, unknown>): void;
  getFeatureState(target: { source: string; id: string | number }): Record<string, unknown>;
  /** Snapshot of the whole table, keyed `source:id`. */
  featureStates(): Record<string, Record<string, unknown>>;

  // Rendering engine
  queryRenderedFeatures(
    point: FakePoint,
    options?: { layers?: string[] },
  ): Array<{
    id?: string | number;
    properties: Record<string, unknown> | null;
    source: string;
    layer: { id: string };
  }>;
  /** Replaces the features the fake engine can return. Order is topmost first. */
  setRenderedFeatures(features: readonly FakeRenderedFeature[]): void;
  /** When true, the engine ignores the `layers` option and returns every configured feature. */
  ignoreLayersOption: boolean;
  /** Every `queryRenderedFeatures` call, in order. */
  readonly queryCalls: FakeQueryCall[];

  /**
   * Drops all layers, sources, images and feature state, re-creates the base layers,
   * then fires `style.load`.
   */
  resetStyle(): void;

  // Style loading state (models MapLibre's `isStyleLoaded()`)
  /** Defaults to true, so existing tests behave as before. */
  isStyleLoaded(): boolean;
  /** Flips the flag. Setting it to true fires `idle`, like the engine when tiles finish. */
  setStyleLoaded(loaded: boolean): void;
  /** A truthy object, standing in for the style document. */
  getStyle(): object | undefined;
  /**
   * When true and the style is not loaded, `addSource` and `addLayer` throw
   * `Error('Style is not done loading')`, like MapLibre. Defaults to false.
   */
  strictStyleLoading: boolean;
}

function stateKey(target: { source: string; id: string | number }): string {
  return `${target.source}:${String(target.id)}`;
}

export function createFakeMap(): FakeMap {
  const listeners = new Map<string, Set<FakeListener>>();
  const layers = new Map<string, FakeLayerSpec>();
  /** Stack order, bottom first. Mirrors the keys of `layers`. */
  let order: string[] = [];
  const images = new Map<string, FakeImageSpec>();
  const paintCalls: FakePaintCall[] = [];
  const cameraCalls: FakeCameraCall[] = [];
  const errors: Error[] = [];
  let baseLayers: FakeLayerSpec[] = [];
  let styleLoadCount = 0;
  const sources = new Map<string, FakeSourceSpec>();
  const states = new Map<string, Record<string, unknown>>();
  const canvas = { style: { cursor: '' } };
  let rendered: FakeRenderedFeature[] = [];
  const queryCalls: FakeQueryCall[] = [];
  let styleLoaded = true;
  const guardStyle = (): void => {
    if (map.strictStyleLoading && !styleLoaded) throw new Error('Style is not done loading');
  };

  const insertLayer = (spec: FakeLayerSpec, beforeId: string | undefined): boolean => {
    if (beforeId !== undefined && !layers.has(beforeId)) {
      const error = new Error(`Cannot add layer "${spec.id}" before non-existing layer "${beforeId}".`);
      errors.push(error);
      map.fire('error', { type: 'error', error });
      return false;
    }
    layers.set(spec.id, {
      ...spec,
      layout: { ...(spec.layout ?? {}) },
      ...(spec.paint === undefined ? {} : { paint: { ...spec.paint } }),
    });
    const at = beforeId === undefined ? order.length : order.indexOf(beforeId);
    order.splice(at, 0, spec.id);
    return true;
  };
  const record = (method: FakeCameraMethod, target: unknown, options: Record<string, unknown>): void => {
    const duration = method === 'jumpTo' ? 0 : (options['duration'] as number | undefined);
    cameraCalls.push({ method, target, options, duration });
  };

  const map: FakeMap = {
    ignoreLayersOption: false,
    strictStyleLoading: false,
    queryCalls,
    paintCalls,
    cameraCalls,
    errors,
    get styleLoadCount() {
      return styleLoadCount;
    },

    on(type, listener) {
      let set = listeners.get(type);
      if (set === undefined) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
      return map;
    },
    off(type, listener) {
      listeners.get(type)?.delete(listener);
      return map;
    },
    fire(type, event) {
      const payload = event ?? { type, point: { x: 0, y: 0 } };
      for (const listener of [...(listeners.get(type) ?? [])]) {
        (listener as (e: unknown) => void)(payload);
      }
    },
    listenerCount(type) {
      return listeners.get(type)?.size ?? 0;
    },

    getCanvas: () => canvas,

    addLayer(spec, beforeId) {
      guardStyle();
      if (layers.has(spec.id)) throw new Error(`Layer "${spec.id}" already exists.`);
      insertLayer(spec, beforeId);
      return map;
    },
    removeLayer(id) {
      layers.delete(id);
      order = order.filter((x) => x !== id);
      return map;
    },
    moveLayer(id, beforeId) {
      const layer = layers.get(id);
      if (layer === undefined) throw new Error(`Layer "${id}" does not exist.`);
      if (beforeId !== undefined && !layers.has(beforeId)) {
        const error = new Error(`Cannot move layer "${id}" before non-existing layer "${beforeId}".`);
        errors.push(error);
        map.fire('error', { type: 'error', error });
        return map;
      }
      order = order.filter((x) => x !== id);
      order.splice(beforeId === undefined ? order.length : order.indexOf(beforeId), 0, id);
      return map;
    },
    getLayer: (id) => layers.get(id),
    setPaintProperty(id, name, value) {
      const layer = layers.get(id);
      if (layer === undefined) throw new Error(`Layer "${id}" does not exist.`);
      layer.paint = { ...(layer.paint ?? {}), [name]: value };
      paintCalls.push({ layerId: id, name, value });
      return map;
    },
    getPaintProperty(id, name) {
      const layer = layers.get(id);
      if (layer === undefined) throw new Error(`Layer "${id}" does not exist.`);
      return layer.paint?.[name];
    },

    addImage(id, data, options) {
      if (images.has(id)) throw new Error(`An image named "${id}" already exists.`);
      images.set(id, { data, ...(options === undefined ? {} : { options }) });
      return map;
    },
    hasImage: (id) => images.has(id),
    removeImage(id) {
      images.delete(id);
      return map;
    },
    imageIds: () => [...images.keys()],
    getImageSpec: (id) => images.get(id),

    easeTo(options) {
      record('easeTo', options, options);
      return map;
    },
    flyTo(options) {
      record('flyTo', options, options);
      return map;
    },
    fitBounds(bounds, options) {
      record('fitBounds', bounds, options ?? {});
      return map;
    },
    jumpTo(options) {
      record('jumpTo', options, options);
      return map;
    },

    setBaseLayers(specs) {
      const old = new Set(baseLayers.map((s) => s.id));
      for (const id of old) layers.delete(id);
      order = order.filter((id) => !old.has(id));
      baseLayers = specs.map((s) => ({ ...s }));
      // Base layers sit at the bottom of the stack, in the given order.
      const kept = order;
      order = [];
      for (const spec of baseLayers) insertLayer(spec, undefined);
      order = [...order, ...kept];
    },
    replayStyleLoad() {
      styleLoadCount += 1;
      map.fire('style.load', { type: 'style.load' });
    },
    setLayoutProperty(id, name, value) {
      const layer = layers.get(id);
      if (layer === undefined) throw new Error(`Layer "${id}" does not exist.`);
      layer.layout = { ...(layer.layout ?? {}), [name]: value };
      return map;
    },
    getLayoutProperty(id, name) {
      const layer = layers.get(id);
      if (layer === undefined) throw new Error(`Layer "${id}" does not exist.`);
      return layer.layout?.[name];
    },
    layerIds: () => [...order],

    addSource(id, spec) {
      guardStyle();
      if (sources.has(id)) throw new Error(`Source "${id}" already exists.`);
      sources.set(id, spec);
      return map;
    },
    removeSource(id) {
      sources.delete(id);
      return map;
    },
    getSource: (id) => sources.get(id),

    setFeatureState(target, state) {
      const key = stateKey(target);
      states.set(key, { ...(states.get(key) ?? {}), ...state });
    },
    getFeatureState: (target) => ({ ...(states.get(stateKey(target)) ?? {}) }),
    featureStates() {
      const out: Record<string, Record<string, unknown>> = {};
      for (const [key, value] of states) out[key] = { ...value };
      return out;
    },

    queryRenderedFeatures(point, options) {
      const asked = options?.layers;
      queryCalls.push({ point, layers: asked === undefined ? undefined : [...asked] });
      const honored = map.ignoreLayersOption || asked === undefined ? null : new Set(asked);
      return rendered
        .filter((f) => honored === null || honored.has(f.layerId))
        .map((f) => ({
          ...(f.id !== undefined ? { id: f.id } : {}),
          properties: f.properties === undefined ? {} : f.properties,
          source: f.source ?? layers.get(f.layerId)?.source ?? '',
          layer: { id: f.layerId },
        }));
    },
    setRenderedFeatures(features) {
      rendered = [...features];
    },

    isStyleLoaded: () => styleLoaded,
    setStyleLoaded(loaded) {
      styleLoaded = loaded;
      if (loaded) map.fire('idle', { type: 'idle' });
    },
    getStyle: () => ({
      layers: order.flatMap((id) => {
        const layer = layers.get(id);
        return layer === undefined ? [] : [layer];
      }),
    }),

    resetStyle() {
      layers.clear();
      order = [];
      sources.clear();
      states.clear();
      images.clear();
      for (const spec of baseLayers) insertLayer(spec, undefined);
      styleLoadCount += 1;
      map.fire('style.load', { type: 'style.load' });
    },
  };
  return map;
}
