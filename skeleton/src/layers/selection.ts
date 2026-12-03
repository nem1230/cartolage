import type { ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl';
import {
  addBelowLabels,
  firstLabelLayerId,
  hasTopTierLayers,
  HOVER_LAYER_PREFIX,
  SELECTION_LAYER_PREFIX,
} from '../map/label-order';
import type { DesignTokens } from '../ui/tokens';

export interface SelectionOutline {
  /**
   * Adds (once) the hover layers (a line and a point ring), then a halo line layer, an accent outline
   * line layer and a point ring layer for `sourceId`, and rebuilds the id lookup from `data`. Every
   * highlight layer is drawn from feature-state only (width 0 until `hovered` or `selected` is set), so
   * `select` and `hover` never add a layer, add a source or set source data. Adding a layer makes
   * MapLibre reload the source's tiles, and while it does, clicks and hovers find nothing.
   * Does nothing when the source is not on the map. Safe to call repeatedly.
   */
  mount(map: MapLibreMap, sourceId: string, data: GeoJSON.FeatureCollection): void;
  /**
   * Outlines the feature whose String(id) is `id` and clears the previous one.
   * `null` clears. Unknown ids and missing sources are a no-op.
   */
  select(map: MapLibreMap, id: string | null): void;
  /**
   * Paints the feature whose String(id) is `id` with the hover style and clears the previous one.
   * `null` clears. The hover style differs from the selected style (text color, thinner line), and a
   * feature that is also selected shows only the selected style. Sets feature-state only; the layers
   * come from `mount`. Never throws: hover is cosmetic.
   */
  hover(map: MapLibreMap, id: string | null): void;
}

const IS_SELECTED: ExpressionSpecification = ['boolean', ['feature-state', 'selected'], false];
const IS_HOVERED: ExpressionSpecification = ['boolean', ['feature-state', 'hovered'], false];
/** Hover style applies only while the feature is not selected: selected wins when both. */
const IS_HOVERED_ONLY: ExpressionSpecification = ['all', IS_HOVERED, ['!', IS_SELECTED]];
/** Line width (px) of a hovered polygon or line feature. Thinner than the selected line. */
export const HOVER_LINE_WIDTH_PX = 2;
/** Ring width (px) around a hovered point. Thinner than the selected ring. */
export const HOVER_RING_WIDTH_PX = 2;
export { HOVER_LAYER_PREFIX, SELECTION_LAYER_PREFIX };

/** Accent line width (px) of a selected polygon or line feature. */
export const SELECTION_LINE_WIDTH_PX = 3;
/** The halo is this much wider (px) than the accent line. Must stay >= 3. */
export const SELECTION_HALO_EXTRA_WIDTH_PX = 6;
/** Blur (px) applied to the halo line. Must stay > 0. */
export const SELECTION_HALO_BLUR_PX = 4;
/** Point radius (px) when not selected, and when selected (larger). */
export const SELECTION_POINT_RADIUS_PX = 9;
export const SELECTION_POINT_SELECTED_RADIUS_PX = 12;
/** Accent ring width (px) around a selected point. */
export const SELECTION_RING_WIDTH_PX = 3;

const whenSelected = (selected: number, unselected: number): ExpressionSpecification => [
  'case',
  IS_SELECTED,
  selected,
  unselected,
];

/**
 * Keeps the highlight layers above every other Data_Layer. Call after adding any other layer.
 * When the map has data-top or overlay layers (points, icons, clusters, overlay paths), the hover
 * layers and then the Selection_Outline layers move to the very top of the stack, keeping their
 * relative order. Otherwise (fills only) the hover layers and then the Selection_Outline layers move
 * to just below the first label layer. Never throws.
 */
export function raiseSelectionLayers(map: MapLibreMap): void {
  try {
    const layers = map.getStyle()?.layers;
    if (!Array.isArray(layers)) return;
    if (hasTopTierLayers(map)) {
      const ids = layers.map((layer) => layer.id);
      const hover = ids.filter((id) => id.startsWith(HOVER_LAYER_PREFIX));
      const selection = ids.filter((id) => id.startsWith(SELECTION_LAYER_PREFIX));
      for (const id of [...hover, ...selection]) map.moveLayer(id);
      return;
    }
    // Fills only: hover and selection sit just below the first label, hover first.
    const ids = layers.map((layer) => layer.id);
    const hover = ids.filter((id) => id.startsWith(HOVER_LAYER_PREFIX));
    const selection = ids.filter((id) => id.startsWith(SELECTION_LAYER_PREFIX));
    for (const id of [...hover, ...selection]) map.moveLayer(id, firstLabelLayerId(map));
  } catch {
    // The style is not ready; the next mount raises them again.
  }
}

const hoverLineLayerId = (sourceId: string): string => `${HOVER_LAYER_PREFIX}line:${sourceId}`;
const hoverCircleLayerId = (sourceId: string): string => `${HOVER_LAYER_PREFIX}circle:${sourceId}`;
const haloLayerId = (sourceId: string): string => `${SELECTION_LAYER_PREFIX}halo:${sourceId}`;
const lineLayerId = (sourceId: string): string => `${SELECTION_LAYER_PREFIX}line:${sourceId}`;
const circleLayerId = (sourceId: string): string => `${SELECTION_LAYER_PREFIX}circle:${sourceId}`;

interface Remembered {
  source: string;
  rawId: number;
}

export function createSelectionOutline(tokens: DesignTokens): SelectionOutline {
  /** source id -> (String(feature id) -> integer feature id) */
  const lookups = new Map<string, Map<string, number>>();
  let previous: Remembered | null = null;
  let previousHover: Remembered | null = null;
  /** Adds the hover layers once per source, directly below the selection layers. Called from `mount`. */
  const ensureHoverLayers = (map: MapLibreMap, sourceId: string): void => {
    const layers = map.getStyle()?.layers;
    const firstSelection = Array.isArray(layers)
      ? layers.find((l) => l.id.startsWith(SELECTION_LAYER_PREFIX))?.id
      : undefined;
    const before = firstSelection ?? firstLabelLayerId(map);
    if (!map.getLayer(hoverLineLayerId(sourceId))) {
      map.addLayer(
        {
          id: hoverLineLayerId(sourceId),
          type: 'line',
          source: sourceId,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': tokens.color.text,
            'line-width': ['case', IS_HOVERED_ONLY, HOVER_LINE_WIDTH_PX, 0],
            'line-opacity': 0.75,
          },
        },
        before,
      );
    }
    if (!map.getLayer(hoverCircleLayerId(sourceId))) {
      map.addLayer(
        {
          id: hoverCircleLayerId(sourceId),
          type: 'circle',
          source: sourceId,
          filter: ['==', ['geometry-type'], 'Point'],
          paint: {
            'circle-color': 'rgba(0, 0, 0, 0)',
            'circle-radius': SELECTION_POINT_RADIUS_PX + 1,
            'circle-stroke-color': tokens.color.text,
            'circle-stroke-width': ['case', IS_HOVERED_ONLY, HOVER_RING_WIDTH_PX, 0],
            'circle-stroke-opacity': 0.75,
          },
        },
        before,
      );
    }
  };

  return {
    mount(map, sourceId, data) {
      if (!map.getSource(sourceId)) return;

      const lookup = new Map<string, number>();
      for (const feature of data.features) {
        if (typeof feature.id === 'number' && Number.isInteger(feature.id)) {
          lookup.set(String(feature.id), feature.id);
        }
      }
      lookups.set(sourceId, lookup);

      // Hover layers first, so the selection layers added next draw above them.
      ensureHoverLayers(map, sourceId);

      // The halo is added before the accent line so the line draws over it.
      if (!map.getLayer(haloLayerId(sourceId))) {
        addBelowLabels(map, {
          id: haloLayerId(sourceId),
          type: 'line',
          source: sourceId,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': tokens.color.surface,
            'line-width': whenSelected(SELECTION_LINE_WIDTH_PX + SELECTION_HALO_EXTRA_WIDTH_PX, 0),
            'line-blur': SELECTION_HALO_BLUR_PX,
          },
        });
      }
      if (!map.getLayer(lineLayerId(sourceId))) {
        addBelowLabels(map, {
          id: lineLayerId(sourceId),
          type: 'line',
          source: sourceId,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': tokens.color.accent,
            'line-width': whenSelected(SELECTION_LINE_WIDTH_PX, 0),
          },
        });
      }
      if (!map.getLayer(circleLayerId(sourceId))) {
        addBelowLabels(map, {
          id: circleLayerId(sourceId),
          type: 'circle',
          source: sourceId,
          filter: ['==', ['geometry-type'], 'Point'],
          paint: {
            'circle-color': 'rgba(0, 0, 0, 0)',
            'circle-radius': whenSelected(SELECTION_POINT_SELECTED_RADIUS_PX, SELECTION_POINT_RADIUS_PX),
            'circle-stroke-color': tokens.color.accent,
            'circle-stroke-width': whenSelected(SELECTION_RING_WIDTH_PX, 0),
          },
        });
      }
      // Other Data_Layers may have been added since the last mount; keep the outline above them.
      raiseSelectionLayers(map);
    },

    select(map, id) {
      if (previous !== null) {
        const { source, rawId } = previous;
        if (map.getSource(source)) {
          map.setFeatureState({ source, id: rawId }, { selected: false });
        }
        previous = null;
      }
      if (id === null) return;

      for (const [source, lookup] of lookups) {
        const rawId = lookup.get(id);
        if (rawId === undefined) continue;
        if (map.getSource(source)) {
          map.setFeatureState({ source, id: rawId }, { selected: true });
          previous = { source, rawId };
        }
        return;
      }
    },
    hover(map, id) {
      try {
        if (previousHover !== null) {
          const { source, rawId } = previousHover;
          if (map.getSource(source)) map.setFeatureState({ source, id: rawId }, { hovered: false });
          previousHover = null;
        }
        if (id === null) return;
        for (const [source, lookup] of lookups) {
          const rawId = lookup.get(id);
          if (rawId === undefined) continue;
          if (map.getSource(source)) {
            map.setFeatureState({ source, id: rawId }, { hovered: true });
            previousHover = { source, rawId };
          }
          return;
        }
      } catch {
        // The style is not ready or was replaced; the next hover starts over.
      }
    },
  };
}
