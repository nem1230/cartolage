import type { Map as MapLibreMap } from 'maplibre-gl';
import { cameraPaddingForLayout, moveCameraToFeature } from '../map/camera';
import type { CameraLayout } from '../map/camera';

/** The part of a load result that feature lookup needs. */
export interface FeatureSource {
  data: { features: readonly GeoJSON.Feature[] };
}

/**
 * The loaded feature whose item id equals `id`, using the same mapping the ranked list uses
 * (`getItemId(toItem(feature))`). `null` when none matches or a callback throws.
 */
export function findFeatureByItemId<F>(
  results: readonly FeatureSource[],
  id: string,
  toItem: (feature: GeoJSON.Feature) => F,
  getItemId: (item: F) => string,
): GeoJSON.Feature | null {
  for (const result of results) {
    for (const feature of result.data.features) {
      try {
        if (getItemId(toItem(feature)) === id) return feature;
      } catch {
        // A feature that cannot be mapped to an item cannot be the selected one.
      }
    }
  }
  return null;
}

export interface ListSelectionCamera<F> {
  map: MapLibreMap | null;
  results: readonly FeatureSource[];
  /** Item id the ranked list selected. */
  id: string;
  toItem: (feature: GeoJSON.Feature) => F;
  getItemId: (item: F) => string;
  layout: CameraLayout;
  reducedMotion: boolean;
  /** Defaults to `window.innerHeight`. */
  viewportHeightPx?: number;
}

/**
 * Moves the camera to the item a ranked-list selection picked, with padding for the open Cards
 * or sheet. Returns true when a move was requested. Does nothing without a map or a matching feature.
 * Map-click selections must not call this: the user already sees that feature.
 */
export function moveCameraForListSelection<F>(args: ListSelectionCamera<F>): boolean {
  if (args.map === null) return false;
  const feature = findFeatureByItemId(args.results, args.id, args.toItem, args.getItemId);
  if (feature === null) return false;
  moveCameraToFeature(args.map, feature, {
    padding: cameraPaddingForLayout(args.layout, args.viewportHeightPx),
    reducedMotion: args.reducedMotion,
  });
  return true;
}
