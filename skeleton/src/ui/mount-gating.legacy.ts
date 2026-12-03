/**
 * Test helper, not exported from the package. A faithful copy of the gating that AppShell uses
 * before the light-mode-layers-invisible fix: each effect listens to `style.load` and also acts
 * once, now, only if `map.isStyleLoaded()` is true. Used by the exploration test.
 */
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { areaOutline } from '../area/index';
import type { AreaQuery } from '../area/index';
import { applyActiveLayer, resolveActiveLayerId } from '../layers/active-layer';
import type { LayerRegistry } from '../layers/registry';
import type { SelectionOutline } from '../layers/selection';

export const OUTLINE_ID = 'cl-area-outline';

export interface LegacyResult {
  adapterId: string;
  data: GeoJSON.FeatureCollection;
}

export interface LegacyMountState {
  results: readonly LegacyResult[];
  layerRegistry: LayerRegistry;
  selectionOutline: SelectionOutline;
  activeLayerId: string | null;
  selectedId: string | null;
}

/** Mount effect. Returns the cleanup. */
export function legacyMountEffect(map: MapLibreMap, getState: () => LegacyMountState): () => void {
  const mountAll = (): void => {
    const { results, layerRegistry: registry, selectionOutline: outline, activeLayerId, selectedId } = getState();
    for (const r of results) registry.mount(map, r.adapterId, r.data);
    applyActiveLayer(map, registry, resolveActiveLayerId(registry.list(), activeLayerId));
    for (const r of results) outline.mount(map, r.adapterId, r.data);
    outline.select(map, selectedId);
  };
  map.on('style.load', mountAll);
  if (map.isStyleLoaded()) mountAll();
  return () => {
    map.off('style.load', mountAll);
  };
}

/** Apply-picked-layer effect. */
export function legacyApplyPickedLayerEffect(
  map: MapLibreMap,
  registry: LayerRegistry,
  activeLayerId: string | null,
): void {
  if (!map.isStyleLoaded()) return;
  applyActiveLayer(map, registry, resolveActiveLayerId(registry.list(), activeLayerId));
}

/** Area-outline effect. Returns the cleanup. */
export function legacyAreaOutlineEffect(map: MapLibreMap, area: AreaQuery, accentColor: string): () => void {
  const draw = (): void => {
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
      map.addLayer({
        id: OUTLINE_ID,
        type: 'line',
        source: OUTLINE_ID,
        paint: { 'line-color': accentColor, 'line-width': 2 },
      });
    } else {
      map.setPaintProperty(OUTLINE_ID, 'line-color', accentColor);
    }
  };
  const onStyle = (): void => draw();
  map.on('style.load', onStyle);
  if (map.isStyleLoaded()) draw();
  return () => {
    map.off('style.load', onStyle);
  };
}
