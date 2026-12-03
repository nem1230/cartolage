import type { Map as MapLibreMap } from 'maplibre-gl';
import type { BasemapOverrides } from '../ui/tokens';

/**
 * Applies each `layerId -> paintProperty -> value` entry with `setPaintProperty`.
 * Entries whose layer is missing, or whose property the layer rejects, are skipped.
 * Never throws.
 */
export function applyBasemapOverrides(map: MapLibreMap, overrides: BasemapOverrides): void {
  for (const [layerId, props] of Object.entries(overrides)) {
    try {
      if (!map.getLayer(layerId)) continue;
    } catch {
      continue;
    }
    for (const [property, value] of Object.entries(props)) {
      try {
        // Values come from tokens and are validated by MapLibre itself.
        map.setPaintProperty(layerId, property, value as never);
      } catch {
        // Missing or invalid property on this layer: skip it and continue.
      }
    }
  }
}
