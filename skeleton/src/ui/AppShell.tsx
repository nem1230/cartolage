import './shell.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';
import { createAdapterRegistry } from '../adapters/index';
import type { DataMode, LoadResult } from '../adapters/index';
import type { AppConfig } from '../config/types';
import { applyActiveLayer, createLayerRegistry, resolveActiveLayerId } from '../layers/index';
import { MapShell } from '../map/index';
import { defaultWeights, scoreItems, ZeroWeightsError } from '../scoring/index';
import type { ScoredItem } from '../scoring/index';
import { areaOutline } from '../area/index';
import type { AreaQuery } from '../area/index';
import { controlsArea, visibleResults } from './load-state';
import { pushRuntimeValues } from './runtime-push';
import type { RuntimePushThrottles } from './runtime-push';
import { SidePanel } from './SidePanel';
import { useShellStore } from './store';
import { applyTokens, lightTokens, mergeTokens, nightMapTokens } from './tokens';

export interface AppShellProps<F> {
  /** A config that has passed `defineApp()` / `validateConfig()`. */
  config: AppConfig<F>;
}

type Results = readonly LoadResult<Record<string, unknown>>[];

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; results: Results };

const DEFAULT_ZOOM = 10;
const OUTLINE_ID = 'cl-area-outline';

function messageOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

function deriveDataMode(results: Results): DataMode {
  return results.some((r) => r.dataMode === 'live') ? 'live' : 'demo';
}

