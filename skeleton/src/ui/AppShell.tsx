import './shell.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { createAdapterRegistry } from '../adapters/index';
import type { DataMode, LoadResult } from '../adapters/index';
import type { AppConfig } from '../config/types';
import {
  applyActiveLayer,
  createLayerRegistry,
  createSelectionOutline,
  resolveActiveLayerId,
} from '../layers/index';
import { createMountScheduler, isStyleNotReadyError, MapShell } from '../map/index';
import { defaultWeights, scoreItems, ZeroWeightsError } from '../scoring/index';
import type { ScoredItem } from '../scoring/index';
import type { AreaQuery } from '../area/index';
import { findFeatureByItemId, moveCameraForListSelection } from './camera-on-select';
import { useLayoutMode } from './layout-mode';
import { controlsArea, dataLabelFor, loadStatusKind, visibleResults } from './load-state';
import { LegendCard } from './LegendCard';
import { layerChipModels, legendOrnamentFor, legendSourceData } from './legend-card-model';
import { LoadStatus } from './LoadStatus';
import { drawAreaOutline, mountAllLayers } from './mount-plan';
import { OrnamentProvider, resolveOrnaments } from './ornament';
import { pushRuntimeValues } from './runtime-push';
import type { RuntimePushThrottles } from './runtime-push';
import { representativePoint } from './representative-point';
import { SidePanel } from './SidePanel';
import { useShellStore } from './store';
import { resolveThemeTokens } from './resolve-theme';
import { applyTokens } from './tokens';
import { Tooltip } from './Tooltip';
import { createTooltipController, tooltipTextFor } from './tooltip-controller';
import { useMapOverlay } from './use-map-overlay';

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

function messageOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

function deriveDataMode(results: Results): DataMode {
  return results.some((r) => r.dataMode === 'live') ? 'live' : 'demo';
}

