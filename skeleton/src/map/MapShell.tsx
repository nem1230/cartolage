import 'maplibre-gl/dist/maplibre-gl.css';
import './map-shell.css';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AttributionControl, Map as MapLibreMap } from 'maplibre-gl';
import type { LngLat } from '../area/index';
import { applyTokens, lightTokens, nightMapTokens } from '../ui/tokens';
import type { DesignTokens } from '../ui/tokens';
import {
  attachBasemapOverrides,
  BASEMAP_ATTRIBUTION,
  mergeAttributions,
  overridesFor,
  styleUrlFor,
} from './basemap-style';
import { installE2EHook } from './e2e-hook';
import { attachMapInteraction } from './interaction';
import { attachMapOrnaments } from './raster';
import type { OrnamentSets } from '../ui/ornament/types';

export { BASEMAP_ATTRIBUTION };

export interface MapShellProps {
  center: LngLat;
  zoom: number;
  theme: 'light' | 'night';
  /**
   * Merged tokens for the current theme. Style URLs and Basemap_Overrides are read from them.
   * Defaults to the skeleton tokens for `theme`.
   */
  tokens?: DesignTokens;
  /** Adapter attributions. Basemap credits are always included. */
  attributions: string[];
  onSelect?: (featureId: string | number) => void;
  /** Called on a click that hits no feature of a visible interactive layer. */
  onClear?: () => void;
  onHover?: (featureId: string | number | null) => void;
  /** Pointer moves over a feature: its id and the pointer in px from the map's top-left corner. */
  onHoverMove?: (featureId: string | number, point: { x: number; y: number }) => void;
  onReady?: (map: MapLibreMap) => void;
  onStyleError?: (error: Error) => void;
  /** Layer ids from `LayerRegistry.interactiveLayerIds()`. */
  interactiveLayerIds?: readonly string[];
  /** App overrides for the ornaments the map draws (cluster marker, no-data hatch, connector pattern). */
  ornaments?: Partial<OrnamentSets>;
  children?: ReactNode;
}

function tokensFor(props: MapShellProps): DesignTokens {
  return props.tokens ?? (props.theme === 'night' ? nightMapTokens : lightTokens);
}

export function MapShell(props: MapShellProps) {
  const { center, zoom, theme, attributions, children } = props;
  const tokens = tokensFor(props);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const attributionRef = useRef<AttributionControl | null>(null);
  const [styleError, setStyleError] = useState<string | null>(null);

  // Latest props for handlers, so the map is not recreated when they change.
  const latest = useRef({ props, center, zoom, theme, attributions, tokens });
  latest.current = { props, center, zoom, theme, attributions, tokens };

  const appliedTheme = useRef(theme);

  // The banner reads --cl-color-* from this element, so it follows the merged tokens.
  useEffect(() => {
    if (rootRef.current !== null) applyTokens(rootRef.current, tokens);
  }, [tokens]);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) return;
    const initial = latest.current;
    const map = new MapLibreMap({
      container,
      style: styleUrlFor(initial.tokens, initial.theme),
      center: initial.center,
      zoom: initial.zoom,
      attributionControl: false,
    });
    mapRef.current = map;
    appliedTheme.current = initial.theme;

    const detachInteraction = attachMapInteraction(map, () => latest.current.props);
    // Overrides are read at event time, so a theme switch applies the new theme's set.
    const detachOverrides = attachBasemapOverrides(map, () =>
      overridesFor(latest.current.tokens, latest.current.theme),
    );
    // Map ornaments are rasterized and registered on every style.load; failures leave plain styles.
    const detachOrnaments = attachMapOrnaments(map, () => ({
      theme: latest.current.theme,
      color: latest.current.tokens.color.text,
      accentColor: latest.current.tokens.color.accent,
      ornaments: latest.current.props.ornaments,
    }));
    const onError = (e: { error: Error; sourceId?: string }): void => {
      // Tile and data errors carry a sourceId; a failure before the style is ready is a style error.
      if (e.sourceId === undefined && !map.isStyleLoaded()) {
        setStyleError(e.error.message);
        latest.current.props.onStyleError?.(e.error);
      }
    };
    const onStyleLoad = (): void => setStyleError(null);

    map.on('error', onError);
    map.on('style.load', onStyleLoad);
    // Test-only handle for end-to-end tests. Vite folds the condition to `false` in a normal build.
    const detachE2E = import.meta.env.VITE_E2E === '1' ? installE2EHook(map) : undefined;
    latest.current.props.onReady?.(map);

    return () => {
      detachE2E?.();
      detachInteraction();
      detachOverrides();
      detachOrnaments();
      attributionRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  // Attribution control: rebuilt when adapter attributions or the theme change, so every
  // credit (basemap and adapters) is still shown after a style swap.
  const attributionKey = attributions.join('\u0000');
  useEffect(() => {
    const map = mapRef.current;
    if (map === null) return;
    if (attributionRef.current !== null) map.removeControl(attributionRef.current);
    const control = new AttributionControl({
      compact: false,
      customAttribution: mergeAttributions(latest.current.attributions),
    });
    map.addControl(control);
    attributionRef.current = control;
  }, [attributionKey, theme]);

  // Theme change swaps the basemap style; `style.load` then re-applies the overrides.
  useEffect(() => {
    const map = mapRef.current;
    if (map === null || appliedTheme.current === theme) return;
    appliedTheme.current = theme;
    setStyleError(null);
    map.setStyle(styleUrlFor(latest.current.tokens, theme));
  }, [theme]);

  return (
    <div ref={rootRef} className="cl-map-shell">
      <div ref={containerRef} className="cl-map-canvas" />
      {styleError !== null ? (
        <div role="alert" className="cl-map-style-error">
          Map style failed to load: {styleError}
        </div>
      ) : null}
      {children}
    </div>
  );
}