export function AppShell<F>({ config }: AppShellProps<F>): ReactElement {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const theme = useShellStore((s) => s.theme);
  const lastValidWeights = useShellStore((s) => s.lastValidWeights);
  const select = useShellStore((s) => s.select);
  const hover = useShellStore((s) => s.hover);
  const activeLayerId = useShellStore((s) => s.activeLayerId);
  const storedArea = useShellStore((s) => s.area);
  const setArea = useShellStore((s) => s.setArea);
  const area: AreaQuery = storedArea ?? config.initialArea;
  const lastReady = useRef<Results | null>(null);
  const lastLoadedArea = useRef<AreaQuery | null>(null);

  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  const tokens = useMemo(
    () => mergeTokens(theme === 'night' ? nightMapTokens : lightTokens, config.theme),
    [theme, config.theme],
  );

  const adapterRegistry = useMemo(() => createAdapterRegistry(config.adapters), [config.adapters]);
  const layerRegistry = useMemo(() => {
    const registry = createLayerRegistry(tokens);
    for (const def of config.layers) registry.register(def);
    return registry;
  }, [tokens, config.layers]);

  useEffect(() => {
    if (rootRef.current !== null) applyTokens(rootRef.current, tokens);
  }, [tokens]);

  useEffect(() => {
    useShellStore.getState().resetWeights(defaultWeights(config.scoring));
  }, [config.scoring]);

  // Load every adapter. Aborted loads are ignored.
  useEffect(() => {
    const controller = new AbortController();
    setLoad({ status: 'loading' });
    void Promise.allSettled(
      config.adapters.map((a) =>
        adapterRegistry.load(a.id, area, { signal: controller.signal }),
      ),
    ).then((settled) => {
      if (controller.signal.aborted) return;
      const results: LoadResult<Record<string, unknown>>[] = [];
      const errors: string[] = [];
      settled.forEach((s, i) => {
        if (s.status === 'fulfilled') results.push(s.value);
        else errors.push(`${config.adapters[i]?.label ?? 'Data source'}: ${messageOf(s.reason)}`);
      });
      if (errors.length > 0) setLoad({ status: 'error', message: errors.join(' ') });
      else {
        lastReady.current = results;
        lastLoadedArea.current = area;
        setLoad({ status: 'ready', results });
      }
    });
    return () => controller.abort();
  }, [adapterRegistry, config.adapters, area, attempt]);

  const results: Results = useMemo(() => visibleResults(load, lastReady.current), [load]);

  const items = useMemo(() => {
    const out: F[] = [];
    for (const r of results) for (const feature of r.data.features) out.push(config.toItem(feature));
    return out;
  }, [results, config]);

  // Keep the previous ranking when every weight is 0.
  const lastRanking = useRef<ScoredItem<F>[]>([]);
  const ranking = useMemo(() => {
    try {
      const scored = scoreItems(items, config.scoring, lastValidWeights, config.getItemId);
      lastRanking.current = scored;
      return scored;
    } catch (e) {
      if (e instanceof ZeroWeightsError) return lastRanking.current;
      throw e;
    }
  }, [items, config.scoring, config.getItemId, lastValidWeights]);

  // Resolve the active layer against the registered defs (initial pick, or fallback for an unknown id).
  useEffect(() => {
    const store = useShellStore.getState();
    const resolved = resolveActiveLayerId(config.layers, store.activeLayerId);
    if (resolved !== store.activeLayerId) store.setActiveLayer(resolved);
  }, [config.layers]);

  // Mount layers on every style load (initial and after a theme switch).
  const latestMount = useRef({ results, layerRegistry });
  latestMount.current = { results, layerRegistry };
  useEffect(() => {
    if (map === null) return;
    const mountAll = (): void => {
      const { results: current, layerRegistry: registry } = latestMount.current;
      for (const r of current) registry.mount(map, r.adapterId, r.data);
      // Same synchronous handler, so no frame shows the visibleByDefault visibility.
      const activeId = resolveActiveLayerId(registry.list(), useShellStore.getState().activeLayerId);
      applyActiveLayer(map, registry, activeId);
    };
    map.on('style.load', mountAll);
    if (map.isStyleLoaded()) mountAll();
    return () => {
      map.off('style.load', mountAll);
    };
  }, [map, results, layerRegistry]);

  // Apply a picked layer. If the style is still loading, the next mountAll applies it.
  useEffect(() => {
    if (map === null || !map.isStyleLoaded()) return;
    applyActiveLayer(map, layerRegistry, resolveActiveLayerId(layerRegistry.list(), activeLayerId));
  }, [map, activeLayerId, layerRegistry]);

  // Push scores to runtime-value layers (throttled; other layer types are untouched).
  const pushThrottles = useRef<RuntimePushThrottles>(new Map());
  useEffect(() => {
    if (map === null) return;
    pushRuntimeValues(config.layers, ranking, layerRegistry, map, pushThrottles.current);
  }, [map, ranking, config.layers, layerRegistry]);
  useEffect(() => {
    const table = pushThrottles.current;
    return () => {
      for (const t of table.values()) t.cancel();
      table.clear();
    };
  }, []);

  // Draw the area outline (radius areas only). Re-added after every style load.
  const accentColor = tokens.color.accent;
  useEffect(() => {
    if (map === null) return;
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
  }, [map, area, accentColor]);

  const handleSelect = useCallback((id: string | number) => select(String(id)), [select]);
  const handleHover = useCallback(
    (id: string | number | null) => hover(id === null ? null : String(id)),
    [hover],
  );

  const attributions = useMemo(() => adapterRegistry.attributions(), [adapterRegistry]);
  const interactiveLayerIds = useMemo(() => layerRegistry.interactiveLayerIds(), [layerRegistry]);
  const dataMode = deriveDataMode(results);
  const empty = load.status === 'ready' && items.length === 0;

  return (
    <div ref={rootRef} className="cl-shell" data-theme={theme}>
      <div className="cl-map-col">
        <MapShell
          center={config.initialCenter}
          zoom={config.initialZoom ?? DEFAULT_ZOOM}
          theme={theme}
          attributions={attributions}
          interactiveLayerIds={interactiveLayerIds}
          onSelect={handleSelect}
          onHover={handleHover}
          onReady={setMap}
        />
      </div>
      <aside className="cl-side-col" aria-label="Controls and results">
        {load.status === 'loading' ? (
          <div className="cl-status cl-status-loading" role="status">
            <p>Loading data…</p>
          </div>
        ) : null}
        {load.status === 'error' ? (
          <div className="cl-status cl-status-error" role="alert">
            <p>Could not load data. {load.message}</p>
            <button type="button" className="cl-button" onClick={() => setAttempt((n) => n + 1)}>
              Retry
            </button>
          </div>
        ) : null}
        {empty ? (
          <div className="cl-status cl-status-empty" role="status">
            <p>No data found for this area.</p>
          </div>
        ) : null}
        <SidePanel
          config={config}
          items={ranking}
          dataMode={dataMode}
          area={controlsArea(load, area, lastLoadedArea.current)}
          setArea={setArea}
        />
      </aside>
    </div>
  );
}
