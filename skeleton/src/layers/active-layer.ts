import type { Map as MapLibreMap } from 'maplibre-gl';
import type { LayerRegistry } from './registry';
import type { LayerDef } from './types';

/** First def with `visibleByDefault === true`, else the first def, else null. */
export function initialActiveLayerId(defs: readonly LayerDef[]): string | null {
  const preferred = defs.find((d) => d.visibleByDefault === true);
  return preferred?.id ?? defs[0]?.id ?? null;
}

/** `storedId` when it names a registered def, otherwise `initialActiveLayerId(defs)`. */
export function resolveActiveLayerId(defs: readonly LayerDef[], storedId: string | null): string | null {
  if (storedId !== null && defs.some((d) => d.id === storedId)) return storedId;
  return initialActiveLayerId(defs);
}

/**
 * Shows the active layer and hides every other registered layer. Defs whose
 * layer is not on the map yet are skipped; the next mount applies them.
 */
export function applyActiveLayer(map: MapLibreMap, registry: LayerRegistry, activeId: string | null): void {
  for (const def of registry.list()) {
    if (!map.getLayer(def.id)) continue;
    registry.setVisible(map, def.id, def.id === activeId);
  }
}
