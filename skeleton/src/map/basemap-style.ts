import type { Map as MapLibreMap } from 'maplibre-gl';
import { applyBasemapOverrides } from './basemap-overrides';
import type { BasemapOverrides, DesignTokens } from '../ui/tokens';

export const BASEMAP_ATTRIBUTION: readonly string[] = [
  'OpenFreeMap',
  'OpenMapTiles',
  'OpenStreetMap contributors',
];

/** Basemap style URL for `theme`, read from the merged tokens so app overrides reach the map. */
export function styleUrlFor(tokens: DesignTokens, theme: 'light' | 'night'): string {
  return theme === 'night' ? tokens.basemap.nightStyleUrl : tokens.basemap.lightStyleUrl;
}

/** Paint overrides for `theme`, read from the merged tokens. */
export function overridesFor(tokens: DesignTokens, theme: 'light' | 'night'): BasemapOverrides {
  return tokens.basemapOverrides[theme];
}

/** Basemap credits first, then adapter credits, without duplicates. */
export function mergeAttributions(extra: readonly string[]): string[] {
  const out = [...BASEMAP_ATTRIBUTION];
  for (const a of extra) if (!out.includes(a)) out.push(a);
  return out;
}

type StyleLoadTarget = Pick<MapLibreMap, 'on' | 'off' | 'getLayer' | 'setPaintProperty'>;

/**
 * Applies the current Basemap_Overrides on every `style.load`. `getOverrides` is read at event
 * time, so a theme switch applies the new theme's overrides. Returns a detach function.
 */
export function attachBasemapOverrides(
  map: StyleLoadTarget,
  getOverrides: () => BasemapOverrides,
): () => void {
  const onStyleLoad = (): void => applyBasemapOverrides(map as MapLibreMap, getOverrides());
  map.on('style.load', onStyleLoad);
  return () => {
    map.off('style.load', onStyleLoad);
  };
}
