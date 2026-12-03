import type { ExpressionSpecification, LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';
import type { DesignTokens } from '../ui/tokens';
import { readableTextColor } from '../ui/contrast';
import { buildCategoricalLegend, buildLegend, computeBreaks, DEFAULT_LEGEND_CLASSES, NO_DATA_LABEL, scoreToLegendClass } from './legend';
import type { Breaks, MaybeNumber } from './legend';
import { addBelowLabels, addDataTop, moveToDataTop } from '../map/label-order';
import { createMapOrnamentRegistrar, DEFAULT_ORNAMENT_SIZE } from '../map/raster';
import type { OrnamentImageItem, RasterEnvironment } from '../map/raster';
import {
  CLUSTER_MARKER_IMAGE_IDS,
  clusterCountLayerId,
  clusterLayerId,
  clusterOptionIssues,
  DATA_LAYER_METADATA_KEY,
  iconImageExpression,
  iconImageId,
  iconLayerId,
  interactiveIdsFor,
  IS_CLUSTER,
  IS_NOT_CLUSTER,
  labelLayerId,
  mappedValueOpacity,
  ownedLayerIds,
} from './points';
import { raiseSelectionLayers } from './selection';
import { DuplicateLayerError } from './types';
import type { LayerDef, Legend, LegendClass } from './types';

export type RuntimeValues = Readonly<Record<string, number | null | undefined>>;

export interface LayerRegistry {
  /** Throws DuplicateLayerError when the id is already registered. */
  register(def: LayerDef): void;
  list(): readonly LayerDef[];
  /** Adds the GeoJSON source (once) and one map layer per registered def whose `source` equals `sourceId`. */
  mount(map: MapLibreMap, sourceId: string, data: GeoJSON.FeatureCollection): void;
  setVisible(map: MapLibreMap, layerId: string, visible: boolean): void;
  interactiveLayerIds(): string[];
  legend(layerId: string, data: GeoJSON.FeatureCollection): Legend;
  /**
   * Paints a 'runtime-value' layer by writing feature-state only (no source or layer
   * add/remove). `values` is keyed by String(feature id). Missing or non-finite values
   * land in the "No data" class.
   */
  setRuntimeValues(map: MapLibreMap, layerId: string, values: RuntimeValues): void;
}

/** Glyph stacks served by the OpenFreeMap styles. */
const LABEL_FONT = 'Noto Sans Regular';
const COUNT_FONT = 'Noto Sans Bold';
const CLUSTER_MARKER_ICON_SIZE = 1.5;
const CLUSTER_ZOOM_DURATION_MS = 500;

/** What the registry remembers about one map, so a style reload can rebuild it. */
interface MapState {
  /** Sources that were added with cluster options. */
  clusteredSources: Set<string>;
  /** Defs whose cluster layers are on this map. */
  clusterDefIds: Set<string>;
  /** Defs whose icon images are being rendered. */
  pendingIcons: Set<string>;
  /** Click and idle listeners are attached. */
  listening: boolean;
}

function propertyValues(data: GeoJSON.FeatureCollection, property: string | undefined): MaybeNumber[] {
  if (!property) return [];
  return data.features.map((f) => {
    const v = (f.properties as Record<string, unknown> | null | undefined)?.[property];
    return typeof v === 'number' ? v : null;
  });
}

/**
 * What each icon image on a map was drawn from (SVG, size, colors), by image id. Shared by every
 * registry, because a Theme switch builds a new registry for the same map and the old images stay
 * on the map when MapLibre applies the new style in place. An image whose source changed is replaced.
 */
const iconSignatures = new WeakMap<object, Map<string, string>>();

/** FNV-1a, enough to tell two icon sources apart. */
function hashText(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

export interface LayerRegistryOptions {
  /** How point icons are rasterized. Defaults to the browser. Replace it to run without a DOM. */
  rasterEnvironment?: RasterEnvironment;
}

export function createLayerRegistry(tokens: DesignTokens, options: LayerRegistryOptions = {}): LayerRegistry {
  const defs: LayerDef[] = [];
  const breaksByLayerId = new Map<string, Breaks>();
  const mountedIdsBySource = new Map<string, number[]>();
  const lastValuesByLayerId = new Map<string, RuntimeValues>();

  const runtimeClassCount = (def: LayerDef): number =>
    Math.min(def.legend.classes ?? DEFAULT_LEGEND_CLASSES, tokens.palettes[def.palette ?? 'viridis'].length);

  const applyRuntimeValues = (map: MapLibreMap, def: LayerDef, values: RuntimeValues): void => {
    const breaks = breaksByLayerId.get(def.id);
    if (!breaks) return;
    for (const id of mountedIdsBySource.get(def.source) ?? []) {
      const raw = values[String(id)];
      const cls = scoreToLegendClass(typeof raw === 'number' ? raw : NaN, breaks);
      map.setFeatureState({ source: def.source, id }, { class: cls === 'no-data' ? -1 : cls });
    }
  };

  const runtimeColorExpression = (def: LayerDef): ExpressionSpecification => {
    const palette = paletteFor(def);
    const breaks = breaksByLayerId.get(def.id) as Breaks;
    const expr: unknown[] = ['step', ['coalesce', ['feature-state', 'class'], -1], tokens.color.noData];
    for (let i = 0; i < breaks.classCount; i++) {
      expr.push(i, palette[Math.min(i, palette.length - 1)] ?? tokens.color.accent);
    }
    return expr as ExpressionSpecification;
  };

  const paletteFor = (def: LayerDef): readonly string[] => tokens.palettes[def.palette ?? 'viridis'];

  const findDef = (layerId: string): LayerDef => {
    const def = defs.find((d) => d.id === layerId);
    if (!def) throw new RangeError(`Layer "${layerId}" is not registered`);
    return def;
  };

  const isCategorical = (def: LayerDef): boolean => def.type === 'points' && def.categorical === true;

  /** One color per category index; any other value gets the no-data color. */
  const categoricalExpression = (def: LayerDef): string | ExpressionSpecification => {
    const property = def.property;
    if (!property) return tokens.color.noData;
    const expr: unknown[] = ['match', ['get', property]];
    tokens.categorical.forEach((color, index) => expr.push(index, color));
    expr.push(tokens.color.noData);
    return expr as ExpressionSpecification;
  };

  /** Color expression using the same breaks as the legend. */
  const colorExpression = (def: LayerDef, data: GeoJSON.FeatureCollection): string | ExpressionSpecification => {
    if (isCategorical(def)) return categoricalExpression(def);
    const palette = paletteFor(def);
    const fallbackColor = palette[0] ?? tokens.color.accent;
    const property = def.property;
    if (!property) return fallbackColor;

    const requested = def.legend.classes ?? DEFAULT_LEGEND_CLASSES;
    const breaks = computeBreaks(propertyValues(data, property), Math.min(requested, palette.length));
    if (!breaks) return tokens.color.noData;

    const colorAt = (i: number): string => palette[Math.min(i, palette.length - 1)] ?? fallbackColor;
    const value: ExpressionSpecification = ['number', ['get', property]];
    let styled: string | ExpressionSpecification = colorAt(0);
    if (breaks.classCount > 1) {
      const step: unknown[] = ['step', value, colorAt(0)];
      let last = -Infinity;
      for (let i = 1; i < breaks.classCount; i++) {
        const edge = breaks.edges[i] as number;
        if (edge <= last) continue;
        last = edge;
        step.push(edge, colorAt(i));
      }
      styled = step as ExpressionSpecification;
    }
    return [
      'case',
      ['all', ['has', property], ['==', ['typeof', ['get', property]], 'number']],
      styled,
      tokens.color.noData,
    ];
  };

  // ---- Points layers: icons, labels, clustering -------------------------------------------------

  const registrar = createMapOrnamentRegistrar();
  const mapStates = new WeakMap<object, MapState>();
  const stateFor = (map: MapLibreMap): MapState => {
    let state = mapStates.get(map);
    if (state === undefined) {
      state = { clusteredSources: new Set(), clusterDefIds: new Set(), pendingIcons: new Set(), listening: false };
      mapStates.set(map, state);
    }
    return state;
  };

  const baseVisibility = (map: MapLibreMap, def: LayerDef): 'visible' | 'none' => {
    const current = map.getLayer(def.id) ? map.getLayoutProperty(def.id, 'visibility') : undefined;
    if (current === 'none' || current === 'visible') return current;
    return def.visibleByDefault === false ? 'none' : 'visible';
  };

  /** Text color for cluster counts: at least 4.5:1 against the marker fill. */
  const countTextColor = (fill: string): string => {
    try {
      return readableTextColor(fill, [tokens.color.bg, tokens.color.surface, tokens.color.text, '#000000', '#ffffff']);
    } catch {
      return '#000000';
    }
  };

  const addLabelLayer = (map: MapLibreMap, def: LayerDef, clustered: boolean): void => {
    if (def.label === undefined || map.getLayer(labelLayerId(def.id))) return;
    addDataTop(map, {
      id: labelLayerId(def.id),
      type: 'symbol',
      source: def.source,
      metadata: { [DATA_LAYER_METADATA_KEY]: true },
      ...(clustered ? { filter: IS_NOT_CLUSTER } : {}),
      layout: {
        visibility: baseVisibility(map, def),
        'text-field': ['to-string', ['coalesce', ['get', def.label.property], '']],
        'text-font': [LABEL_FONT],
        'text-size': 12,
        'text-anchor': 'top',
        'text-offset': [0, 0.9],
      },
      paint: {
        'text-color': tokens.color.text,
        'text-halo-color': tokens.color.surface,
        'text-halo-width': 1.5,
      },
    } as LayerSpecification);
  };

  /**
   * Adds the cluster marker and its count, or swaps the plain circle marker for the ornament marker
   * once that image is on the map. Never throws.
   */
  const syncClusterLayers = (map: MapLibreMap, def: LayerDef): void => {
    try {
      const id = clusterLayerId(def.id);
      const countId = clusterCountLayerId(def.id);
      const markerImage = CLUSTER_MARKER_IMAGE_IDS.find((imageId) => map.hasImage(imageId));
      const existing = map.getLayer(id);
      if (existing && (existing.type === 'symbol' || markerImage === undefined)) {
        if (!map.getLayer(countId)) addClusterCount(map, def, markerImage !== undefined);
        return;
      }
      const visibility = baseVisibility(map, def);
      if (existing) map.removeLayer(id);
      const common = {
        id,
        source: def.source,
        filter: IS_CLUSTER,
        metadata: { [DATA_LAYER_METADATA_KEY]: true },
      };
      if (markerImage !== undefined) {
        addDataTop(map, {
          ...common,
          type: 'symbol',
          layout: {
            visibility,
            'icon-image': markerImage,
            'icon-size': CLUSTER_MARKER_ICON_SIZE,
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          },
        } as LayerSpecification);
      } else {
        addDataTop(map, {
          ...common,
          type: 'circle',
          layout: { visibility },
          paint: {
            'circle-color': tokens.color.accent,
            'circle-radius': ['step', ['get', 'point_count'], 14, 10, 18, 50, 22],
            'circle-stroke-width': 2,
            'circle-stroke-color': tokens.color.surface,
          },
        } as LayerSpecification);
      }
      if (map.getLayer(countId)) {
        // Keep the count above the marker that was just re-added.
        moveToDataTop(map, countId);
      } else {
        addClusterCount(map, def, markerImage !== undefined);
      }
      raiseSelectionLayers(map);
    } catch {
      // The style is changing; the next mount or idle event tries again.
    }
  };

  const addClusterCount = (map: MapLibreMap, def: LayerDef, onMarker: boolean): void => {
    addDataTop(map, {
      id: clusterCountLayerId(def.id),
      type: 'symbol',
      source: def.source,
      filter: IS_CLUSTER,
      metadata: { [DATA_LAYER_METADATA_KEY]: true },
      layout: {
        visibility: baseVisibility(map, def),
        'text-field': ['get', 'point_count_abbreviated'],
        'text-font': [COUNT_FONT],
        'text-size': 12,
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: { 'text-color': countTextColor(onMarker ? tokens.color.text : tokens.color.accent) },
    } as LayerSpecification);
  };

  /** Draws the icon symbol layer for every mapped value whose image is on the map. */
  const applyIcons = (map: MapLibreMap, def: LayerDef): void => {
    const icon = def.icon;
    if (icon === undefined || !map.getLayer(def.id) || map.getLayer(iconLayerId(def.id))) return;
    const imageIds: Record<string, string> = {};
    for (const value of Object.keys(icon.images)) {
      const imageId = iconImageId(def.id, value);
      if (map.hasImage(imageId)) imageIds[value] = imageId;
    }
    const mapped = Object.keys(imageIds);
    if (mapped.length === 0) return; // every image failed: the circles stay

    const clustered = stateFor(map).clusteredSources.has(def.source);
    addDataTop(map, {
      id: iconLayerId(def.id),
      type: 'symbol',
      source: def.source,
      metadata: { [DATA_LAYER_METADATA_KEY]: true },
      ...(clustered ? { filter: IS_NOT_CLUSTER } : {}),
      layout: {
        visibility: baseVisibility(map, def),
        'icon-image': iconImageExpression(icon.property, imageIds),
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    } as LayerSpecification);
    // The circle of a mapped feature gives way to its icon; it stays as the hit target and fallback.
    map.setPaintProperty(def.id, 'circle-opacity', mappedValueOpacity(icon.property, mapped, 0, 1));
    map.setPaintProperty(def.id, 'circle-stroke-opacity', mappedValueOpacity(icon.property, mapped, 0, 1));
    raiseSelectionLayers(map);
  };

  /**
   * Registers each mapped image once, then adds the icon layer. Failures leave the plain circles.
   * An image already on the map that was drawn from a different source (for example the other
   * Theme's icon or colors) is replaced under the same id, so layers that name it show the new one.
   */
  const startIcons = (map: MapLibreMap, def: LayerDef): void => {
    const icon = def.icon;
    const state = stateFor(map);
    if (icon === undefined || state.pendingIcons.has(def.id)) return;
    const rasterColors = { color: tokens.color.text, accentColor: tokens.color.accent };
    const items: OrnamentImageItem[] = Object.entries(icon.images).map(([value, asset]) => ({
      id: iconImageId(def.id, value),
      svg: asset.svg,
      size: asset.mapSize ?? DEFAULT_ORNAMENT_SIZE,
    }));
    if (items.length === 0) return;
    let known = iconSignatures.get(map);
    if (known === undefined) {
      known = new Map();
      iconSignatures.set(map, known);
    }
    const signatures = new Map(
      items.map((item) => [
        item.id,
        hashText(`${item.svg}|${item.size.width}x${item.size.height}|${rasterColors.color}|${rasterColors.accentColor}`),
      ]),
    );
    for (const item of items) {
      const before = known.get(item.id);
      try {
        if (map.hasImage(item.id) && before !== undefined && before !== signatures.get(item.id)) {
          map.removeImage(item.id);
          known.delete(item.id);
        }
      } catch {
        // The style is changing; the next mount tries again.
      }
    }
    // Only images this registry adds are tracked; one placed on the map by someone else is reused as is.
    const added = items.filter((item) => !map.hasImage(item.id)).map((item) => item.id);
    state.pendingIcons.add(def.id);
    registrar
      .ensure(map, items, {
        ...rasterColors,
        ...(options.rasterEnvironment === undefined ? {} : { env: options.rasterEnvironment }),
      })
      .catch(() => undefined)
      .then(() => {
        for (const id of added) {
          try {
            if (map.hasImage(id)) known.set(id, signatures.get(id) as string);
          } catch {
            // Style gone; nothing to record.
          }
        }
        state.pendingIcons.delete(def.id);
        try {
          applyIcons(map, def);
        } catch {
          // The style was replaced while the images rendered; the next mount starts over.
        }
      });
  };

  const zoomToCluster = (map: MapLibreMap, point: { x: number; y: number }): void => {
    const state = stateFor(map);
    const ids = [...state.clusterDefIds]
      .map(clusterLayerId)
      .filter((id) => map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== 'none');
    if (ids.length === 0) return;
    const hit = map.queryRenderedFeatures(point as never, { layers: ids })[0];
    const clusterId: unknown = hit?.properties?.['cluster_id'];
    const source = hit === undefined ? undefined : map.getSource(hit.source);
    if (typeof clusterId !== 'number' || source === undefined || !('getClusterExpansionZoom' in source)) return;
    const geometry = hit?.geometry;
    if (geometry?.type !== 'Point') return;
    const [lng, lat] = geometry.coordinates;
    if (typeof lng !== 'number' || typeof lat !== 'number') return;
    const reduced =
      typeof globalThis.matchMedia === 'function' && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
    void (source as { getClusterExpansionZoom(id: number): Promise<number> })
      .getClusterExpansionZoom(clusterId)
      .then((zoom) => {
        // Camera only: the feature selection is not touched.
        map.easeTo({ center: [lng, lat], zoom, duration: reduced ? 0 : CLUSTER_ZOOM_DURATION_MS });
      })
      .catch(() => undefined);
  };

  const listenOnce = (map: MapLibreMap): void => {
    const state = stateFor(map);
    if (state.listening || typeof map.on !== 'function') return;
    state.listening = true;
    map.on('click', (e) => zoomToCluster(map, e.point));
    // The cluster marker ornament is registered asynchronously; swap it in once it exists.
    map.on('idle', () => {
      for (const id of state.clusterDefIds) {
        const def = defs.find((d) => d.id === id);
        if (def !== undefined && map.getLayer(def.id)) syncClusterLayers(map, def);
      }
    });
  };

  return {
    register(def) {
      if (defs.some((d) => d.id === def.id)) throw new DuplicateLayerError(def.id);
      const clusterIssues = clusterOptionIssues(def.id, def.cluster);
      if (clusterIssues.length > 0) throw new RangeError(clusterIssues.join('; '));
      if (def.type === 'runtime-value') {
        if (!def.range) throw new RangeError(`Layer "${def.id}" is runtime-value and requires a range`);
        const breaks = computeBreaks([def.range.min, def.range.max], runtimeClassCount(def));
        if (!breaks) throw new RangeError(`Layer "${def.id}" has a non-finite range`);
        breaksByLayerId.set(def.id, breaks);
      }
      defs.push(def);
    },

    list() {
      return [...defs];
    },

    mount(map, sourceId, data) {
      const state = stateFor(map);
      const existing = map.getSource(sourceId);
      if (existing && 'setData' in existing) {
        (existing as { setData(d: GeoJSON.FeatureCollection): void }).setData(data);
      } else if (!existing) {
        state.clusteredSources.delete(sourceId);
        // Clustering is a source option. Only a source of Point features can be clustered.
        const cluster = defs.find((d) => d.source === sourceId && d.type === 'points' && d.cluster !== undefined)
          ?.cluster;
        if (cluster !== undefined && data.features.every((f) => f.geometry?.type === 'Point')) {
          map.addSource(sourceId, {
            type: 'geojson',
            data,
            cluster: true,
            clusterMaxZoom: cluster.maxZoom,
            clusterRadius: cluster.radiusPx,
          });
          state.clusteredSources.add(sourceId);
        } else {
          map.addSource(sourceId, { type: 'geojson', data });
        }
      }
      const clustered = state.clusteredSources.has(sourceId);
      if (defs.some((d) => d.source === sourceId && d.type === 'runtime-value')) {
        mountedIdsBySource.set(
          sourceId,
          data.features.flatMap((f) => (typeof f.id === 'number' && Number.isInteger(f.id) ? [f.id] : [])),
        );
      }
      for (const def of defs) {
        if (def.source !== sourceId) continue;
        const exists = Boolean(map.getLayer(def.id));
        if (!exists) {
          const visibility = def.visibleByDefault === false ? 'none' : 'visible';
          if (def.type === 'runtime-value') {
            addBelowLabels(map, {
              id: def.id,
              type: 'fill',
              source: sourceId,
              layout: { visibility },
              paint: {
                'fill-color': runtimeColorExpression(def),
                'fill-opacity': 0.75,
                'fill-outline-color': tokens.color.border,
              },
            });
          } else if (def.type === 'choropleth') {
            addBelowLabels(map, {
              id: def.id,
              type: 'fill',
              source: sourceId,
              layout: { visibility },
              paint: {
                'fill-color': colorExpression(def, data),
                'fill-opacity': 0.75,
                'fill-outline-color': tokens.color.border,
              },
            });
          } else {
            addDataTop(map, {
              id: def.id,
              type: 'circle',
              source: sourceId,
              // On a clustered source the cluster markers are drawn by their own layers.
              ...(clustered ? { filter: IS_NOT_CLUSTER } : {}),
              layout: { visibility },
              paint: {
                'circle-color': colorExpression(def, data),
                'circle-radius': 6,
                'circle-stroke-width': isCategorical(def) ? 1.5 : 1,
                // Categorical fills can be as light as the basemap, so their outline is the text color.
                'circle-stroke-color': isCategorical(def) ? tokens.color.text : tokens.color.surface,
              },
            });
          }
        }
        if (def.type === 'points' && (def.label !== undefined || def.icon !== undefined || def.cluster !== undefined)) {
          addLabelLayer(map, def, clustered);
          if (def.cluster !== undefined && clustered) {
            state.clusterDefIds.add(def.id);
            syncClusterLayers(map, def);
            listenOnce(map);
          }
          startIcons(map, def);
        }
        if (def.type === 'runtime-value') {
          applyRuntimeValues(map, def, lastValuesByLayerId.get(def.id) ?? {});
        }
      }
    },

    setRuntimeValues(map, layerId, values) {
      const def = findDef(layerId);
      if (def.type !== 'runtime-value') {
        throw new RangeError(`Layer "${layerId}" is not a runtime-value layer`);
      }
      lastValuesByLayerId.set(layerId, values);
      applyRuntimeValues(map, def, values);
    },

    setVisible(map, layerId, visible) {
      const visibility = visible ? 'visible' : 'none';
      map.setLayoutProperty(layerId, 'visibility', visibility);
      const def = defs.find((d) => d.id === layerId);
      if (def === undefined || def.type !== 'points') return;
      // Icon, label and cluster layers follow their base layer.
      for (const id of ownedLayerIds(def)) {
        if (id !== layerId && map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visibility);
      }
    },

    interactiveLayerIds() {
      return defs.flatMap(interactiveIdsFor);
    },

    legend(layerId, data) {
      const def = findDef(layerId);
      if (def.type === 'runtime-value') {
        const breaks = breaksByLayerId.get(layerId) as Breaks;
        const palette = paletteFor(def);
        const format = def.legend.format ?? ((v: number) => String(v));
        const classes: LegendClass[] = [];
        for (let i = 0; i < breaks.classCount; i++) {
          const min = breaks.edges[i] as number;
          const max = breaks.edges[i + 1] as number;
          classes.push({
            label: `${format(min)} to ${format(max)}`,
            color: palette[Math.min(i, palette.length - 1)] as string,
            min,
            max,
          });
        }
        classes.push({ label: NO_DATA_LABEL, color: tokens.color.noData, noData: true });
        return { title: def.legend.title, classes };
      }
      if (isCategorical(def)) {
        return buildCategoricalLegend(def, propertyValues(data, def.property), tokens.categorical, tokens.color.noData);
      }
      return buildLegend(def, propertyValues(data, def.property), paletteFor(def), tokens.color.noData);
    },
  };
}