export function AppShell<F>({ config }: AppShellProps<F>): ReactElement {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const layout = useLayoutMode();
  const theme = useShellStore((s) => s.theme);
  const lastValidWeights = useShellStore((s) => s.lastValidWeights);
  const select = useShellStore((s) => s.select);
  const hover = useShellStore((s) => s.hover);
  const activeLayerId = useShellStore((s) => s.activeLayerId);
  const setActiveLayer = useShellStore((s) => s.setActiveLayer);
  const storedArea = useShellStore((s) => s.area);
  const setArea = useShellStore((s) => s.setArea);
  const area: AreaQuery = storedArea ?? config.initialArea;
  const lastReady = useRef<Results | null>(null);
  const lastLoadedArea = useRef<AreaQuery | null>(null);

  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  const tokens = useMemo(
    () => resolveThemeTokens(theme, { theme: config.theme, themeByMode: config.themeByMode }),
    [theme, config.theme, config.themeByMode],
  );

  const adapterRegistry = useMemo(() => createAdapterRegistry(config.adapters), [config.adapters]);
  const layerRegistry = useMemo(() => {
    const registry = createLayerRegistry(tokens);
    for (const def of config.layers) registry.register(def);
    return registry;
  }, [tokens, config.layers]);
  const selectionOutline = useMemo(() => createSelectionOutline(tokens), [tokens]);
  const selectedId = useShellStore((s) => s.selectedId);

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
  const latestMount = useRef({ results, layerRegistry, selectionOutline });
  latestMount.current = { results, layerRegistry, selectionOutline };
  useEffect(() => {
    if (map === null) return;
    const scheduler = createMountScheduler(map, () => {
      try {
        const { results: current, layerRegistry: registry, selectionOutline: outline } =
          latestMount.current;
        const state = useShellStore.getState();
        mountAllLayers(map, {
          results: current,
          layerRegistry: registry,
          selectionOutline: outline,
          activeLayerId: state.activeLayerId,
          selectedId: state.selectedId,
        });
        return true;
      } catch (e) {
        if (isStyleNotReadyError(e)) return false;
        throw e;
      }
    });
    scheduler.run();
    return () => {
      scheduler.dispose();
    };
  }, [map, results, layerRegistry, selectionOutline]);

  // Outline the selected feature, whether the selection came from the map or the list.
  // `select` is a no-op while the source is missing; mountAll re-applies it once mounted.
  useEffect(() => {
    if (map === null) return;
    selectionOutline.select(map, selectedId);
  }, [map, selectedId, selectionOutline, results]);

  // Paint the hovered feature. A feature that is also selected shows only the selected style.
  const hoveredId = useShellStore((s) => s.hoveredId);
  useEffect(() => {
    if (map === null) return;
    selectionOutline.hover(map, hoveredId);
  }, [map, hoveredId, selectionOutline, results]);
  // Apply a picked layer. If the style is not ready, the scheduler retries on later map events.
  useEffect(() => {
    if (map === null) return;
    const scheduler = createMountScheduler(map, () => {
      try {
        applyActiveLayer(
          map,
          layerRegistry,
          resolveActiveLayerId(layerRegistry.list(), activeLayerId),
        );
        return true;
      } catch (e) {
        if (isStyleNotReadyError(e)) return false;
        throw e;
      }
    });
    scheduler.run();
    return () => {
      scheduler.dispose();
    };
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
    const scheduler = createMountScheduler(map, () => {
      try {
        drawAreaOutline(map, area, accentColor);
        return true;
      } catch (e) {
        if (isStyleNotReadyError(e)) return false;
        throw e;
      }
    });
    scheduler.run();
    return () => {
      scheduler.dispose();
    };
  }, [map, area, accentColor]);

  // App-supplied map overlay: below labels, above the data layers (mounted after them).
  useMapOverlay(map, config.mapOverlay, theme, ranking, { color: tokens.color.text, accentColor });

  // Latest values for event handlers, so the handlers stay stable.
  const latestView = useRef({ map, config, results, ranking, layout });
  latestView.current = { map, config, results, ranking, layout };

  // The one tooltip. It projects feature coordinates through the current map.
  const tooltip = useMemo(
    () =>
      createTooltipController({
        project: (lngLat) => {
          const current = latestView.current.map;
          if (current === null) return null;
          const p = current.project(lngLat);
          return { x: p.x, y: p.y };
        },
      }),
    [],
  );
  useEffect(() => () => tooltip.hideNow(), [tooltip]);

  const tooltipTextForId = useCallback((id: string): string | null => {
    const { config: cfg, ranking: ranked } = latestView.current;
    const scored = ranked.find((r) => r.id === id);
    return scored === undefined ? null : tooltipTextFor(cfg.getItemTooltip, scored.item);
  }, []);

  // Map click: select only. The camera stays where the user put it.
  const handleSelect = useCallback((id: string | number) => select(String(id)), [select]);
  const handleClear = useCallback(() => select(null), [select]);
  const handleHover = useCallback(
    (id: string | number | null) => {
      hover(id === null ? null : String(id));
      if (id === null) tooltip.hide();
    },
    [hover, tooltip],
  );
  // Pointer over a feature: the tooltip follows the pointer.
  const handleHoverMove = useCallback(
    (id: string | number, point: { x: number; y: number }) => {
      const text = tooltipTextForId(String(id));
      if (text === null) tooltip.hideNow();
      else tooltip.showAtPoint(text, point, String(id));
    },
    [tooltip, tooltipTextForId],
  );

  // Ranked list: selecting moves the camera to the feature, clear of the open Cards or sheet.
  // The tooltip anchor would be stale while the camera moves, so it hides.
  const handleListSelect = useCallback(
    (id: string) => {
      tooltip.hideNow();
      const view = latestView.current;
      const state = useShellStore.getState();
      moveCameraForListSelection({
        map: view.map,
        results: view.results,
        id,
        toItem: view.config.toItem,
        getItemId: view.config.getItemId,
        layout: { mode: view.layout, sheetHeight: state.sheetHeight },
        reducedMotion: state.reducedMotion,
      });
    },
    [tooltip],
  );

  // Ranked list focus: tooltip at the feature's representative point, plus the hover paint.
  const handleListFocus = useCallback(
    (id: string | null) => {
      if (id === null) {
        tooltip.hide();
        return;
      }
      hover(id);
      const view = latestView.current;
      const text = tooltipTextForId(id);
      const feature =
        text === null
          ? null
          : findFeatureByItemId(view.results, id, view.config.toItem, view.config.getItemId);
      const point = feature === null ? null : representativePoint(feature.geometry);
      if (text === null || point === null) tooltip.hideNow();
      else tooltip.showAtLngLat(text, point, id);
    },
    [hover, tooltip, tooltipTextForId],
  );

  const attributions = useMemo(() => adapterRegistry.attributions(), [adapterRegistry]);
  const interactiveLayerIds = useMemo(() => layerRegistry.interactiveLayerIds(), [layerRegistry]);
  // Legend_Card: the active layer's legend, and one chip per registered layer.
  const legendActiveId = resolveActiveLayerId(config.layers, activeLayerId);
  const layerChips = useMemo(
    () => layerChipModels(config.layers, legendActiveId),
    [config.layers, legendActiveId],
  );
  const activeLegend = useMemo(() => {
    if (legendActiveId === null) return null;
    const def = config.layers.find((d) => d.id === legendActiveId);
    if (def === undefined) return null;
    return layerRegistry.legend(legendActiveId, legendSourceData(results, def.source));
  }, [config.layers, legendActiveId, layerRegistry, results]);
  const dataMode = deriveDataMode(results);
  const dataLabel = dataLabelFor(results, dataMode);
  const statusKind = loadStatusKind(load, lastReady.current, items.length === 0);

  const status = (
    <LoadStatus
      kind={statusKind}
      message={load.status === 'error' ? load.message : ''}
      onRetry={() => setAttempt((n) => n + 1)}
    />
  );

  // The map fills the shell; panels float over it (cards) or sit in one sheet (narrow viewports).
  return (
    <OrnamentProvider ornaments={config.ornaments}>
    <div ref={rootRef} className={`cl-shell cl-shell-${layout}`} data-theme={theme}>
      <div className="cl-map-col">
        <MapShell
          center={config.initialCenter}
          zoom={config.initialZoom ?? DEFAULT_ZOOM}
          theme={theme}
          tokens={tokens}
          attributions={attributions}
          interactiveLayerIds={interactiveLayerIds}
          ornaments={config.ornaments}
          onSelect={handleSelect}
          onClear={handleClear}
          onHover={handleHover}
          onHoverMove={handleHoverMove}
          onReady={setMap}
        />
        {activeLegend !== null ? (
          <LegendCard
            chips={layerChips}
            legend={activeLegend}
            onSelect={setActiveLayer}
            ornament={legendOrnamentFor(
              config.layers.find((d) => d.id === legendActiveId),
              resolveOrnaments(theme, config.ornaments).legendSegment,
            )}
          />
        ) : null}
        <Tooltip controller={tooltip} />
      </div>
      <SidePanel
        config={config}
        items={ranking}
        dataMode={dataMode}
        dataLoading={statusKind === 'initial-loading'}
        {...(dataLabel === undefined ? {} : { dataLabel })}
        area={controlsArea(load, area, lastLoadedArea.current)}
        setArea={setArea}
        status={status}
        hideList={statusKind === 'initial-loading'}
        onListSelect={handleListSelect}
        onListFocus={handleListFocus}
      />
    </div>
    </OrnamentProvider>
  );
}
