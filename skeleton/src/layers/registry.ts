import type { ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl';
import type { DesignTokens } from '../ui/tokens';
import { buildLegend, computeBreaks, DEFAULT_LEGEND_CLASSES, NO_DATA_LABEL, scoreToLegendClass } from './legend';
import type { Breaks, MaybeNumber } from './legend';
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

function propertyValues(data: GeoJSON.FeatureCollection, property: string | undefined): MaybeNumber[] {
  if (!property) return [];
  return data.features.map((f) => {
    const v = (f.properties as Record<string, unknown> | null | undefined)?.[property];
    return typeof v === 'number' ? v : null;
  });
}

export function createLayerRegistry(tokens: DesignTokens): LayerRegistry {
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

  /** Color expression using the same breaks as the legend. */
  const colorExpression = (def: LayerDef, data: GeoJSON.FeatureCollection): string | ExpressionSpecification => {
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

  return {
    register(def) {
      if (defs.some((d) => d.id === def.id)) throw new DuplicateLayerError(def.id);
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
      const existing = map.getSource(sourceId);
      if (existing && 'setData' in existing) {
        (existing as { setData(d: GeoJSON.FeatureCollection): void }).setData(data);
      } else if (!existing) {
        map.addSource(sourceId, { type: 'geojson', data });
      }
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
            map.addLayer({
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
            map.addLayer({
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
            map.addLayer({
              id: def.id,
              type: 'circle',
              source: sourceId,
              layout: { visibility },
              paint: {
                'circle-color': colorExpression(def, data),
                'circle-radius': 6,
                'circle-stroke-width': 1,
                'circle-stroke-color': tokens.color.surface,
              },
            });
          }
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
      map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
    },

    interactiveLayerIds() {
      return defs.map((d) => d.id);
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
      return buildLegend(def, propertyValues(data, def.property), paletteFor(def), tokens.color.noData);
    },
  };
}
