import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AttributionControl, Map as MapLibreMap } from 'maplibre-gl';
import type { MapGeoJSONFeature, MapMouseEvent } from 'maplibre-gl';
import type { LngLat } from '../area/index';
import { lightTokens, nightMapTokens } from '../ui/tokens';

export const BASEMAP_ATTRIBUTION: readonly string[] = [
  'OpenFreeMap',
  'OpenMapTiles',
  'OpenStreetMap contributors',
];

export interface MapShellProps {
  center: LngLat;
  zoom: number;
  theme: 'light' | 'night';
  /** Adapter attributions. Basemap credits are always included. */
  attributions: string[];
  onSelect?: (featureId: string | number) => void;
  onHover?: (featureId: string | number | null) => void;
  onReady?: (map: MapLibreMap) => void;
  onStyleError?: (error: Error) => void;
  /** Layer ids from `LayerRegistry.interactiveLayerIds()`. */
  interactiveLayerIds?: readonly string[];
  children?: ReactNode;
}

function styleUrlFor(theme: 'light' | 'night'): string {
  return theme === 'night'
    ? nightMapTokens.basemap.nightStyleUrl
    : lightTokens.basemap.lightStyleUrl;
}

function featureIdOf(feature: MapGeoJSONFeature): string | number | null {
  if (feature.id !== undefined && feature.id !== null) return feature.id;
  const fallback: unknown = feature.properties['id'];
  if (typeof fallback === 'string' || typeof fallback === 'number') return fallback;
  return null;
}

function mergeAttributions(extra: readonly string[]): string[] {
  const out = [...BASEMAP_ATTRIBUTION];
  for (const a of extra) if (!out.includes(a)) out.push(a);
  return out;
}

export function MapShell(props: MapShellProps) {
  const { center, zoom, theme, attributions, children } = props;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const attributionRef = useRef<AttributionControl | null>(null);
  const [styleError, setStyleError] = useState<string | null>(null);

  // Latest props for handlers, so the map is not recreated when they change.
  const latest = useRef({ props, center, zoom, theme, attributions });
  latest.current = { props, center, zoom, theme, attributions };

  const appliedTheme = useRef(theme);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) return;
    const initial = latest.current;
    const map = new MapLibreMap({
      container,
      style: styleUrlFor(initial.theme),
      center: initial.center,
      zoom: initial.zoom,
      attributionControl: false,
    });
    mapRef.current = map;
    appliedTheme.current = initial.theme;

    const queryIds = (): string[] =>
      (latest.current.props.interactiveLayerIds ?? []).filter((id) => map.getLayer(id) !== undefined);

    const pick = (e: MapMouseEvent): string | number | null => {
      const layers = queryIds();
      if (layers.length === 0) return null;
      const features = map.queryRenderedFeatures(e.point, { layers });
      for (const f of features) {
        const id = featureIdOf(f);
        if (id !== null) return id;
      }
      return null;
    };

    let hovered: string | number | null = null;
    const onClick = (e: MapMouseEvent): void => {
      const id = pick(e);
      if (id !== null) latest.current.props.onSelect?.(id);
    };
    const onMove = (e: MapMouseEvent): void => {
      const id = pick(e);
      if (id !== hovered) {
        hovered = id;
        latest.current.props.onHover?.(id);
      }
    };
    const onLeave = (): void => {
      if (hovered !== null) {
        hovered = null;
        latest.current.props.onHover?.(null);
      }
    };
    const onError = (e: { error: Error; sourceId?: string }): void => {
      // Tile and data errors carry a sourceId; a failure before the style is ready is a style error.
      if (e.sourceId === undefined && !map.isStyleLoaded()) {
        setStyleError(e.error.message);
        latest.current.props.onStyleError?.(e.error);
      }
    };
    const onStyleLoad = (): void => setStyleError(null);

    map.on('click', onClick);
    map.on('mousemove', onMove);
    map.on('mouseout', onLeave);
    map.on('error', onError);
    map.on('style.load', onStyleLoad);
    latest.current.props.onReady?.(map);

    return () => {
      attributionRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  // Attribution control: rebuilt when adapter attributions change.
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
  }, [attributionKey]);

  // Theme change swaps the basemap style.
  useEffect(() => {
    const map = mapRef.current;
    if (map === null || appliedTheme.current === theme) return;
    appliedTheme.current = theme;
    setStyleError(null);
    map.setStyle(styleUrlFor(theme));
  }, [theme]);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', minHeight: 0 }}>
      <div ref={containerRef} style={{ position: 'absolute', inset: 0 }} />
      {styleError !== null ? (
        <div
          role="alert"
          style={{
            position: 'absolute',
            top: 8,
            left: 8,
            right: 8,
            padding: '8px 12px',
            borderRadius: 6,
            background: lightTokens.color.surface,
            color: lightTokens.color.danger,
            border: `1px solid ${lightTokens.color.danger}`,
            zIndex: 1,
          }}
        >
          Map style failed to load: {styleError}
        </div>
      ) : null}
      {children}
    </div>
  );
}
