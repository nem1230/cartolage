/** Pixel position of a pointer event (a MapLibre `Point` fits). */
export interface PickPoint {
  x: number;
  y: number;
}

export interface PickFeature {
  id?: string | number | undefined;
  properties?: Record<string, unknown> | null | undefined;
  layer?: { id: string } | undefined;
}

/** The part of a MapLibre map that feature picking needs. */
export interface PickMap {
  getLayer(id: string): unknown;
  getLayoutProperty(layerId: string, name: string): unknown;
  queryRenderedFeatures(point: PickPoint, options: { layers: string[] }): PickFeature[];
}

/** `feature.id`, else a string or number `properties.id`, else `null`. */
export function featureIdOf(feature: PickFeature): string | number | null {
  if (feature.id !== undefined && feature.id !== null) return feature.id;
  const fallback: unknown = feature.properties?.['id'];
  if (typeof fallback === 'string' || typeof fallback === 'number') return fallback;
  return null;
}

/**
 * Returns the id of the topmost feature under `point` on a visible interactive layer, or `null`.
 * Layers that are missing from the map or hidden are never queried, and features reported by
 * any other layer are ignored.
 */
export function pickFeatureId(
  map: PickMap,
  point: PickPoint,
  interactiveLayerIds: readonly string[],
): string | number | null {
  const target = pickTarget(map, point, interactiveLayerIds);
  return target !== null && target.kind === 'feature' ? target.id : null;
}

/** What a pointer position hits: a feature with an id, or a cluster marker standing for several points. */
export type PickTarget = { kind: 'feature'; id: string | number } | { kind: 'cluster' };

/**
 * Like `pickFeatureId`, but reports a cluster marker (a feature with `properties.cluster === true`)
 * when it is the topmost hit, so callers can leave the selection alone. Features without an id that
 * are not clusters are skipped, as in `pickFeatureId`.
 */
export function pickTarget(
  map: PickMap,
  point: PickPoint,
  interactiveLayerIds: readonly string[],
): PickTarget | null {
  const visible: string[] = [];
  for (const id of interactiveLayerIds) {
    if (visible.includes(id)) continue;
    if (map.getLayer(id) === undefined) continue;
    if (map.getLayoutProperty(id, 'visibility') === 'none') continue;
    visible.push(id);
  }
  if (visible.length === 0) return null;

  const allowed = new Set(visible);
  for (const feature of map.queryRenderedFeatures(point, { layers: visible })) {
    const layerId = feature.layer?.id;
    if (layerId === undefined || !allowed.has(layerId)) continue;
    if (feature.properties?.['cluster'] === true) return { kind: 'cluster' };
    const id = featureIdOf(feature);
    if (id !== null) return { kind: 'feature', id };
  }
  return null;
}
