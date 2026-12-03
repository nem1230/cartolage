import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import type { LoadResult } from '../adapters/index';
import { areaOutline } from '../area/index';
import type { AreaQuery } from '../area/index';
import { applyActiveLayer, resolveActiveLayerId } from '../layers/index';
import { raiseSelectionLayers } from '../layers/selection';
import type { LayerRegistry, SelectionOutline } from '../layers/index';
import { addDataTop, AREA_OUTLINE_LAYER_ID } from '../map/label-order';

export const OUTLINE_ID = AREA_OUTLINE_LAYER_ID;

export interface MountAllDeps {
  results: readonly LoadResult<Record<string, unknown>>[];
  layerRegistry: LayerRegistry;
  selectionOutline: SelectionOutline;
  activeLayerId: string | null;
  selectedId: string | null;
}

/**
 * Mounts every data source and layer, applies the active layer, then mounts the selection
 * outline on top and re-applies the selection. No React or store access.
 */
export function mountAllLayers(map: MapLibreMap, deps: MountAllDeps): void {
  const { results, layerRegistry: registry, selectionOutline: outline } = deps;
  for (const r of results) registry.mount(map, r.adapterId, r.data);
  // Same synchronous call, so no frame shows the visibleByDefault visibility.
  const activeId = resolveActiveLayerId(registry.list(), deps.activeLayerId);
  applyActiveLayer(map, registry, activeId);
  // Selection layers go on top of the data layers; feature-state is lost on a style swap.
  for (const r of results) outline.mount(map, r.adapterId, r.data);
  outline.select(map, deps.selectedId);
}

/** Adds (once) or updates the area outline source and layer. Non-radius areas get empty data. */
export function drawAreaOutline(map: MapLibreMap, area: AreaQuery, accentColor: string): void {
  const outline = areaOutline(area);
  const data: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: outline === null ? [] : [outline],
  };
  const source = map.getSource(OUTLINE_ID);
  if (source === undefined) {
    map.addSource(OUTLINE_ID, { type: 'geojson', data });
  } else if ('setData' in source) {
    (source as GeoJSONSource).setData(data);
  }
  if (map.getLayer(OUTLINE_ID) === undefined) {
    // Data-top tier: the outline draws above every basemap layer, below overlay and highlight layers.
    addDataTop(map, {
      id: OUTLINE_ID,
      type: 'line',
      source: OUTLINE_ID,
      paint: { 'line-color': accentColor, 'line-width': 2 },
    });
    // The highlight layers stay above every other layer, including this one.
    raiseSelectionLayers(map);
  } else {
    map.setPaintProperty(OUTLINE_ID, 'line-color', accentColor);
  }
}
